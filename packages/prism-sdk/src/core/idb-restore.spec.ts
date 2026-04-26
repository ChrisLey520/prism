import { describe, expect, it, vi } from 'vitest';

vi.mock('./idb-outbox.js', () => {
  return {
    idbClear: vi.fn(async () => {}),
    idbSavePending: vi.fn(async () => {}),
    idbLoadPending: vi.fn(async () => {
      return [
        {
          eventId: 'e1',
          type: 'custom',
          timestamp: new Date().toISOString(),
          platform: 'web',
          sdkVersion: '0.1.0',
          sessionId: 'sid',
          payload: { authorization: 'Bearer xxx' },
          sampleRate: 1,
        },
        {
          eventId: 'e2',
          type: 'custom',
          timestamp: new Date().toISOString(),
          platform: 'web',
          sdkVersion: '0.1.0',
          sessionId: 'sid',
          payload: { ok: true },
          sampleRate: 1,
        },
      ];
    }),
  };
});

describe('IDB restore safety', () => {
  it('filters unsafe restored events and triggers flush', async () => {
    (globalThis as unknown as { indexedDB?: unknown }).indexedDB = {};
    const { PrismClient } = await import('./client.js');
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'web',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
      persistQueue: { dbName: 'test-db', maxItems: 100 },
    });

    // 主动触发一次 restore（避免依赖 constructor 内的 fire-and-forget 时序）
    await (client as unknown as { restoreFromIdb: () => Promise<void> }).restoreFromIdb();

    // 只保留安全事件（e2）
    expect(client.getQueueLength()).toBe(1);
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);

    delete (globalThis as unknown as { indexedDB?: unknown }).indexedDB;
  });
});

