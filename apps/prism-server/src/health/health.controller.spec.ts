import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('HealthController', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mockPrisma = {
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        const s = String(sql);
        if (s.includes('SELECT 1')) return undefined;
        if (s.includes('ORDER BY finished_at DESC')) return [{ migration_name: 'init' }];
        if (s.includes('COUNT(1)')) return [{ c: 1 }];
        return [];
      }),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health 返回 200 且 ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({
      metrics: { rateLimitHits: 0, duplicateEventHits: 0 },
      db: { latencyMs: expect.any(Number) },
      migrations: { applied: expect.any(Number) },
    });
    expect(typeof res.body.ok).toBe('boolean');
    expect(typeof res.body.db.ok).toBe('boolean');
  });
});
