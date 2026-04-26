import { createEventId } from '../core/id.js';

const SESSION_KEY = 'prism.sid';
const SESSION_META_KEY = 'prism.sid.meta';

export type PrismWebSessionScope = 'tab' | 'browser';

export interface PrismWebSessionOptions {
  /** tab=每个标签页独立；browser=同域共享（localStorage） */
  scope?: PrismWebSessionScope;
  /** 滚动窗口：在过去 N 分钟内活跃则复用，否则新建（默认 30） */
  rollingMinutes?: number;
}

function getStore(scope: PrismWebSessionScope): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return scope === 'browser' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readMeta(store: Storage): { updatedAt: number } | null {
  try {
    const raw = store.getItem(SESSION_META_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw) as { updatedAt?: unknown };
    const updatedAt = typeof obj.updatedAt === 'number' ? obj.updatedAt : NaN;
    if (!Number.isFinite(updatedAt)) return null;
    return { updatedAt };
  } catch {
    return null;
  }
}

function writeMeta(store: Storage, updatedAt: number): void {
  try {
    store.setItem(SESSION_META_KEY, JSON.stringify({ updatedAt }));
  } catch {
    // ignore
  }
}

export function createWebSessionIdProvider(opts?: PrismWebSessionOptions): () => string {
  const scope: PrismWebSessionScope = opts?.scope ?? 'tab';
  const rollingMinutes = opts?.rollingMinutes ?? 30;
  const ttlMs = Math.max(1, rollingMinutes) * 60_000;

  return () => {
    const store = getStore(scope);
    if (!store) return createEventId();
    const now = Date.now();
    const meta = readMeta(store);
    const prev = store.getItem(SESSION_KEY);
    const shouldReuse = !!prev && !!meta && now - meta.updatedAt >= 0 && now - meta.updatedAt <= ttlMs;
    const sid = shouldReuse ? prev! : createEventId();
    try {
      store.setItem(SESSION_KEY, sid);
    } catch {
      return createEventId();
    }
    writeMeta(store, now);
    return sid;
  };
}

/** 兼容旧用法：默认 tab scope + 30min rolling */
export function getOrCreateWebSessionId(): string {
  return createWebSessionIdProvider()();
}
