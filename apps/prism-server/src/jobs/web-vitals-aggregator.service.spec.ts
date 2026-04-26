import { describe, expect, it, vi } from 'vitest';
import { WebVitalsAggregatorService } from './web-vitals-aggregator.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('WebVitalsAggregatorService', () => {
  it('computes avg/p50/p75/p95 with nearest-rank percentile', async () => {
    const findMany = vi.fn();
    const upsert = vi.fn();
    const prismaMock = {
      prismEvent: { findMany },
      prismWebVitalDaily: { upsert },
    } as unknown as PrismaService;

    findMany.mockResolvedValueOnce([
      // same day, same route/release/name; values [100, 200, 300, 400]
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:00.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'LCP', value: 100 }) },
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:01.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'lcp', value: '200' }) },
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:02.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'LCP', value: 300 }) },
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:03.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'LCP', value: 400 }) },
      // invalid rows ignored
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:04.000Z'), release: 'r1', route: '/a', payload: '{bad' },
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:05.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'XYZ', value: 1 }) },
      { projectId: 'p1', receivedAt: new Date('2026-01-02T10:00:06.000Z'), release: 'r1', route: '/a', payload: JSON.stringify({ name: 'LCP', value: 'NaN' }) },
    ]);

    const svc = new WebVitalsAggregatorService(prismaMock);
    await svc.recomputeLast30Days();

    expect(upsert).toHaveBeenCalledTimes(1);
    const args = upsert.mock.calls[0]![0] as any;
    expect(args.create.count).toBe(4);
    expect(args.create.avg).toBe(250);
    // nearest-rank:
    // p50: ceil(0.5*4)=2 -> 200
    // p75: ceil(0.75*4)=3 -> 300
    // p95: ceil(0.95*4)=4 -> 400
    expect(args.create.p50).toBe(200);
    expect(args.create.p75).toBe(300);
    expect(args.create.p95).toBe(400);
  });
});

