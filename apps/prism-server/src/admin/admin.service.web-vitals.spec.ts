import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { AdminService } from './admin.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { SymbolicateService } from '../symbolicate/symbolicate.service';

describe('AdminService.webVitals', () => {
  const findUnique = vi.fn();
  const findMany = vi.fn();

  const prismaMock = {
    prismProject: { findUnique },
    prismWebVitalDaily: { findMany },
  } as unknown as PrismaService;

  const symbolicateMock = {} as unknown as SymbolicateService;

  beforeEach(() => {
    process.env['PRISM_ADMIN_TOKEN'] = 't';
  });

  afterEach(() => {
    vi.resetAllMocks();
    delete process.env['PRISM_ADMIN_TOKEN'];
  });

  it('reads daily aggregates from DB table', async () => {
    findUnique.mockResolvedValueOnce({ id: 'proj1' });

    findMany.mockResolvedValueOnce([
      {
        day: new Date('2026-01-01T00:00:00.000Z'),
        name: 'LCP',
        count: 2,
        avg: 150,
        p75: 200,
      },
      {
        day: new Date('2026-01-02T00:00:00.000Z'),
        name: 'CLS',
        count: 4,
        avg: (0.12 + 0.34 + 0.56 + 0.78) / 4,
        p75: 0.56,
      },
    ]);

    const svc = new AdminService(prismaMock, symbolicateMock);
    const out = await svc.webVitals('t', { projectKey: 'p', days: 14 });

    const lcp = out.series.find((x) => x.day === '2026-01-01' && x.name === 'LCP');
    expect(lcp).toBeTruthy();
    expect(lcp?.count).toBe(2);
    expect(lcp?.avg).toBe(150);
    expect(lcp?.p75).toBe(200);

    const cls = out.series.find((x) => x.day === '2026-01-02' && x.name === 'CLS');
    expect(cls).toBeTruthy();
    expect(cls?.count).toBe(4);
    expect(cls?.avg).toBeCloseTo((0.12 + 0.34 + 0.56 + 0.78) / 4, 6);
    expect(cls?.p75).toBe(0.56);
  });
});

