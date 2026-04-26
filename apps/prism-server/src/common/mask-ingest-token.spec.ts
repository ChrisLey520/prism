import { describe, expect, it } from 'vitest';
import { maskIngestToken } from './mask-ingest-token';

describe('maskIngestToken', () => {
  it('masks long hex token', () => {
    const full = `${'a'.repeat(4)}${'c'.repeat(56)}${'b'.repeat(4)}`;
    expect(maskIngestToken(full)).toBe('aaaa…bbbb');
  });

  it('short secret collapses to placeholder', () => {
    expect(maskIngestToken('abc')).toBe('••••');
  });
});
