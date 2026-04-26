import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Prisma } from '../generated/prism-prisma';
import { z } from 'zod';
import { maskIngestToken } from '../common/mask-ingest-token';
import { assertPublicWebhookUrl, webhookAllowInsecureLocal } from '../common/webhook-url';
import { PrismaService } from '../prisma/prisma.service';
import { SymbolicateService } from '../symbolicate/symbolicate.service';

const alertCreateSchema = z
  .object({
    projectKey: z.string().min(1),
    name: z.string().min(1),
    kind: z.enum(['event_count', 'issue_spike', 'error_session_rate']).default('event_count'),
    eventType: z.string().default('error'),
    windowMinutes: z.number().int().min(1).max(1440).default(5),
    threshold: z.number().int().min(1).default(10),
    thresholdRate: z.number().min(0).max(1).optional(),
    windowDays: z.number().int().min(1).max(90).optional(),
    fingerprint: z.string().min(6).max(64).optional(),
    release: z.string().max(128).optional(),
    env: z.string().max(64).optional(),
    silenceMinutes: z.number().int().min(1).max(10080),
    targets: z
      .array(
        z.object({
          channel: z.enum(['wecom', 'feishu', 'webhook']),
          webhookUrl: z.string().url(),
        }),
      )
      .min(1),
  })
  .strict();

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly symbolicate: SymbolicateService,
  ) {}

  private assertAdmin(token: string | undefined): void {
    const expected = process.env['PRISM_ADMIN_TOKEN'];
    if (!expected || token !== expected) {
      throw new ForbiddenException();
    }
  }

  async list(params: {
    token: string | undefined;
    projectKey?: string;
    platform?: string;
    release?: string;
    route?: string;
    type?: string;
    page: number;
    pageSize: number;
  }) {
    this.assertAdmin(params.token);
    const where: Prisma.PrismEventWhereInput = {};
    if (params.projectKey) {
      where.project = { projectKey: params.projectKey };
    }
    if (params.platform) where.platform = params.platform;
    if (params.release) where.release = params.release;
    if (params.route) where.route = { contains: params.route };
    if (params.type) where.type = params.type;

    const skip = (params.page - 1) * params.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.prismEvent.findMany({
        where,
        orderBy: { receivedAt: 'desc' },
        skip,
        take: params.pageSize,
        include: { project: { select: { projectKey: true } } },
      }),
      this.prisma.prismEvent.count({ where }),
    ]);

    return {
      items: items.map((e) => ({
        id: e.id,
        eventId: e.eventId,
        receivedAt: e.receivedAt.toISOString(),
        type: e.type,
        platform: e.platform,
        release: e.release,
        route: e.route,
        message: e.message,
        projectKey: e.project.projectKey,
      })),
      total,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async getById(token: string | undefined, id: string) {
    this.assertAdmin(token);
    const row = await this.prisma.prismEvent.findUnique({
      where: { id },
      include: { project: { select: { projectKey: true, id: true } } },
    });
    if (!row) throw new NotFoundException();
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(row.raw) as Record<string, unknown>;
    } catch {
      event = { parseError: true };
    }

    const payload = event['payload'];
    const p = payload && typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
    const stack =
      typeof p['stack'] === 'string'
        ? p['stack']
        : typeof event['stack'] === 'string'
          ? (event['stack'] as string)
          : null;

    let symbolicated: { lines: string[]; notice: string | null } | null = null;
    if (row.type === 'error' && stack) {
      symbolicated = await this.symbolicate.symbolicatedStackLines(row.project.id, row.release, stack);
    }

    const breadcrumbs = Array.isArray(event['breadcrumbs']) ? event['breadcrumbs'] : undefined;

    return {
      id: row.id,
      eventId: row.eventId,
      receivedAt: row.receivedAt.toISOString(),
      projectKey: row.project.projectKey,
      event,
      symbolicatedStack: symbolicated,
      breadcrumbs,
    };
  }

  async listProjects(token: string | undefined) {
    this.assertAdmin(token);
    const rows = await this.prisma.prismProject.findMany({
      orderBy: { createdAt: 'desc' },
      select: { id: true, projectKey: true, ingestToken: true, createdAt: true },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        projectKey: r.projectKey,
        createdAt: r.createdAt.toISOString(),
        ingestTokenPreview: maskIngestToken(r.ingestToken),
      })),
    };
  }

  async createProject(token: string | undefined, projectKey: string) {
    this.assertAdmin(token);
    const key = projectKey.trim();
    if (!key) throw new BadRequestException('projectKey required');
    const ingestToken = randomBytes(32).toString('hex');
    try {
      const p = await this.prisma.prismProject.create({
        data: { projectKey: key, ingestToken },
        select: { id: true, projectKey: true, ingestToken: true, createdAt: true },
      });
      return p;
    } catch (e) {
      if (e && typeof e === 'object' && 'code' in e && (e as { code: string }).code === 'P2002') {
        throw new ConflictException('projectKey already exists');
      }
      throw e;
    }
  }

  async rotateIngestToken(token: string | undefined, projectId: string) {
    this.assertAdmin(token);
    const ingestToken = randomBytes(32).toString('hex');
    try {
      const p = await this.prisma.prismProject.update({
        where: { id: projectId },
        data: { ingestToken },
        select: { id: true, projectKey: true, ingestToken: true },
      });
      return p;
    } catch {
      throw new NotFoundException();
    }
  }

  async hourlyMetrics(
    token: string | undefined,
    q: { projectKey: string; days: number; type?: string; release?: string },
  ) {
    this.assertAdmin(token);
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: q.projectKey },
    });
    if (!project) throw new NotFoundException('project not found');
    const days = Math.min(90, Math.max(1, q.days));
    const since = new Date(Date.now() - days * 86_400_000);
    const where: Prisma.PrismHourlyBucketWhereInput = {
      projectId: project.id,
      bucketStart: { gte: since },
    };
    if (q.type) where.type = q.type;
    if (q.release !== undefined && q.release !== '') where.release = q.release;

    const rows = await this.prisma.prismHourlyBucket.findMany({
      where,
      orderBy: { bucketStart: 'asc' },
    });
    return {
      buckets: rows.map((r) => ({
        bucketStart: r.bucketStart.toISOString(),
        type: r.type,
        release: r.release,
        count: r.count,
      })),
    };
  }

  async webVitals(
    token: string | undefined,
    q: { projectKey: string; days: number; release?: string; route?: string },
  ): Promise<{
    from: string;
    to: string;
    series: Array<{
      day: string;
      name: 'CLS' | 'LCP' | 'INP' | 'FCP' | 'TTFB';
      count: number;
      avg: number;
      p75: number;
    }>;
  }> {
    this.assertAdmin(token);
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: q.projectKey },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('project not found');

    const days = Math.min(90, Math.max(1, q.days));
    const to = new Date();
    const since = new Date(to.getTime() - days * 86_400_000);
    const rows = await this.prisma.prismWebVitalDaily.findMany({
      where: {
        projectId: project.id,
        day: { gte: since },
        ...(q.release ? { release: q.release } : {}),
        ...(q.route ? { route: q.route } : {}),
      },
      orderBy: [{ day: 'asc' }, { name: 'asc' }],
    });

    return {
      from: since.toISOString(),
      to: to.toISOString(),
      series: rows.map((r) => ({
        day: r.day.toISOString().slice(0, 10),
        name: r.name as 'CLS' | 'LCP' | 'INP' | 'FCP' | 'TTFB',
        count: r.count,
        avg: Math.round(r.avg * 1000) / 1000,
        p75: Math.round(r.p75 * 1000) / 1000,
      })),
    };
  }

  async listIssues(params: {
    token: string | undefined;
    projectKey?: string;
    status?: string;
    q?: string;
    page: number;
    pageSize: number;
  }) {
    this.assertAdmin(params.token);
    const where: Prisma.PrismIssueWhereInput = {};
    if (params.projectKey) {
      where.project = { projectKey: params.projectKey };
    }
    if (params.status) where.status = params.status;
    if (params.q) {
      where.OR = [
        { title: { contains: params.q, mode: 'insensitive' } },
        { fingerprint: { contains: params.q } },
      ];
    }

    const skip = (params.page - 1) * params.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.prismIssue.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip,
        take: params.pageSize,
        include: { project: { select: { projectKey: true } } },
      }),
      this.prisma.prismIssue.count({ where }),
    ]);

    return {
      items: items.map((i) => ({
        id: i.id,
        projectKey: i.project.projectKey,
        fingerprint: i.fingerprint,
        title: i.title,
        status: i.status,
        firstSeenAt: i.firstSeenAt.toISOString(),
        lastSeenAt: i.lastSeenAt.toISOString(),
        totalCount: i.totalCount,
        lastEventId: i.lastEventId,
      })),
      total,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async getIssueById(token: string | undefined, id: string) {
    this.assertAdmin(token);
    const row = await this.prisma.prismIssue.findUnique({
      where: { id },
      include: { project: { select: { id: true, projectKey: true } } },
    });
    if (!row) throw new NotFoundException();

    const sample = row.lastEventId
      ? await this.prisma.prismEvent.findUnique({
          where: { id: row.lastEventId },
          select: { id: true, receivedAt: true, release: true, route: true, platform: true, message: true, raw: true },
        })
      : null;

    let event: Record<string, unknown> | null = null;
    if (sample?.raw) {
      try {
        event = JSON.parse(sample.raw) as Record<string, unknown>;
      } catch {
        event = { parseError: true };
      }
    }

    return {
      id: row.id,
      projectKey: row.project.projectKey,
      fingerprint: row.fingerprint,
      title: row.title,
      status: row.status,
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      totalCount: row.totalCount,
      lastEventId: row.lastEventId,
      sampleEvent: sample
        ? {
            id: sample.id,
            receivedAt: sample.receivedAt.toISOString(),
            release: sample.release,
            route: sample.route,
            platform: sample.platform,
            message: sample.message,
            event,
          }
        : null,
    };
  }

  async releaseDaily(
    token: string | undefined,
    q: { projectKey: string; days: number; release?: string; env?: string },
  ): Promise<{
    from: string;
    to: string;
    series: Array<{
      day: string;
      release: string;
      env: string;
      totalSessions: number;
      errorSessions: number;
      errorSessionRate: number;
    }>;
  }> {
    this.assertAdmin(token);
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: q.projectKey },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('project not found');

    const days = Math.min(90, Math.max(1, q.days));
    const to = new Date();
    const since = new Date(to.getTime() - days * 86_400_000);

    const where: Prisma.PrismReleaseDailyWhereInput = {
      projectId: project.id,
      day: { gte: since },
    };
    if (q.release !== undefined && q.release !== '') where.release = q.release;
    if (q.env !== undefined && q.env !== '') where.env = q.env;

    const rows = await this.prisma.prismReleaseDaily.findMany({
      where,
      orderBy: [{ day: 'asc' }, { release: 'asc' }, { env: 'asc' }],
    });

    return {
      from: since.toISOString(),
      to: to.toISOString(),
      series: rows.map((r) => ({
        day: r.day.toISOString().slice(0, 10),
        release: r.release,
        env: r.env,
        totalSessions: r.totalSessions,
        errorSessions: r.errorSessions,
        errorSessionRate: r.errorSessionRate,
      })),
    };
  }

  async listSessions(
    token: string | undefined,
    q: { projectKey: string; days: number; page: number; pageSize: number; release?: string; env?: string },
  ): Promise<{
    items: Array<{
      id: string;
      projectKey: string;
      sessionId: string;
      firstSeenAt: string;
      lastSeenAt: string;
      release: string | null;
      env: string | null;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    this.assertAdmin(token);
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: q.projectKey },
      select: { id: true, projectKey: true },
    });
    if (!project) throw new NotFoundException('project not found');

    const days = Math.min(90, Math.max(1, q.days));
    const since = new Date(Date.now() - days * 86_400_000);
    const where: Prisma.PrismSessionWhereInput = {
      projectId: project.id,
      lastSeenAt: { gte: since },
    };
    if (q.release !== undefined && q.release !== '') where.release = q.release;
    if (q.env !== undefined && q.env !== '') where.env = q.env;

    const skip = (q.page - 1) * q.pageSize;
    const [items, total] = await Promise.all([
      this.prisma.prismSession.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip,
        take: q.pageSize,
        select: {
          id: true,
          sessionId: true,
          firstSeenAt: true,
          lastSeenAt: true,
          release: true,
          env: true,
          project: { select: { projectKey: true } },
        },
      }),
      this.prisma.prismSession.count({ where }),
    ]);

    return {
      items: items.map((s) => ({
        id: s.id,
        projectKey: s.project.projectKey,
        sessionId: s.sessionId,
        firstSeenAt: s.firstSeenAt.toISOString(),
        lastSeenAt: s.lastSeenAt.toISOString(),
        release: s.release,
        env: s.env,
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  async performanceSummary(
    token: string | undefined,
    q: { projectKey: string; days: number; release?: string; route?: string },
  ): Promise<{
    from: string;
    to: string;
    topRoutes: Array<{ route: string; p75Lcp: number | null; p75Inp: number | null; p75Fcp: number | null }>;
    topIssues: Array<{ fingerprint: string; title: string; lastSeenAt: string; totalCount: number }>;
    topResources: Array<{ url: string; count: number; p75DurationMs: number }>;
  }> {
    this.assertAdmin(token);
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: q.projectKey },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('project not found');

    const days = Math.min(90, Math.max(1, q.days));
    const to = new Date();
    const since = new Date(to.getTime() - days * 86_400_000);

    // Top routes (from vitals daily p75)
    const vitalRows = await this.prisma.prismWebVitalDaily.findMany({
      where: {
        projectId: project.id,
        day: { gte: since },
        ...(q.release ? { release: q.release } : {}),
        ...(q.route ? { route: q.route } : {}),
        name: { in: ['LCP', 'INP', 'FCP'] },
      },
      select: { route: true, name: true, p75: true },
    });
    const byRoute = new Map<string, { lcp?: number; inp?: number; fcp?: number }>();
    for (const r of vitalRows) {
      const key = r.route || '(unknown)';
      const cur = byRoute.get(key) ?? {};
      if (r.name === 'LCP') cur.lcp = r.p75;
      if (r.name === 'INP') cur.inp = r.p75;
      if (r.name === 'FCP') cur.fcp = r.p75;
      byRoute.set(key, cur);
    }
    const topRoutes = Array.from(byRoute.entries())
      .map(([route, v]) => ({
        route,
        p75Lcp: v.lcp ?? null,
        p75Inp: v.inp ?? null,
        p75Fcp: v.fcp ?? null,
      }))
      .sort((a, b) => (b.p75Lcp ?? 0) - (a.p75Lcp ?? 0))
      .slice(0, 10);

    // Top issues
    const topIssuesRows = await this.prisma.prismIssue.findMany({
      where: { projectId: project.id },
      orderBy: [{ totalCount: 'desc' }, { lastSeenAt: 'desc' }],
      take: 10,
      select: { fingerprint: true, title: true, lastSeenAt: true, totalCount: true },
    });
    const topIssues = topIssuesRows.map((r) => ({
      fingerprint: r.fingerprint,
      title: r.title,
      lastSeenAt: r.lastSeenAt.toISOString(),
      totalCount: r.totalCount,
    }));

    // Top resources (from timing events)
    const timingRows = await this.prisma.prismEvent.findMany({
      where: {
        projectId: project.id,
        type: 'timing',
        receivedAt: { gte: since },
        ...(q.release ? { release: q.release } : {}),
        ...(q.route ? { route: q.route } : {}),
        payload: { contains: '"resource_timing"' },
      },
      select: { payload: true },
      take: 20_000,
    });
    const durations = new Map<string, number[]>();
    for (const r of timingRows) {
      try {
        const p = JSON.parse(r.payload) as Record<string, unknown>;
        if (p['name'] !== 'resource_timing') continue;
        const url = typeof p['url'] === 'string' ? (p['url'] as string) : '';
        const dur = typeof p['durationMs'] === 'number' ? (p['durationMs'] as number) : NaN;
        if (!url || !Number.isFinite(dur)) continue;
        const list = durations.get(url);
        if (list) list.push(dur);
        else durations.set(url, [dur]);
      } catch {
        // ignore
      }
    }
    const topResources = Array.from(durations.entries())
      .map(([url, list]) => {
        list.sort((a, b) => a - b);
        const p75 = list.length ? list[Math.min(list.length - 1, Math.ceil(0.75 * list.length) - 1)]! : 0;
        return { url, count: list.length, p75DurationMs: Math.round(p75) };
      })
      .sort((a, b) => b.p75DurationMs - a.p75DurationMs)
      .slice(0, 10);

    return { from: since.toISOString(), to: to.toISOString(), topRoutes, topIssues, topResources };
  }

  async createAlertRule(token: string | undefined, body: unknown) {
    this.assertAdmin(token);
    const parsed = alertCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ issues: parsed.error.flatten() });
    }
    const d = parsed.data;
    const allowLocal = webhookAllowInsecureLocal();
    for (const t of d.targets) {
      assertPublicWebhookUrl(t.webhookUrl, allowLocal);
    }
    const project = await this.prisma.prismProject.findUnique({
      where: { projectKey: d.projectKey },
    });
    if (!project) throw new NotFoundException('project not found');

    if (d.kind === 'issue_spike' && !d.fingerprint) {
      throw new BadRequestException({ message: 'fingerprint required for issue_spike' });
    }
    if (d.kind === 'error_session_rate' && d.thresholdRate === undefined) {
      throw new BadRequestException({ message: 'thresholdRate required for error_session_rate' });
    }

    const rule = await this.prisma.alertRule.create({
      data: {
        projectId: project.id,
        name: d.name,
        kind: d.kind,
        eventType: d.eventType,
        windowMinutes: d.windowMinutes,
        threshold: d.threshold,
        thresholdRate: d.thresholdRate ?? null,
        windowDays: d.windowDays ?? 1,
        fingerprint: d.fingerprint ?? null,
        release: d.release ?? null,
        env: d.env ?? null,
        silenceMinutes: d.silenceMinutes,
        targets: {
          create: d.targets.map((t) => ({
            channel: t.channel,
            webhookUrl: t.webhookUrl,
          })),
        },
      },
      include: { targets: true },
    });
    return rule;
  }

  async listAlertRules(token: string | undefined, projectKey?: string) {
    this.assertAdmin(token);
    const where: Prisma.AlertRuleWhereInput = {};
    if (projectKey) {
      where.project = { projectKey };
    }
    return this.prisma.alertRule.findMany({
      where,
      include: { targets: true, project: { select: { projectKey: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
