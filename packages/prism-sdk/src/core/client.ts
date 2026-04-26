import { BreadcrumbBuffer } from './breadcrumb.js';
import { createEventId } from './id.js';
import { idbClear, idbLoadPending, idbSavePending } from './idb-outbox.js';
import { sanitizeValue } from './sanitize.js';
import { shouldSample } from './sampling.js';
import type {
  PrismCoreConfig,
  PrismEvent,
  PrismEventType,
  PrismBreadcrumb,
  PrismPluginCleanup,
  PrismPluginContext,
} from './types.js';

export const PRISM_SDK_VERSION = '0.1.0';

export class PrismClient {
  private readonly config: PrismCoreConfig;
  private readonly breadcrumbs: BreadcrumbBuffer;
  private queue: PrismEvent[] = [];
  private flushTimer: ReturnType<typeof setInterval> | undefined;
  private flushIntervalMs: number;
  private closed = false;
  private flushInFlight: Promise<void> | undefined;
  private backoffUntilMs = 0;
  private backoffAttempt = 0;
  private backoffStartMs = 0;
  private readonly pluginCleanups: PrismPluginCleanup[] = [];
  private readonly persist?: { dbName: string; maxItems: number };
  private userId: string | undefined;
  private droppedCountByType: Record<string, number> = {};
  private droppedCountByReason: Record<string, number> = {};
  private capturedCountByType: Record<string, number> = {};

  constructor(config: PrismCoreConfig) {
    this.config = config;
    if (config.persistQueue && typeof globalThis === 'object' && globalThis !== null && 'indexedDB' in globalThis) {
      this.persist = {
        dbName: config.persistQueue.dbName ?? 'prism-outbox',
        maxItems: Math.min(500, Math.max(10, config.persistQueue.maxItems ?? 100)),
      };
      void this.restoreFromIdb();
    }
    this.breadcrumbs = new BreadcrumbBuffer(
      config.maxBreadcrumbs ?? 30,
      config.maxBreadcrumbDataChars ?? 1024,
    );
    this.flushIntervalMs = config.flushIntervalMs ?? 5000;
    this.resetFlushTimer();
    this.installPlugins();
  }

