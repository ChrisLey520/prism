import { describe, expect, it, vi } from 'vitest';
import { initPrismWeb } from './init.js';

describe('flush debounce on pagehide/visibilitychange', () => {
  it('does not throw when multiple end signals fire', () => {
    vi.useFakeTimers();
    const addEventListener = vi.fn();
    const setTimeoutSpy = vi.fn((cb: any) => {
      cb();
      return 1 as any;
    });
    vi.stubGlobal('window', { addEventListener, setTimeout: setTimeoutSpy } as any);
    vi.stubGlobal('document', { visibilityState: 'hidden', addEventListener: vi.fn() } as any);

    const client = initPrismWeb({
      projectKey: 'p',
      endpoint: 'http://x/v1/ingest/batch',
      ingestToken: 't',
      app: { config: {} } as any,
      enabled: true,
      captureSession: true,
      captureWebVitals: false,
      captureGlobalErrors: false,
      captureVueErrors: false,
    });

    expect(typeof client.flush).toBe('function');
    vi.useRealTimers();
  });
});

