import { describe, expect, it, vi } from 'vitest';
import { initPrismWeb } from './init.js';

describe('web longtask', () => {
  it('registers PerformanceObserver when enabled', () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    const PO = vi.fn(function (this: any, cb: any) {
      (this as any)._cb = cb;
      return { observe, disconnect };
    }) as unknown as { new (cb: any): { observe: any; disconnect: any } };

    const addEventListener = vi.fn();
    const w = { PerformanceObserver: PO, addEventListener } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() } as unknown as Document);

    const client = initPrismWeb({
      projectKey: 'p',
      endpoint: 'http://x/v1/ingest/batch',
      ingestToken: 't',
      app: { config: {} } as any,
      enabled: true,
      captureLongTasks: true,
      captureWebVitals: false,
      captureGlobalErrors: false,
      captureVueErrors: false,
    });

    // smoke: observer created and observe called with longtask
    expect(PO).toHaveBeenCalled();
    expect(observe).toHaveBeenCalledWith({ entryTypes: ['longtask'] });
    expect(typeof (client as any).capture).toBe('function');
  });
});

