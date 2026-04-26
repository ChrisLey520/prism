import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminService } from './admin.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { SymbolicateService } from '../symbolicate/symbolicate.service';

describe('AdminService.sessions/releaseDaily', () => {
  const findUnique = vi.fn();
  const sessionFindMany = vi.fn();
  const sessionCount = vi.fn();
  const releaseFindMany = vi.fn();

  const prismaMock = {
    prismProject: { findUnique },
    prismSession: { findMany: sessionFindMany, count: sessionCount },
    prismReleaseDaily: { findMany: releaseFindMany },
  } as unknown as PrismaService;

  const symbolicateMock = {} as unknown as SymbolicateService;

  beforeEach(() => {
    process.env['PRISM_ADMIN_TOKEN'] = 't';
  });

  afterEach(() => {
    vi.resetAllMocks();
    delete process.env['PRISM_ADMIN_TOKEN'];
  });

  it('lists sessions with paging', async () => {
    findUnique.mockResolvedValueOnce({ id: 'proj1', projectKey: 'p' });
    sessionFindMany.mockResolvedValueOnce([
      {
        id: 's1',
        sessionId: 'sid1',
        firstSeenAt: new Date('2026-01-01T00:00:00.000Z'),
        lastSeenAt: new Date('2026-01-01T01:00:00.000Z'),
        release: '1.0.0',
        env: 'prod',
        project: { projectKey: 'p' },
      },
    ]);
    sessionCount.mockResolvedValueOnce(1);
    const svc = new AdminService(prismaMock, symbolicateMock);
    const out = await svc.listSessions('t', { projectKey: 'p', days: 7, page: 1, pageSize: 20 });
    expect(out.total).toBe(1);
    expect(out.items[0]?.sessionId).toBe('sid1');
  });

  it('returns release daily series', async () => {
    findUnique.mockResolvedValueOnce({ id: 'proj1' });
    releaseFindMany.mockResolvedValueOnce([
      {
        day: new Date('2026-01-01T00:00:00.000Z'),
        release: '1.0.0',
        env: 'prod',
        totalSessions: 10,
        errorSessions: 2,
        errorSessionRate: 0.2,
      },
    ]);
    const svc = new AdminService(prismaMock, symbolicateMock);
    const out = await svc.releaseDaily('t', { projectKey: 'p', days: 14 });
    expect(out.series[0]).toMatchObject({ day: '2026-01-01', release: '1.0.0', env: 'prod', totalSessions: 10, errorSessions: 2 });
  });
});

