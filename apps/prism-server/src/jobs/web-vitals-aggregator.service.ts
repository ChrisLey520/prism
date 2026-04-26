import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Prisma } from '../generated/prism-prisma';
import { PrismaService } from '../prisma/prisma.service';

type VitalName = 'CLS' | 'LCP' | 'INP' | 'FCP' | 'TTFB';
const ALLOW: VitalName[] = ['CLS', 'LCP', 'INP', 'FCP', 'TTFB'];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

@Injectable()
export class WebVitalsAggregatorService {
  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async recomputeLast30Days(): Promise<void> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.prismEvent.findMany({
      where: { type: 'web_vital', receivedAt: { gte: since } },
      select: { projectId: true, receivedAt: true, release: true, route: true, payload: true },
      orderBy: { receivedAt: 'asc' },
      take: 50_000,
    });

    const buckets = new Map<string, number[]>();
    for (const r of rows) {
      const dayStr = r.receivedAt.toISOString().slice(0, 10);
      let payload: unknown;
      try {
        payload = JSON.parse(r.payload) as unknown;
      } catch {
        continue;
      }
      if (!payload || typeof payload !== 'object') continue;
      const obj = payload as Record<string, unknown>;
      const nameRaw = obj['name'];
      const valueRaw = obj['value'];
      if (typeof nameRaw !== 'string') continue;
      const name = nameRaw.toUpperCase() as VitalName;
      if (!ALLOW.includes(name)) continue;
      const value = typeof valueRaw === 'number' ? valueRaw : typeof valueRaw === 'string' ? Number(valueRaw) : NaN;
      if (!Number.isFinite(value)) continue;

      const release = r.release ?? '';
      const route = r.route ?? '';
      const key = `${r.projectId}|${dayStr}|${release}|${route}|${name}`;
      const list = buckets.get(key);
      if (list) list.push(value);
      else buckets.set(key, [value]);
    }

    for (const [key, values] of buckets.entries()) {
      const [projectId, dayStr, release, route, name] = key.split('|') as [string, string, string, string, VitalName];
      values.sort((a, b) => a - b);
      const sum = values.reduce((acc, v) => acc + v, 0);
      const avg = values.length ? sum / values.length : 0;
      const p50 = percentile(values, 0.5);
      const p75 = percentile(values, 0.75);
      const p95 = percentile(values, 0.95);

      const day = new Date(`${dayStr}T00:00:00.000Z`);
      const where: Prisma.PrismWebVitalDailyWhereUniqueInput = {
        projectId_day_release_route_name: { projectId, day, release, route, name },
      };
      await this.prisma.prismWebVitalDaily.upsert({
        where,
        create: {
          projectId,
          day,
          release,
          route,
          name,
          count: values.length,
          avg,
          p50,
          p75,
          p95,
        },
        update: {
          count: values.length,
          avg,
          p50,
          p75,
          p95,
        },
      });
    }
  }
}

