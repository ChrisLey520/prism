import { BadRequestException, Injectable, PayloadTooLargeException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '../generated/prism-prisma';
import { PrismaService } from '../prisma/prisma.service';
import { fingerprintV1 } from '../issues/fingerprint';
import { HourlyBucketService } from './hourly-bucket.service';
import { ingestBatchSchema, type IngestBatchInput } from './schemas';
import { metricsSingleton } from '../metrics/metrics.service';

function extractBearer(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function payloadMessage(payload: Record<string, unknown>): string | null {
  const m = payload['message'];
  return typeof m === 'string' ? m.slice(0, 512) : null;
}

@Injectable()
export class IngestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hourlyBucket: HourlyBucketService,
  ) {}

  async ingestBatch(authHeader: string | undefined, body: unknown): Promise<{
    accepted: number;
    rejected: number;
    errors: Array<{ index: number; reason: string }>;
  }> {
    const token = extractBearer(authHeader);
    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    const parsed = ingestBatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Invalid body', issues: parsed.error.flatten() });
    }
    const data = parsed.data as IngestBatchInput;

    const project = await this.prisma.prismProject.findFirst({
      where: { projectKey: data.projectKey, ingestToken: token },
    });
    if (!project) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const perfEnabledGlobal = process.env.PRISM_INGEST_PERF_ENABLED === 'true';
    const perfAllowlist = (process.env.PRISM_INGEST_PERF_PROJECT_KEYS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const perfEnabledForProject = perfEnabledGlobal || perfAllowlist.includes(data.projectKey);

    const errors: Array<{ index: number; reason: string }> = [];
    const rows: Array<{
      projectId: string;
      eventId: string;
      clientTs: string | null;
      type: string;
      platform: string;
      release: string | null;
      env: string | null;
      userId: string | null;
      sessionId: string;
      route: string | null;
      message: string | null;
      payload: string;
      raw: string;
    }> = [];

    for (let index = 0; index < data.events.length; index++) {
      const ev = data.events[index]!;
      try {
        if (!perfEnabledForProject && (ev.type === 'web_vital' || ev.type === 'timing')) {
          errors.push({ index, reason: 'perf disabled' });
          continue;
        }
        const raw = JSON.stringify(ev);
        if (raw.length > 65536) {
          throw new PayloadTooLargeException({
            code: 'PRISM_EVENT_TOO_LARGE',
            index,
            message: 'event too large',
          });
        }
        rows.push({
          projectId: project.id,
          eventId: ev.eventId,
          clientTs: ev.timestamp,
          type: ev.type,
          platform: ev.platform,
          release: ev.release ?? null,
          env: ev.env ?? null,
          userId: ev.userId ?? null,
          sessionId: ev.sessionId,
          route: ev.route ?? null,
          message: payloadMessage(ev.payload),
          payload: JSON.stringify(ev.payload),
          raw,
        });
      } catch (e) {
        if (e instanceof PayloadTooLargeException) throw e;
        errors.push({ index, reason: 'serialize failed' });
      }
    }

    if (rows.length === 0) {
      return { accepted: 0, rejected: data.events.length, errors };
    }

    let accepted = 0;
    for (const row of rows) {
      try {
        const created = await this.prisma.prismEvent.create({ data: row });
        await this.prisma.prismSession.upsert({
          where: { projectId_sessionId: { projectId: created.projectId, sessionId: row.sessionId } },
          create: {
            projectId: created.projectId,
            sessionId: row.sessionId,
            firstSeenAt: created.receivedAt,
            lastSeenAt: created.receivedAt,
            release: created.release,
            env: created.env,
          },
          update: {
            lastSeenAt: created.receivedAt,
            release: created.release,
            env: created.env,
          },
        });
        await this.hourlyBucket.bump(created.projectId, created.type, created.release, created.receivedAt);
        if (created.type === 'error') {
          let p: { message?: unknown; stack?: unknown } | undefined;
          try {
            p = JSON.parse(row.payload) as { message?: unknown; stack?: unknown };
          } catch {
            p = undefined;
          }
          const fpInput: { type: string; message?: string; stack?: string } = { type: created.type };
          const m = typeof p?.message === 'string' ? p.message : row.message ?? undefined;
          const s = typeof p?.stack === 'string' ? p.stack : undefined;
          if (m !== undefined) fpInput.message = m;
          if (s !== undefined) fpInput.stack = s;
          const fp = fingerprintV1(fpInput);
          const title = (row.message ?? 'Error').slice(0, 256);
          await this.prisma.prismIssue.upsert({
            where: { projectId_fingerprint: { projectId: created.projectId, fingerprint: fp } },
            create: {
              projectId: created.projectId,
              fingerprint: fp,
              title,
              status: 'open',
              firstSeenAt: created.receivedAt,
              lastSeenAt: created.receivedAt,
              totalCount: 1,
              lastEventId: created.id,
            },
            update: {
              lastSeenAt: created.receivedAt,
              totalCount: { increment: 1 },
              lastEventId: created.id,
            },
          });
        }
        accepted += 1;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          metricsSingleton.incDuplicateEventHit();
          continue;
        }
        throw e;
      }
    }

    const rejected = data.events.length - accepted;
    return { accepted, rejected, errors };
  }
}
