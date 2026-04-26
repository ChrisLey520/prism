import { describe, expect, it } from 'vitest';
import { sanitizeValue, sanitizeUrl } from './sanitize.js';

describe('sanitizeValue', () => {
  it('redacts sensitive keys', () => {
    const out = sanitizeValue({ user: 'a', password: 'x', nested: { token: 't' } }, []) as Record<
      string,
      unknown
    >;
    expect(out['password']).toBe('[Redacted]');
    expect((out['nested'] as Record<string, unknown>)['token']).toBe('[Redacted]');
  });

  it('honors extra deny keys', () => {
    const out = sanitizeValue({ mySecret: 'v' }, ['mysecret']) as Record<string, unknown>;
    expect(out['mySecret']).toBe('[Redacted]');
  });

  it('extracts Error message/stack', () => {
    const e = new Error('boom');
    const out = sanitizeValue(e, []) as Record<string, unknown>;
    expect(out['message']).toBe('boom');
    expect(typeof out['stack']).toBe('string');
  });

  it('normalizes function and dom-like values', () => {
    expect(sanitizeValue(() => 1, [])).toBe('[Function]');
    expect(sanitizeValue({ nodeType: 1, tagName: 'DIV' }, [])).toBe('[DOM]');
  });

  it('handles circular references', () => {
    const a: Record<string, unknown> = {};
    a['self'] = a;
    const out = sanitizeValue(a, [], { __seen: new WeakSet<object>() } as unknown as { __seen: WeakSet<object> }) as Record<
      string,
      unknown
    >;
    expect(out['self']).toBe('[Circular]');
  });
});

describe('sanitizeUrl', () => {
  it('strips query string', () => {
    expect(sanitizeUrl('https://a.com/p?q=1')).toBe('https://a.com/p');
  });

  it('strips configured query keys', () => {
    expect(sanitizeUrl('https://a.com/p?q=1&token=abc', { redactQueryKeys: ['token'] })).toBe('https://a.com/p?q=1');
  });

  it('clips url by maxLength', () => {
    const out = sanitizeUrl('https://a.com/' + 'a'.repeat(200), { maxLength: 20 });
    expect(out.length).toBeLessThanOrEqual(21); // includes trailing ellipsis
  });
});
