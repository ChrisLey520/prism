import { describe, expect, it, vi } from 'vitest';
import { initPrismWeb } from './init.js';

describe('web wrapFetch', () => {
  it('wraps window.fetch when enabled', async () => {
    const origFetch = vi.fn(async () => new Response('', { status: 500 }));
    const w = { fetch: origFetch, addEventListener: vi.fn() } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() } as unknown as Document);

    initPrismWeb({
      projectKey: 'p',
      endpoint: 'http://x/v1/ingest/batch',
      ingestToken: 't',
      app: { config: {} } as any,
      enabled: true,
      wrapFetch: true,
      captureWebVitals: false,
      captureGlobalErrors: false,
      captureVueErrors: false,
    });

    expect(window.fetch).not.toBe(origFetch as any);
    await window.fetch('https://example.com/api');
    expect(origFetch).toHaveBeenCalled();
  });
});

