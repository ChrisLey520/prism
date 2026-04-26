import { describe, expect, it, vi } from 'vitest';
import { createFetchTransport } from './transport.js';

describe('gzip transport', () => {
  it('falls back to plain json when CompressionStream missing', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock as any);
    // ensure no CompressionStream
    (globalThis as any).CompressionStream = undefined;

    const send = createFetchTransport('http://x', 't', { gzip: true });
    await send({ body: '{"a":1}', useBeacon: false });

    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect((init.headers as any)['Content-Encoding']).toBeUndefined();
    expect(init.body).toBe('{"a":1}');
  });
});

