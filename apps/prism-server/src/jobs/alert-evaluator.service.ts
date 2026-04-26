import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { assertPublicWebhookUrl, webhookAllowInsecureLocal } from '../common/webhook-url';

@Injectable()
export class AlertEvaluatorService {
  private readonly log = new Logger(AlertEvaluatorService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async evaluateRules(): Promise<void> {
    const rules = await this.prisma.alertRule.findMany({
      where: { enabled: true },
      include: { targets: true, project: { select: { projectKey: true } } },
    });
    const now = new Date();
    for (const rule of rules) {
      if (rule.silenceUntil && rule.silenceUntil > now) {
        continue;
      }
      let text: string | null = null;
      let payload: Record<string, unknown> = { rule: rule.name, projectKey: rule.project.projectKey };

      if (rule.kind === 'event_count') {
        const since = new Date(now.getTime() - rule.windowMinutes * 60_000);
        const count = await this.prisma.prismEvent.count({
          where: {
            projectId: rule.projectId,
            type: rule.eventType,
            receivedAt: { gte: since },
          },
        });
        if (count < rule.threshold) continue;
        payload = { ...payload, kind: rule.kind, eventType: rule.eventType, count, windowMinutes: rule.windowMinutes, threshold: rule.threshold };
        text = `[Prism Observability] 规则「${rule.name}」触发：项目 ${rule.project.projectKey} 在 ${rule.windowMinutes} 分钟内 ${rule.eventType} 共 ${count} 条（阈值 ${rule.threshold}）`;
      } else if (rule.kind === 'issue_spike') {
        const since = new Date(now.getTime() - rule.windowMinutes * 60_000);
        const fp = rule.fingerprint;
        if (!fp) continue;
        // 当前事件表未存 fingerprint；这里用 Issue.lastSeenAt 作为近似“是否仍在爆发”的信号
        const count = await this.prisma.prismIssue.count({
          where: {
            projectId: rule.projectId,
            fingerprint: fp,
            lastSeenAt: { gte: since },
          },
        });
        if (count < 1) continue;
        // 目前没有 Issue 事件增量表：用“最近是否仍在出现”来触发；threshold 表达“是否启用”，固定为 1
        payload = { ...payload, kind: rule.kind, fingerprint: fp, windowMinutes: rule.windowMinutes };
        text = `[Prism Observability] Issue 激增：规则「${rule.name}」触发：项目 ${rule.project.projectKey} 指纹 ${fp} 在最近 ${rule.windowMinutes} 分钟内仍有新错误出现`;
      } else if (rule.kind === 'error_session_rate') {
        const days = Math.min(90, Math.max(1, rule.windowDays ?? 1));
        const since = new Date(now.getTime() - days * 86_400_000);
        const where = {
          projectId: rule.projectId,
          day: { gte: since },
          ...(rule.release ? { release: rule.release } : {}),
          ...(rule.env ? { env: rule.env } : {}),
        } as const;
        const rows = await this.prisma.prismReleaseDaily.findMany({
          where,
          orderBy: { day: 'desc' },
          take: 1,
        });
        const latest = rows[0];
        if (!latest) continue;
        const rate = latest.errorSessionRate;
        const thr = rule.thresholdRate ?? 0;
        if (rate < thr) continue;
        payload = {
          ...payload,
          kind: rule.kind,
          day: latest.day.toISOString().slice(0, 10),
          release: latest.release,
          env: latest.env,
          totalSessions: latest.totalSessions,
          errorSessions: latest.errorSessions,
          errorSessionRate: rate,
          thresholdRate: thr,
          windowDays: days,
        };
        text = `[Prism Observability] 错误会话率告警：规则「${rule.name}」触发：项目 ${rule.project.projectKey} ${payload['day']} 错误会话率 ${(rate * 100).toFixed(2)}%（阈值 ${(thr * 100).toFixed(2)}%），错误会话 ${latest.errorSessions}/${latest.totalSessions}`;
      }

      if (!text) continue;
      const allowLocal = webhookAllowInsecureLocal();
      for (const t of rule.targets) {
        try {
          assertPublicWebhookUrl(t.webhookUrl, allowLocal);
        } catch (e) {
          this.log.warn(`Skip target ${t.id}: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
        try {
          const body =
            t.channel === 'feishu'
              ? JSON.stringify({ msg_type: 'text', content: { text } })
              : t.channel === 'wecom'
                ? JSON.stringify({ msgtype: 'text', text: { content: text } })
                : JSON.stringify({ text, ...payload });
          const r = await fetch(t.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
          if (!r.ok) {
            this.log.warn(`Webhook ${t.channel} HTTP ${r.status} for rule ${rule.id}`);
          }
        } catch (e) {
          this.log.warn(`Webhook send failed: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      const silenceUntil = new Date(now.getTime() + rule.silenceMinutes * 60_000);
      await this.prisma.alertRule.update({
        where: { id: rule.id },
        data: { lastTriggeredAt: now, silenceUntil },
      });
    }
  }
}
