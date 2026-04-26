import { describe, expect, it, vi } from 'vitest';
import { initPrismWeb } from './init.js';

describe('web interaction timing', () => {
  it('registers click listener when enabled', () => {
    const addEventListener = vi.fn();
    const w = { addEventListener } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() } as unknown as Document);

    initPrismWeb({
      projectKey: 'p',
      endpoint: 'http://x/v1/ingest/batch',
      ingestToken: 't',
      app: { config: {} } as any,
      enabled: true,
      captureInteractionTiming: true,
      captureWebVitals: false,
      captureGlobalErrors: false,
      captureVueErrors: false,
    });

    expect(addEventListener).toHaveBeenCalledWith('click', expect.any(Function), { capture: true });
  });
});

