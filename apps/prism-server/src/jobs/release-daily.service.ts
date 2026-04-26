import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

type ReleaseDailyRow = {
  projectId: string;
  day: string; // YYYY-MM-DD
  release: string | null;
  env: string | null;
  totalSessions: number;
  errorSessions: number;
};

@Injectable()
export class ReleaseDailyService {
  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async recomputeLast30Days(): Promise<void> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    // Postgres：date_trunc 返回 timestamp；这里转成日期字符串作为稳定 key
    const rows = (await this.prisma.$queryRaw<
      ReleaseDailyRow[]
    >`select
        "projectId" as "projectId",
        to_char(date_trunc('day', "receivedAt"), 'YYYY-MM-DD') as "day",
        nullif("release", '') as "release",
        nullif("env", '') as "env",
        count(distinct "sessionId")::int as "totalSessions",
        count(distinct case when "type" = 'error' then "sessionId" end)::int as "errorSessions"
      from "PrismEvent"
      where "receivedAt" >= ${since}
      group by 1,2,3,4`);

    for (const r of rows) {
      const day = new Date(`${r.day}T00:00:00.000Z`);
      const release = r.release ?? '';
      const env = r.env ?? '';
      const rate = r.totalSessions > 0 ? r.errorSessions / r.totalSessions : 0;
      await this.prisma.prismReleaseDaily.upsert({
        where: { projectId_day_release_env: { projectId: r.projectId, day, release, env } },
        create: {
          projectId: r.projectId,
          day,
          release,
          env,
          totalSessions: r.totalSessions,
          errorSessions: r.errorSessions,
          errorSessionRate: rate,
        },
        update: {
          totalSessions: r.totalSessions,
          errorSessions: r.errorSessions,
          errorSessionRate: rate,
        },
      });
    }
  }
}

