import { describe, expect, it, vi } from 'vitest';
import { PrismClient } from './client.js';

describe('PrismClient', () => {
  it('flushes batch via transport', async () => {
    const sent: string[] = [];
    const transport = vi.fn(async ({ body }: { body: string }) => {
      sent.push(body);
      return { ok: true };
    });

    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 2,
      flushIntervalMs: 999999,
    });

    client.capture('custom', { a: 1 });
    client.capture('custom', { b: 2 });

    expect(transport).toHaveBeenCalled();
    const payload = JSON.parse(sent[0]!) as { projectKey: string; events: unknown[] };
    expect(payload.projectKey).toBe('p1');
    expect(payload.events).toHaveLength(2);
  });

  it('attaches breadcrumbs on error', async () => {
    const bodies: string[] = [];
    const transport = vi.fn(async ({ body }: { body: string }) => {
      bodies.push(body);
      return { ok: true };
    });

    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
    });

    client.addBreadcrumb({ category: 'nav', message: 'home' });
    client.capture('error', { message: 'boom' }, { force: true });
    await client.flush();

    const payload = JSON.parse(bodies[0]!) as { events: Array<{ breadcrumbs?: unknown[] }> };
    expect(payload.events[0]?.breadcrumbs?.length).toBe(1);
  });

  it('does not include userId by default', async () => {
    const bodies: string[] = [];
    const transport = vi.fn(async ({ body }: { body: string }) => {
      bodies.push(body);
      return { ok: true };
    });
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    const payload = JSON.parse(bodies[0]!) as { events: Array<{ userId?: unknown }> };
    expect(payload.events[0]?.userId).toBeUndefined();
  });

  it('includes userId when injected and clips length', async () => {
    const bodies: string[] = [];
    const transport = vi.fn(async ({ body }: { body: string }) => {
      bodies.push(body);
      return { ok: true };
    });
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      getUserId: () => 'u'.repeat(300),
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    const payload = JSON.parse(bodies[0]!) as { events: Array<{ userId?: unknown }> };
    expect(typeof payload.events[0]?.userId).toBe('string');
    expect((payload.events[0]?.userId as string).length).toBeLessThanOrEqual(128);
  });

  it('skips queue when sampleRate is 0 and not forced', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      sampleRate: 0,
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 5,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { x: 1 });
    expect(client.getQueueLength()).toBe(0);
    expect(transport).not.toHaveBeenCalled();
  });

  it('honors per-call sampleRate override', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      sampleRate: 0,
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 5,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { x: 1 }, { sampleRate: 1 });
    expect(client.getQueueLength()).toBe(1);
  });

  it('clips oversized payload to keep event size bounded', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 999,
      flushIntervalMs: 999999,
    });
    const huge = { x: 'a'.repeat(200_000) };
    client.capture('custom', huge, { force: true });
    expect(client.getQueueLength()).toBe(1);
  });

  it('honors force:true when sampleRate is 0', async () => {
    const bodies: string[] = [];
    const transport = vi.fn(async ({ body }: { body: string }) => {
      bodies.push(body);
      return { ok: true };
    });
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      sampleRate: 0,
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
    });
    client.capture('error', { message: 'x' }, { force: true });
    await client.flush();
    expect(bodies.length).toBe(1);
    const payload = JSON.parse(bodies[0]!) as { events: unknown[] };
    expect(payload.events).toHaveLength(1);
  });

  it('flush sends keepalive flag to transport', async () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });
    await client.flush(true);
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({ useBeacon: true, body: expect.any(String) as string }),
    );
  });

  it('dedupes concurrent flush calls (single in-flight)', async () => {
    let resolve!: () => void;
    const gate = new Promise<void>((r) => {
      resolve = r;
    });
    const transport = vi.fn(async () => {
      await gate;
      return { ok: true };
    });
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });

    const p1 = client.flush();
    const p2 = client.flush();
    expect(transport).toHaveBeenCalledTimes(1);
    resolve();
    await Promise.all([p1, p2]);
  });

  it('shutdown flushes and stops accepting captures', async () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { z: 1 }, { force: true });
    await client.shutdown(false);
    expect(transport).toHaveBeenCalled();
    client.capture('custom', { z: 2 }, { force: true });
    expect(client.getQueueLength()).toBe(0);
  });

  it('runs plugin setup and ctx.capture enqueues', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const setup = vi.fn();
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'web',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
      plugins: [
        {
          name: 't1',
          setup: (ctx) => {
            setup(ctx);
            ctx.capture('custom', { fromPlugin: true }, { force: true });
          },
        },
      ],
    });
    expect(setup).toHaveBeenCalled();
    expect(client.getQueueLength()).toBe(1);
  });

  it('drops low priority events first when maxQueueLength reached', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 999,
      flushIntervalMs: 999999,
      maxQueueLength: 3,
      dropPolicy: 'drop_low_priority',
    });

    client.capture('custom', { a: 1 }, { force: true });
    client.capture('timing', { a: 1 }, { force: true });
    client.capture('healthcheck', { a: 1 }, { force: true });
    client.capture('error', { message: 'boom' }, { force: true });

    expect(client.getQueueLength()).toBe(3);
    // error MUST be kept
    client.capture('web_vital', { name: 'LCP', value: 1 }, { force: true });
    expect(client.getQueueLength()).toBe(3);
  });

  it('tracks droppedCountByType for sampling', () => {
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 999,
      flushIntervalMs: 999999,
      sampleRate: 0,
    });

    client.capture('custom', { a: 1 });
    expect(client.getDroppedCountByType().custom).toBe(1);
    expect(client.getDroppedCountByReason().sampled_out).toBe(1);
  });

  it('can update flush interval', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 999,
      flushIntervalMs: 5000,
    });

    client.capture('custom', { a: 1 }, { force: true });
    client.setFlushIntervalMs(1000);
    await vi.advanceTimersByTimeAsync(1000);
    await client.flush();
    expect(transport).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('allows at most one in-flight flush', async () => {
    const transport = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return { ok: true } as any;
    });
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 999,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });
    await Promise.all([client.flush(), client.flush(), client.flush()]);
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('splits batches when > maxBatchSize', async () => {
    const transport = vi.fn(async () => ({ ok: true } as any));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 2,
      flushIntervalMs: 999999,
    });
    client.capture('custom', { a: 1 }, { force: true });
    client.capture('custom', { a: 2 }, { force: true });
    client.capture('custom', { a: 3 }, { force: true });
    // 触发 capture 内部的自动 flush（queue >= maxBatchSize）
    await new Promise((r) => setTimeout(r, 0));
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('drops events on non-429 4xx to avoid infinite retry', async () => {
    const transport = vi.fn(async () => ({ ok: false, status: 400 } as any));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 50,
      flushIntervalMs: 999999,
      retryPolicy: { baseDelayMs: 1000, maxDelayMs: 1000, jitterMs: 0 },
    });
    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    expect(client.getQueueLength()).toBe(0);
    expect(client.getDroppedCountByReason().drop_4xx_400).toBe(1);
  });

  it('applies backoff when transport fails and skips flush until backoff expires', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => ({ ok: false, status: 500 }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
      retryPolicy: { baseDelayMs: 1000, maxDelayMs: 1000, jitterMs: 0 },
    });

    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('uses retryAfterMs from transport response (429)', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => ({ ok: false, status: 429, retryAfterMs: 2000 }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
      retryPolicy: { baseDelayMs: 1000, maxDelayMs: 1000, jitterMs: 0 },
    });

    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1999);
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('drops on non-429 4xx (no backoff, no infinite retry)', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => ({ ok: false, status: 400 }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
      retryPolicy: { baseDelayMs: 1000, maxDelayMs: 1000, jitterMs: 0 },
    });

    client.capture('custom', { a: 1 }, { force: true });
    await client.flush();
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(client.getQueueLength()).toBe(0);
    vi.useRealTimers();
  });

  it('stops extending backoff after maxRetryWindowMs reached', async () => {
    vi.useFakeTimers();
    const transport = vi.fn(async () => ({ ok: false, status: 500 }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 99,
      flushIntervalMs: 999999,
      retryPolicy: { baseDelayMs: 1000, maxDelayMs: 1000, jitterMs: 0, maxRetryWindowMs: 1500 },
    });

    client.capture('custom', { a: 1 }, { force: true });
    await client.flush(); // attempt #1, backoff start
    await vi.advanceTimersByTimeAsync(1000);
    await client.flush(); // attempt #2, within window
    await vi.advanceTimersByTimeAsync(1000); // now beyond window
    await client.flush(); // should not be blocked by backoff window reset
    expect(transport).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it('shutdown calls teardown in reverse setup order', async () => {
    const order: string[] = [];
    const transport = vi.fn(async () => ({ ok: true }));
    const client = new PrismClient({
      projectKey: 'p1',
      endpoint: 'http://localhost/x',
      ingestToken: 't',
      platform: 'test',
      getSessionId: () => 'sid',
      transport,
      maxBatchSize: 10,
      flushIntervalMs: 999999,
      plugins: [
        {
          name: 'first',
          setup: () => {
            order.push('setup-a');
            return () => {
              order.push('teardown-a');
            };
          },
        },
        {
          name: 'second',
          setup: () => {
            order.push('setup-b');
            return () => {
              order.push('teardown-b');
            };
          },
        },
      ],
    });
    expect(order).toEqual(['setup-a', 'setup-b']);
    await client.shutdown(false);
    expect(order).toEqual(['setup-a', 'setup-b', 'teardown-b', 'teardown-a']);
  });
});

