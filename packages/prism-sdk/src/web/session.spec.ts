import { describe, expect, it, vi } from 'vitest';
import { createWebSessionIdProvider } from './session.js';

function mockStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear() {
      m.clear();
    },
    getItem(key: string) {
      return m.has(key) ? (m.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(m.keys())[index] ?? null;
    },
    removeItem(key: string) {
      m.delete(key);
    },
    setItem(key: string, value: string) {
      m.set(key, value);
    },
  };
}

describe('web session', () => {
  it('reuses sid within rolling window (tab scope)', () => {
    const ss = mockStorage();
    const ls = mockStorage();
    const w = { sessionStorage: ss, localStorage: ls } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.spyOn(Date, 'now').mockReturnValueOnce(1_000_000).mockReturnValueOnce(1_000_000 + 10_000);

    const getSid = createWebSessionIdProvider({ scope: 'tab', rollingMinutes: 30 });
    const a = getSid();
    const b = getSid();
    expect(a).toBe(b);
  });

  it('rotates sid after rolling window expires', () => {
    const ss = mockStorage();
    const ls = mockStorage();
    const w = { sessionStorage: ss, localStorage: ls } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.spyOn(Date, 'now').mockReturnValueOnce(1_000_000).mockReturnValueOnce(1_000_000 + 31 * 60_000);

    const getSid = createWebSessionIdProvider({ scope: 'tab', rollingMinutes: 30 });
    const a = getSid();
    const b = getSid();
    expect(a).not.toBe(b);
  });

  it('uses localStorage for browser scope', () => {
    const ss = mockStorage();
    const ls = mockStorage();
    const w = { sessionStorage: ss, localStorage: ls } as unknown as Window;
    vi.stubGlobal('window', w);
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);

    const getSid = createWebSessionIdProvider({ scope: 'browser', rollingMinutes: 30 });
    const sid = getSid();
    expect(ls.getItem('prism.sid')).toBe(sid);
  });
});

