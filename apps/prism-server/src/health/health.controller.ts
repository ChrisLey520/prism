import { Controller, Get } from '@nestjs/common';
import { metricsSingleton } from '../metrics/metrics.service';
import { PrismaService } from '../prisma/prisma.service';

@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async healthcheck(): Promise<{
    ok: boolean;
    metrics: { rateLimitHits: number; duplicateEventHits: number };
    db: { ok: boolean; latencyMs: number };
    migrations: { applied: number; lastMigrationName: string | null };
  }> {
    const start = Date.now();
    let dbOk = false;
    let migrationsApplied = 0;
    let lastMigrationName: string | null = null;
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
      dbOk = true;
      try {
        const rows = (await this.prisma.$queryRawUnsafe(
          'SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1',
        )) as Array<{ migration_name: string }>;
        const cnt = (await this.prisma.$queryRawUnsafe(
          'SELECT COUNT(1)::int as c FROM "_prisma_migrations" WHERE finished_at IS NOT NULL',
        )) as Array<{ c: number }>;
        migrationsApplied = cnt?.[0]?.c ?? 0;
        lastMigrationName = rows?.[0]?.migration_name ?? null;
      } catch {
        // ignore
      }
    } catch {
      dbOk = false;
    }
    const latencyMs = Math.max(0, Date.now() - start);
    return {
      ok: dbOk,
      metrics: metricsSingleton.snapshot(),
      db: { ok: dbOk, latencyMs },
      migrations: { applied: migrationsApplied, lastMigrationName },
    };
  }
}
