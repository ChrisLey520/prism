import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RetentionService {
  private readonly log = new Logger(RetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeExpiredEvents(): Promise<void> {
    const days = Math.max(1, parseInt(process.env['PRISM_EVENT_RETENTION_DAYS'] ?? '30', 10) || 30);
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const deleted = await this.prisma.prismEvent.deleteMany({
      where: { receivedAt: { lt: cutoff } },
    });
    this.log.log(`Retention: deleted ${deleted.count} events older than ${days}d (before ${cutoff.toISOString()})`);

    await this.prisma.prismHourlyBucket.deleteMany({
      where: { bucketStart: { lt: cutoff } },
    });

    const sessionDays = Math.max(1, parseInt(process.env['PRISM_SESSION_RETENTION_DAYS'] ?? String(days), 10) || days);
    const sessionCutoff = new Date(Date.now() - sessionDays * 86_400_000);
    const s = await this.prisma.prismSession.deleteMany({
      where: { lastSeenAt: { lt: sessionCutoff } },
    });
    this.log.log(`Retention: deleted ${s.count} sessions older than ${sessionDays}d (before ${sessionCutoff.toISOString()})`);

    const releaseDays = Math.max(1, parseInt(process.env['PRISM_RELEASE_DAILY_RETENTION_DAYS'] ?? '180', 10) || 180);
    const releaseCutoff = new Date(Date.now() - releaseDays * 86_400_000);
    const r = await this.prisma.prismReleaseDaily.deleteMany({
      where: { day: { lt: releaseCutoff } },
    });
    this.log.log(`Retention: deleted ${r.count} releaseDaily older than ${releaseDays}d (before ${releaseCutoff.toISOString()})`);

    const issueDays = Math.max(1, parseInt(process.env['PRISM_ISSUE_RETENTION_DAYS'] ?? '365', 10) || 365);
    const issueCutoff = new Date(Date.now() - issueDays * 86_400_000);
    const i = await this.prisma.prismIssue.deleteMany({
      where: { lastSeenAt: { lt: issueCutoff } },
    });
    this.log.log(`Retention: deleted ${i.count} issues older than ${issueDays}d (before ${issueCutoff.toISOString()})`);
  }
}