  private resetFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }
    if (typeof setInterval === 'undefined') return;
    const interval = Math.max(1000, Math.min(300_000, this.flushIntervalMs));
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, interval);
  }

  setFlushIntervalMs(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.flushIntervalMs = ms;
    this.resetFlushTimer();
  }

  private async restoreFromIdb(): Promise<void> {
    if (!this.persist || this.closed) return;
    const pending = await idbLoadPending(this.persist.dbName);
    if (pending.length === 0) return;
    // IDB 中存的必须是“已脱敏/裁剪”后的事件；恢复时做一次快速校验，避免把敏感数据带回内存
    const safe = pending.filter((e) => isSafeRestoredEvent(e));
    this.queue = [...safe, ...this.queue];
    void this.flush();
  }

  private createPluginContext(): PrismPluginContext {
    const ctx: PrismPluginContext = {
      capture: (type, payload, options) => {
        this.capture(type, payload, options);
      },
      addBreadcrumb: (entry) => {
        this.addBreadcrumb(entry);
      },
      flush: (useBeacon) => this.flush(useBeacon),
      platform: this.config.platform,
    };
    if (this.config.release !== undefined) ctx.release = this.config.release;
    if (this.config.env !== undefined) ctx.env = this.config.env;
    return ctx;
  }

  private installPlugins(): void {
    const list = this.config.plugins;
    if (!list?.length) return;
    const pluginCtx = this.createPluginContext();
    for (const plugin of list) {
      const cleanup = plugin.setup(pluginCtx);
      if (typeof cleanup === 'function') {
        this.pluginCleanups.push(cleanup);
      }
    }
  }

  addBreadcrumb(entry: Omit<PrismBreadcrumb, 't'> & { t?: string }): void {
    const extra = this.config.sensitiveKeys ?? [];
    const safeMessage =
      typeof entry.message === 'string'
        ? String(sanitizeValue(entry.message, extra, this.sanitizeOptions()))
        : entry.message;
    const safeData =
      entry.data !== undefined
        ? (sanitizeValue(entry.data, extra, this.breadcrumbSanitizeOptions()) as Record<string, unknown>)
        : undefined;
    const row: Omit<PrismBreadcrumb, 't'> & { t?: string } = {
      category: entry.category,
      message: safeMessage as string,
    };
    if (safeData !== undefined) row.data = safeData;
    if (entry.t !== undefined) row.t = entry.t;
    this.breadcrumbs.add(row);
  }

  /** 默认关闭：业务显式注入后才会随事件上报 */
  setUserId(id: string | undefined): void {
    this.userId = sanitizeUserId(id);
  }

  capture(
    type: PrismEventType,
    payload: Record<string, unknown>,
    options?: { sample?: boolean; force?: boolean; sampleRate?: number },
  ): void {
    if (this.closed) return;
    const rate = options?.sampleRate ?? (this.config.sampleRate ?? 1);
    const force = options?.force === true;
    if (!force && options?.sample !== false && !shouldSample(rate)) {
      this.bumpDropped(type);
      this.bumpDroppedReason('sampled_out');
      return;
    }

    const event = this.buildEvent(type, payload, rate);
    this.capturedCountByType[type] = (this.capturedCountByType[type] ?? 0) + 1;
    const max = this.config.maxBatchSize ?? 20;
    this.enqueue(event);
    if (this.persist) {
      void idbSavePending(this.persist.dbName, this.queue, this.persist.maxItems);
    }
    if (this.queue.length >= max) {
      void this.flush();
    }
    if (this.config.debug === true && typeof console !== 'undefined') {
      try {
        console.debug('[prism]', type, event);
      } catch {
        // ignore
      }
    }
  }

  private enqueue(event: PrismEvent): void {
    const maxQueueLength = this.config.maxQueueLength;
    if (maxQueueLength === undefined || !Number.isFinite(maxQueueLength) || maxQueueLength <= 0) {
      this.queue.push(event);
      return;
    }

    const policy = this.config.dropPolicy ?? 'drop_low_priority';
    if (policy === 'drop_newest') {
      if (this.queue.length >= maxQueueLength) {
        this.bumpDropped(event.type);
        return;
      }
      this.queue.push(event);
      return;
    }

    this.queue.push(event);
    if (this.queue.length <= maxQueueLength) return;

    if (policy === 'drop_oldest') {
      const dropN = this.queue.length - maxQueueLength;
      for (let i = 0; i < dropN; i++) this.bumpDropped(this.queue[i]!.type);
      this.queue = this.queue.slice(this.queue.length - maxQueueLength);
      return;
    }

    // drop_low_priority：优先丢低优先级，尽量保留 error/web_vital
    const before = this.queue;
    const after = dropLowPriority(this.queue, maxQueueLength);
    if (after.length < before.length) {
      const kept = new Set(after.map((e) => e.eventId));
      for (const e of before) {
        if (!kept.has(e.eventId)) this.bumpDropped(e.type);
      }
    }
    this.queue = after;
  }

  private bumpDropped(type: PrismEventType): void {
    this.droppedCountByType[type] = (this.droppedCountByType[type] ?? 0) + 1;
  }

  getDroppedCountByType(): Record<string, number> {
    return { ...this.droppedCountByType };
  }

  private bumpDroppedReason(reason: string): void {
    const k = String(reason).slice(0, 64);
    this.droppedCountByReason[k] = (this.droppedCountByReason[k] ?? 0) + 1;
  }

  getDroppedCountByReason(): Record<string, number> {
    return { ...this.droppedCountByReason };
  }

  getStats(): {
    queueLength: number;
    capturedCountByType: Record<string, number>;
    droppedCountByType: Record<string, number>;
    droppedCountByReason: Record<string, number>;
  } {
    return {
      queueLength: this.queue.length,
      capturedCountByType: { ...this.capturedCountByType },
      droppedCountByType: { ...this.droppedCountByType },
      droppedCountByReason: { ...this.droppedCountByReason },
    };
  }

  private buildEvent(type: PrismEventType, payload: Record<string, unknown>, sampleRate: number): PrismEvent {
    const extra = this.config.sensitiveKeys ?? [];
    const bc = type === 'error' ? this.breadcrumbs.snapshot() : undefined;

    const event: PrismEvent = {
      eventId: createEventId(),
      type,
      timestamp: new Date().toISOString(),
      platform: this.config.platform,
      sdkVersion: this.config.sdkVersion ?? PRISM_SDK_VERSION,
      sessionId: this.config.getSessionId(),
      payload: sanitizeValue(payload, extra, this.sanitizeOptions()) as Record<string, unknown>,
      sampleRate,
    };

    if (this.config.release !== undefined) event.release = this.config.release;
    if (this.config.env !== undefined) event.env = this.config.env;
    const uid = this.userId ?? sanitizeUserId(this.config.getUserId?.());
    if (uid !== undefined) event.userId = uid;
    const route = this.config.getRoute?.();
    if (route !== undefined) event.route = route;
    const device = this.config.getDevice?.();
    if (device !== undefined) event.device = device;
    const network = this.config.getNetwork?.();
    if (network !== undefined) event.network = network;
    if (bc !== undefined && bc.length > 0) event.breadcrumbs = bc;

    return this.clipEventIfTooLarge(event);
  }

  private clipEventIfTooLarge(event: PrismEvent): PrismEvent {
    // 目标：单条事件整体 JSON 不超过 64KB（经验阈值，避免服务端/网络放大）
    const MAX_EVENT_BYTES = 64 * 1024;
    try {
      const raw = JSON.stringify(event);
      if (raw.length <= MAX_EVENT_BYTES) return event;

      const payloadRaw = JSON.stringify(event.payload);
      const preview = payloadRaw.slice(0, 4096);
      return {
        ...event,
        payload: {
          _truncated: true,
          reason: 'payload_too_large',
          preview,
        },
      };
    } catch {
      return {
        ...event,
        payload: { _truncated: true, reason: 'serialize_failed' },
      };
    }
  }

  private sanitizeOptions(): {
    maxDepth?: number;
    maxKeys?: number;
    maxArrayLength?: number;
    maxStringLength?: number;
  } {
    const out: {
      maxDepth?: number;
      maxKeys?: number;
      maxArrayLength?: number;
      maxStringLength?: number;
      __seen?: WeakSet<object>;
    } = {};
    if (this.config.maxDepth !== undefined) out.maxDepth = this.config.maxDepth;
    if (this.config.maxKeys !== undefined) out.maxKeys = this.config.maxKeys;
    if (this.config.maxArrayLength !== undefined) out.maxArrayLength = this.config.maxArrayLength;
    if (this.config.maxStringLength !== undefined) out.maxStringLength = this.config.maxStringLength;
    out.__seen = new WeakSet();
    return out;
  }

  private breadcrumbSanitizeOptions(): {
    maxDepth?: number;
    maxKeys?: number;
    maxArrayLength?: number;
    maxStringLength?: number;
    __seen?: WeakSet<object>;
  } {
    // breadcrumbs 应更保守：避免 data 过大挤占事件体
    const out: {
      maxDepth?: number;
      maxKeys?: number;
      maxArrayLength?: number;
      maxStringLength?: number;
      __seen?: WeakSet<object>;
    } = {};
    if (this.config.maxDepth !== undefined) out.maxDepth = Math.min(this.config.maxDepth, 4);
    else out.maxDepth = 4;
    if (this.config.maxKeys !== undefined) out.maxKeys = Math.min(this.config.maxKeys, 32);
    else out.maxKeys = 32;
    if (this.config.maxArrayLength !== undefined) out.maxArrayLength = Math.min(this.config.maxArrayLength, 16);
    else out.maxArrayLength = 16;
    if (this.config.maxStringLength !== undefined) out.maxStringLength = Math.min(this.config.maxStringLength, 512);
    else out.maxStringLength = 512;
    out.__seen = new WeakSet();
    return out;
  }

  async flush(useBeacon = false): Promise<void> {
    if (this.closed || this.queue.length === 0) return;
    if (this.flushInFlight) return this.flushInFlight;
    if (this.config.retryPolicy && Date.now() < this.backoffUntilMs) return;
    this.flushInFlight = this.flushImpl(useBeacon).finally(() => {
      this.flushInFlight = undefined;
    });
    return this.flushInFlight;
  }

  private async flushImpl(useBeacon: boolean): Promise<void> {
    const batch = this.queue;
    this.queue = [];
    const chunkSize = Math.max(1, Math.min(100, this.config.maxBatchSize ?? 20));
    const chunks: PrismEvent[][] = [];
    for (let i = 0; i < batch.length; i += chunkSize) {
      chunks.push(batch.slice(i, i + chunkSize));
    }

    const failed: PrismEvent[] = [];
    try {
      for (let idx = 0; idx < chunks.length; idx++) {
        const c = chunks[idx]!;
        const body = JSON.stringify({
          projectKey: this.config.projectKey,
          events: c,
        } satisfies { projectKey: string; events: PrismEvent[] });

        const res = await this.config.transport({
          body,
          useBeacon,
          contentType: 'application/json',
        });
        if (!res.ok) {
          const status = res.status;
          if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429) {
            const reason = `drop_4xx_${status}`;
            for (const e of c) {
              this.bumpDropped(e.type);
              this.bumpDroppedReason(reason);
            }
            for (const rest of chunks.slice(idx + 1)) {
              for (const e of rest) {
                this.bumpDropped(e.type);
                this.bumpDroppedReason(reason);
              }
            }
            return;
          }
          if (this.config.retryPolicy) {
            const shouldBackoff = status === undefined ? true : status === 429 || status >= 500;
            if (shouldBackoff) this.applyBackoff(res.retryAfterMs);
          }
          failed.push(...c);
          throw new Error(`transport not ok${res.status ? ` (status=${res.status})` : ''}`);
        }
      }

      this.backoffAttempt = 0;
      this.backoffUntilMs = 0;
      if (this.persist) {
        if (this.queue.length === 0) {
          await idbClear(this.persist.dbName);
        } else {
          await idbSavePending(this.persist.dbName, this.queue, this.persist.maxItems);
        }
      }
    } catch {
      this.queue = [...failed, ...this.queue];
      if (this.persist) {
        await idbSavePending(this.persist.dbName, this.queue, this.persist.maxItems);
      }
    }
  }

  private applyBackoff(retryAfterMs?: number): void {
    const policy = this.config.retryPolicy;
    if (!policy) return;
    const now = Date.now();
    if (this.backoffAttempt === 0) {
      this.backoffStartMs = now;
    }
    const windowMax = policy.maxRetryWindowMs ?? 10 * 60 * 1000;
    if (windowMax > 0 && now - this.backoffStartMs >= windowMax) {
      // 超过总窗口：不再增加退避，等下一次 flush 由定时器/业务触发再尝试
      this.backoffAttempt = 0;
      this.backoffUntilMs = 0;
      this.backoffStartMs = 0;
      return;
    }
    const delay =
      retryAfterMs && Number.isFinite(retryAfterMs) && retryAfterMs > 0
        ? Math.round(retryAfterMs)
        : computeBackoffMs(this.backoffAttempt, policy);
    this.backoffAttempt += 1;
    this.backoffUntilMs = now + delay;
  }

  async shutdown(useBeacon = true): Promise<void> {
    if (this.flushTimer !== undefined) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }
    for (let i = this.pluginCleanups.length - 1; i >= 0; i--) {
      try {
        const fn = this.pluginCleanups[i];
        if (fn) fn();
      } catch {
        /* 插件 teardown 异常不阻塞 shutdown */
      }
    }
    this.pluginCleanups.length = 0;
    await this.flush(useBeacon);
    this.closed = true;
  }

  /** 供测试或扩展 */
  getQueueLength(): number {
    return this.queue.length;
  }
}

