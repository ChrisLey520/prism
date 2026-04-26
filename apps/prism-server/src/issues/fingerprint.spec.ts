import { describe, expect, it } from 'vitest';
import { fingerprintV1, fingerprintV1Debug } from './fingerprint';

describe('fingerprintV1', () => {
  it('is stable for same inputs and trims message', () => {
    const a = fingerprintV1({ type: 'error', message: ' boom ', stack: 'Error: boom\nat a\nat b' });
    const b = fingerprintV1({ type: 'error', message: 'boom', stack: 'Error: boom\nat a\nat b' });
    expect(a).toBe(b);
  });

  it('uses top frames only', () => {
    const dbg = fingerprintV1Debug({
      type: 'error',
      message: 'x',
      stack: ['Error: x', 'at f1', 'at f2', 'at f3', 'at f4'].join('\n'),
    });
    expect(dbg.normalized.frames).toHaveLength(3);
  });
});

