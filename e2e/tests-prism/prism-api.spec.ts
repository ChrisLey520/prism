import { expect, test } from '@playwright/test';

const adminToken = process.env['PRISM_ADMIN_TOKEN'] ?? 'e2e-admin-token';
const projectKey = process.env['PRISM_SEED_PROJECT_KEY'] ?? 'e2e_project';
const ingestToken = process.env['PRISM_SEED_INGEST_TOKEN'] ?? 'e2e-ingest-token';

test.describe('prism-server API', () => {
  test.describe.configure({ mode: 'serial' });

  test('GET /health', async ({ request }) => {
    const res = await request.get('/health');
    expect(res.ok()).toBeTruthy();
    expect(await res.json()).toMatchObject({ ok: true });
  });

  test('ingest batch 后可在 admin 列表看到', async ({ request }) => {
    const eventId = `e2e${Date.now()}`;
    const ingestRes = await request.post('/v1/ingest/batch', {
      headers: {
        Authorization: `Bearer ${ingestToken}`,
        'Content-Type': 'application/json',
      },
      data: {
        projectKey,
        events: [
          {
            eventId,
            type: 'error',
            timestamp: new Date().toISOString(),
            platform: 'web',
            sdkVersion: '1.0.0',
            sessionId: 'sess-e2e-1',
            payload: { message: 'e2e prism' },
          },
        ],
      },
    });
    expect(ingestRes.status()).toBe(202);
    const ingestJson = (await ingestRes.json()) as { accepted?: number };
    expect(ingestJson.accepted ?? 0).toBeGreaterThanOrEqual(1);

    const listRes = await request.get('/v1/admin/events', {
      params: { projectKey, pageSize: '20' },
      headers: { 'x-admin-token': adminToken },
    });
    expect(listRes.ok()).toBeTruthy();
    const listJson = (await listRes.json()) as { items?: Array<{ eventId?: string }> };
    expect(Array.isArray(listJson.items)).toBe(true);
    expect(listJson.items?.some((row) => row.eventId === eventId)).toBe(true);
  });

  test('ingest error 后 issues 列表可见并可取详情', async ({ request }) => {
    const eventId = `e2e-issue-${Date.now()}`;
    const ingestRes = await request.post('/v1/ingest/batch', {
      headers: {
        Authorization: `Bearer ${ingestToken}`,
        'Content-Type': 'application/json',
      },
      data: {
        projectKey,
        events: [
          {
            eventId,
            type: 'error',
            timestamp: new Date().toISOString(),
            platform: 'web',
            sdkVersion: '1.0.0',
            sessionId: 'sess-e2e-issue-1',
            payload: {
              message: 'e2e issue message',
              stack: 'Error: e2e issue\n    at foo (a.js:1:1)\n    at bar (b.js:2:2)\n    at baz (c.js:3:3)',
            },
          },
        ],
      },
    });
    expect(ingestRes.status()).toBe(202);

    const listRes = await request.get('/v1/admin/issues', {
      params: { projectKey, pageSize: '50' },
      headers: { 'x-admin-token': adminToken },
    });
    expect(listRes.ok()).toBeTruthy();
    const listJson = (await listRes.json()) as { items?: Array<{ id?: string; title?: string }> };
    expect(Array.isArray(listJson.items)).toBe(true);
    const found = listJson.items?.find((r) => typeof r.title === 'string' && r.title.includes('e2e issue message'));
    expect(found?.id).toBeTruthy();

    const detailRes = await request.get(`/v1/admin/issues/${found!.id}`, {
      headers: { 'x-admin-token': adminToken },
    });
    expect(detailRes.ok()).toBeTruthy();
    const detailJson = (await detailRes.json()) as { id?: string; sampleEvent?: { id?: string; event?: unknown } | null };
    expect(detailJson.id).toBe(found!.id);
    expect(detailJson.sampleEvent?.id).toBeTruthy();
    expect(detailJson.sampleEvent?.event).toBeTruthy();
  });

  test('ingest web_vital 后可在 webVitals 指标接口看到聚合', async ({ request }) => {
    const ingestRes = await request.post('/v1/ingest/batch', {
      headers: {
        Authorization: `Bearer ${ingestToken}`,
        'Content-Type': 'application/json',
      },
      data: {
        projectKey,
        events: [
          {
            eventId: `e2e-vitals-${Date.now()}`,
            type: 'web_vital',
            timestamp: new Date().toISOString(),
            platform: 'web',
            sdkVersion: '1.0.0',
            sessionId: 'sess-e2e-vitals-1',
            release: 'e2e',
            route: '/e2e',
            payload: { name: 'LCP', value: 123.45 },
          },
        ],
      },
    });
    expect(ingestRes.status()).toBe(202);

    // 触发聚合任务（job 每小时跑；此处不强依赖 job，允许读到 0；但至少接口可用）
    const res = await request.get('/v1/admin/metrics/web-vitals', {
      params: { projectKey, days: '14', release: 'e2e' },
      headers: { 'x-admin-token': adminToken },
    });
    expect(res.ok()).toBeTruthy();
    const json = (await res.json()) as { series?: Array<{ name: string; count: number }> };
    expect(Array.isArray(json.series)).toBe(true);
  });

  test('ingest 被限流时返回 429 + retryAfterMs', async ({ request }) => {
    // 该用例依赖 throttler limit=120/min；通过快速请求触发 429
    let got429 = false;
    for (let i = 0; i < 200; i++) {
      const res = await request.post('/v1/ingest/batch', {
        headers: {
          Authorization: `Bearer ${ingestToken}`,
          'Content-Type': 'application/json',
        },
        data: {
          projectKey,
          events: [
            {
              eventId: `e2e-rate-${Date.now()}-${i}`,
              type: 'custom',
              timestamp: new Date().toISOString(),
              platform: 'web',
              sdkVersion: '1.0.0',
              sessionId: 'sess-e2e-rate',
              payload: { i },
            },
          ],
        },
      });
      if (res.status() === 429) {
        got429 = true;
        const body = (await res.json()) as { retryAfterMs?: number; code?: string };
        expect(body.code).toBe('PRISM_RATE_LIMITED');
        expect(typeof body.retryAfterMs).toBe('number');
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