function priorityForType(t: PrismEventType): number {
  // 数字越大越重要
  if (t === 'error' || t === 'web_vital') return 3;
  if (t === 'http_error' || t === 'resource_error' || t === 'http_slow') return 2;
  return 1; // timing/custom/healthcheck
}

function dropLowPriority(queue: PrismEvent[], maxLen: number): PrismEvent[] {
  if (queue.length <= maxLen) return queue;
  const out = [...queue];
  while (out.length > maxLen) {
    let idx = -1;
    let minP = Infinity;
    for (let i = 0; i < out.length; i++) {
      const p = priorityForType(out[i]!.type);
      if (p < minP) {
        minP = p;
        idx = i;
        if (minP === 1) break;
      }
    }
    if (idx >= 0) out.splice(idx, 1);
    else break;
  }
  // 极端情况下仍超长：兜底丢最早
  return out.length > maxLen ? out.slice(out.length - maxLen) : out;
}

function isSafeRestoredEvent(e: PrismEvent): boolean {
  // 非严格校验：只做最关键的“token 不应出现”的防线
  const deny = ['authorization', 'cookie', 'token', 'access_token', 'refresh_token'];
  try {
    const s = JSON.stringify(e);
    return !deny.some((k) => s.toLowerCase().includes(k));
  } catch {
    return false;
  }
}

function computeBackoffMs(
  attempt: number,
  policy: { baseDelayMs?: number; maxDelayMs?: number; jitterMs?: number },
): number {
  const base = Math.max(10, policy.baseDelayMs ?? 1000);
  const max = Math.max(base, policy.maxDelayMs ?? 60000);
  const jitter = Math.max(0, policy.jitterMs ?? 500);
  const raw = Math.min(max, base * Math.pow(2, Math.max(0, attempt)));
  const j = jitter > 0 ? Math.floor(Math.random() * (jitter + 1)) : 0;
  return raw + j;
}

function sanitizeUserId(id: string | undefined): string | undefined {
  if (!id) return undefined;
  const s = String(id).trim();
  if (!s) return undefined;
  const MAX = 128;
  return s.length > MAX ? s.slice(0, MAX) : s;
}

export function createPrismClient(config: PrismCoreConfig): PrismClient {
  return new PrismClient(config);
}
