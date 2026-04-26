import type { App } from 'vue';
import type { AxiosInstance } from 'axios';
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals';
import { createPrismClient, type PrismClient } from '../core/client.js';
import { sanitizeUrl } from '../core/sanitize.js';
import type { PrismPlugin } from '../core/types.js';
import { createFetchTransport } from './transport.js';
import { createWebSessionIdProvider, getOrCreateWebSessionId, type PrismWebSessionOptions } from './session.js';

/** 与 vue-router 兼容的最小形状，避免 SDK 强依赖 vue-router */
export interface WebRouterLike {
  currentRoute: { value: { path?: string; name?: string | symbol; query?: Record<string, unknown> } };
  afterEach: (guard: () => void) => void;
}

export interface PrismWebOptions {
  projectKey: string;
  /** 完整 URL，如 https://host/v1/ingest/batch */
  endpoint: string;
  ingestToken: string;
  app: App;
  router?: WebRouterLike;
  axios?: AxiosInstance;
  sampleRate?: number;
  release?: string;
  env?: string;
  /** 为 false 时不采集（仅保留空实现） */
  enabled?: boolean;
  captureVueErrors?: boolean;
  captureWebVitals?: boolean;
  captureGlobalErrors?: boolean;
  /** 自定义采集插件（在内置 router/错误/web-vitals 等之前完成 setup） */
  plugins?: PrismPlugin[];
  /** 开启 IndexedDB 持久化队列（flush 失败回灌）；传 true 使用默认上限 */
  persistQueue?: boolean | { maxItems?: number; dbName?: string };
  /** 脱敏：URL query 需要移除的 key（大小写不敏感） */
  redactQueryKeys?: string[];
  /** 脱敏：URL 最大长度（默认 512） */
  maxUrlLength?: number;
  /** 对象裁剪：最大深度（默认 8） */
  maxDepth?: number;
  /** 对象裁剪：最大 key 数（默认 64） */
  maxKeys?: number;
  /** 数组裁剪：最大长度（默认 32） */
  maxArrayLength?: number;
  /** 字符串裁剪：最大长度（默认 2048） */
  maxStringLength?: number;
  /** sessionId 策略：scope + rolling window（默认 tab + 30min） */
  session?: PrismWebSessionOptions;
  /** userId 注入：默认不注入；开启后会随事件一起上报 */
  getUserId?: () => string | undefined;
  /** 可选 session_start/session_end（默认关闭） */
  captureSession?: boolean;
  /** Long Task 采集（PerformanceObserver longtask，默认关闭） */
  captureLongTasks?: boolean;
  /** Resource Timing 采集（PerformanceObserver resource，默认关闭） */
  captureResourceTiming?: boolean;
  /** 包装 window.fetch 以采集 http 详情（默认关闭） */
  wrapFetch?: boolean;
  /** 交互/路由 timing 采集（默认关闭） */
  captureInteractionTiming?: boolean;
  /** 定期上报 healthcheck（包含 droppedCount/queueLength，默认关闭） */
  captureHealthcheck?: boolean;
  healthcheckIntervalMs?: number;
  /** gzip 压缩批量 body（可选，默认关闭；依赖 CompressionStream） */
  gzip?: boolean;
  /** 动态调整 flushInterval（弱网/后台）：默认关闭 */
  dynamicFlushInterval?: boolean;
  /** debug 模式：console 输出 + 采集统计 */
  debug?: boolean;
}

function deviceSummary(): Record<string, unknown> {
  if (typeof navigator === 'undefined') return {};
  return {
    language: navigator.language,
    userAgent: navigator.userAgent?.slice(0, 256),
    platform: navigator.platform,
  };
}

function noopClient(): PrismClient {
  const stub = {
    addBreadcrumb: () => {},
    capture: () => {},
    flush: async () => {},
    shutdown: async () => {},
    getQueueLength: () => 0,
  };
  return stub as unknown as PrismClient;
}

function reportVital(client: PrismClient, metric: Metric): void {
  const unit = metric.name === 'CLS' ? 'unitless' : 'ms';
  client.capture(
    'web_vital',
    {
      name: metric.name,
      value: metric.value,
      unit,
      rating: metric.rating,
      id: metric.id,
      navigationType: metric.navigationType,
    },
    { sample: true, sampleRate: 0.2 },
  );
}

/** 浏览器端初始化 Prism；返回 client 供业务 addBreadcrumb / capture。 */
export function initPrismWeb(options: PrismWebOptions): PrismClient {
  if (options.enabled === false) {
    return noopClient();
  }

  const transport = createFetchTransport(options.endpoint, options.ingestToken, { gzip: options.gzip === true });
  let currentRoute: string | undefined;
  const sanitizeUrlOpts =
    options.redactQueryKeys || options.maxUrlLength !== undefined
      ? {
          ...(options.redactQueryKeys ? { redactQueryKeys: options.redactQueryKeys } : {}),
          ...(options.maxUrlLength !== undefined ? { maxLength: options.maxUrlLength } : {}),
        }
      : undefined;

  const coreConfig = {
    projectKey: options.projectKey,
    endpoint: options.endpoint,
    ingestToken: options.ingestToken,
    platform: 'web',
    sampleRate: options.sampleRate ?? 1,
    getSessionId: options.session ? createWebSessionIdProvider(options.session) : getOrCreateWebSessionId,
    getRoute: () => currentRoute,
    getDevice: deviceSummary,
    transport,
    ...(options.redactQueryKeys ? { redactQueryKeys: options.redactQueryKeys } : {}),
    ...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
    ...(options.maxKeys !== undefined ? { maxKeys: options.maxKeys } : {}),
    ...(options.maxArrayLength !== undefined ? { maxArrayLength: options.maxArrayLength } : {}),
    ...(options.maxStringLength !== undefined ? { maxStringLength: options.maxStringLength } : {}),
    ...(options.release !== undefined ? { release: options.release } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.getUserId !== undefined ? { getUserId: options.getUserId } : {}),
    ...(options.plugins !== undefined && options.plugins.length > 0 ? { plugins: options.plugins } : {}),
    ...(options.persistQueue === true
      ? { persistQueue: {} }
      : options.persistQueue && typeof options.persistQueue === 'object'
        ? { persistQueue: options.persistQueue }
        : {}),
    ...(options.debug === true ? { debug: true } : {}),
  };
  const client = createPrismClient(coreConfig);

  // 可选 session_start/session_end：默认关闭，显式开启后才上报
  if (options.captureSession === true) {
    const sessionStartedAt = Date.now();
    client.capture(
      'session_start',
      {
        startedAt: new Date(sessionStartedAt).toISOString(),
        source: 'init',
      },
      { force: true },
    );
    if (typeof window !== 'undefined') {
      let flushScheduled = false;
      const flushOnce = () => {
        if (flushScheduled) return;
        flushScheduled = true;
        try {
          window.setTimeout(() => {
            try {
              void client.flush(true);
            } finally {
              flushScheduled = false;
            }
          }, 50);
        } catch {
          void client.flush(true);
          flushScheduled = false;
        }
      };
      const onEnd = (reason: string) => {
        const endedAt = Date.now();
        client.capture(
          'session_end',
          {
            startedAt: new Date(sessionStartedAt).toISOString(),
            endedAt: new Date(endedAt).toISOString(),
            durationMs: Math.max(0, endedAt - sessionStartedAt),
            reason,
          },
          { force: true },
        );
        flushOnce();
      };
      window.addEventListener('pagehide', () => onEnd('pagehide'));
      window.addEventListener('beforeunload', () => onEnd('beforeunload'));
      document?.addEventListener?.('visibilitychange', () => {
        if (document.visibilityState === 'hidden') onEnd('visibility:hidden');
      });
    }
  }

  if (options.router) {
    const syncRoute = () => {
      try {
        const r = options.router!.currentRoute.value;
        const path = r.path ?? r.name?.toString() ?? '';
        const q = r.query && Object.keys(r.query).length ? '?' + new URLSearchParams(r.query as Record<string, string>).toString().slice(0, 200) : '';
        currentRoute = sanitizeUrl(path + q, sanitizeUrlOpts);
      } catch {
        currentRoute = undefined;
      }
    };
    let navStart = Date.now();
    syncRoute();
    options.router.afterEach(() => {
      const dur = Date.now() - navStart;
      syncRoute();
      client.addBreadcrumb({ category: 'navigation', message: `route:${currentRoute ?? ''}` });
      if (options.captureInteractionTiming === true) {
        client.capture(
          'timing',
          { name: 'route_change', route: currentRoute ?? '', durationMs: Math.max(0, dur) },
          { sampleRate: 0.2 },
        );
      }
      navStart = Date.now();
    });
  }

  if (options.captureInteractionTiming === true && typeof window !== 'undefined') {
    try {
      window.addEventListener(
        'click',
        (ev) => {
          try {
            const t = ev.target as unknown as { tagName?: string; id?: string; className?: string; textContent?: string };
            const tag = typeof t?.tagName === 'string' ? t.tagName.toLowerCase() : 'unknown';
            const id = typeof t?.id === 'string' ? t.id.slice(0, 64) : '';
            const cls = typeof t?.className === 'string' ? t.className.toString().slice(0, 64) : '';
            const text = typeof t?.textContent === 'string' ? t.textContent.trim().slice(0, 64) : '';
            client.capture(
              'timing',
              {
                name: 'click',
                tag,
                ...(id ? { id } : {}),
                ...(cls ? { class: cls } : {}),
                ...(text ? { text } : {}),
                route: currentRoute,
              },
              { sampleRate: 0.05 },
            );
          } catch {
            // ignore
          }
        },
        { capture: true },
      );
    } catch {
      // ignore
    }
  }

  if (options.captureHealthcheck === true && typeof window !== 'undefined') {
    const interval = Math.min(300_000, Math.max(10_000, options.healthcheckIntervalMs ?? 60_000));
    try {
      window.setInterval(() => {
        try {
          client.capture(
            'healthcheck',
            {
              queueLength: client.getQueueLength(),
              droppedCountByType: client.getDroppedCountByType(),
              droppedCountByReason: client.getDroppedCountByReason(),
            },
            { sample: false },
          );
        } catch {
          // ignore
        }
      }, interval);
    } catch {
      // ignore
    }
  }

  if (options.dynamicFlushInterval === true && typeof window !== 'undefined') {
    try {
      document?.addEventListener?.('visibilitychange', () => {
        try {
          const hidden = document.visibilityState === 'hidden';
          client.setFlushIntervalMs(hidden ? 20_000 : 5_000);
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  }

  if (options.captureGlobalErrors !== false && typeof window !== 'undefined') {
    window.addEventListener('error', (ev) => {
      const msg = ev.message || 'Error';
      const stack = ev.error instanceof Error ? ev.error.stack : undefined;
      client.capture(
        'error',
        {
          message: msg,
          stack,
          filename: ev.filename,
          lineno: ev.lineno,
          colno: ev.colno,
          source: 'window.error',
        },
        { force: true },
      );
    });
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev.reason;
      const message = reason instanceof Error ? reason.message : String(reason);
      const stack = reason instanceof Error ? reason.stack : undefined;
      client.capture('error', { message, stack, source: 'unhandledrejection' }, { force: true });
    });
  }

  if (options.captureVueErrors !== false) {
    const prev = options.app.config.errorHandler;
    options.app.config.errorHandler = (err, instance, info) => {
      const message = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      client.capture(
        'error',
        {
          message,
          stack,
          info,
          source: 'vue',
          componentName:
            instance &&
            typeof instance === 'object' &&
            '$options' in instance &&
            typeof (instance as { $options?: { name?: string } }).$options?.name === 'string'
              ? (instance as { $options: { name?: string } }).$options.name
              : undefined,
        },
        { force: true },
      );
      if (typeof prev === 'function') {
        prev(err, instance, info);
      }
    };
  }

  if (options.captureWebVitals !== false && typeof window !== 'undefined') {
    try {
      onLCP((m) => reportVital(client, m));
      onINP((m) => reportVital(client, m));
      onCLS((m) => reportVital(client, m));
      onFCP((m) => reportVital(client, m));
      onTTFB((m) => reportVital(client, m));
    } catch {
      /* 忽略 web-vitals 异常 */
    }
  }

  // Long Task：默认关闭；开启后上报 timing 事件
  if (options.captureLongTasks === true && typeof window !== 'undefined') {
    try {
      const PO = (window as unknown as { PerformanceObserver?: any }).PerformanceObserver;
      if (typeof PO === 'function') {
        const obs = new PO((list: { getEntries: () => Array<{ duration?: number; startTime?: number; name?: string }> }) => {
          for (const e of list.getEntries()) {
            const dur = typeof e.duration === 'number' ? e.duration : undefined;
            if (dur === undefined) continue;
            // W3C longtask: duration > 50ms
            client.capture(
              'timing',
              {
                name: 'long_task',
                durationMs: Math.round(dur),
                startTimeMs: typeof e.startTime === 'number' ? Math.round(e.startTime) : undefined,
              },
              { sampleRate: 0.2 },
            );
          }
        });
        obs.observe({ entryTypes: ['longtask'] });
        // best-effort cleanup
        window.addEventListener('pagehide', () => {
          try {
            obs.disconnect();
          } catch {
            // ignore
          }
        });
      }
    } catch {
      // ignore
    }
  }

  if (options.captureResourceTiming === true && typeof window !== 'undefined') {
    try {
      const PO = (window as unknown as { PerformanceObserver?: any }).PerformanceObserver;
      if (typeof PO === 'function') {
        const obs = new PO((list: { getEntries: () => Array<Record<string, unknown>> }) => {
          for (const e of list.getEntries()) {
            const name = typeof e['name'] === 'string' ? (e['name'] as string) : '';
            const initiatorType = typeof e['initiatorType'] === 'string' ? (e['initiatorType'] as string) : undefined;
            const duration = typeof e['duration'] === 'number' ? (e['duration'] as number) : undefined;
            if (!name || duration === undefined) continue;
            client.capture(
              'timing',
              {
                name: 'resource_timing',
                url: sanitizeUrl(name, sanitizeUrlOpts),
                initiatorType,
                durationMs: Math.round(duration),
                transferSize: typeof e['transferSize'] === 'number' ? (e['transferSize'] as number) : undefined,
                encodedBodySize: typeof e['encodedBodySize'] === 'number' ? (e['encodedBodySize'] as number) : undefined,
                decodedBodySize: typeof e['decodedBodySize'] === 'number' ? (e['decodedBodySize'] as number) : undefined,
              },
              { sampleRate: 0.1 },
            );
          }
        });
        obs.observe({ entryTypes: ['resource'] });
        window.addEventListener('pagehide', () => {
          try {
            obs.disconnect();
          } catch {
            // ignore
          }
        });
      }
    } catch {
      // ignore
    }
  }

  if (options.axios) {
    const ax = options.axios;
    ax.interceptors.response.use(
      (res) => {
        const start = (res.config as { metadata?: { start?: number } }).metadata?.start;
        if (start !== undefined) {
          const duration = Date.now() - start;
          if (duration > 5000) {
            client.capture(
              'http_slow',
              {
                url: sanitizeUrl(res.config.url ?? '', sanitizeUrlOpts),
                method: res.config.method,
                status: res.status,
                durationMs: duration,
              },
              { sample: true },
            );
          }
        }
        return res;
      },
      (err: unknown) => {
        const axErr = err as {
          config?: { url?: string; method?: string; metadata?: { start?: number } };
          response?: { status?: number; data?: unknown };
          message?: string;
        };
        const cfg = axErr.config;
        const start = cfg?.metadata?.start;
        const duration = start !== undefined ? Date.now() - start : undefined;
        client.capture(
          'http_error',
          {
            url: cfg?.url ? sanitizeUrl(cfg.url, sanitizeUrlOpts) : '',
            method: cfg?.method,
            status: axErr.response?.status,
            durationMs: duration,
            message: axErr.message,
          },
          { force: true },
        );
        return Promise.reject(err);
      },
    );
    ax.interceptors.request.use((config) => {
      (config as { metadata?: { start: number } }).metadata = { start: Date.now() };
      return config;
    });
  }

  if (options.wrapFetch === true && typeof window !== 'undefined' && typeof window.fetch === 'function') {
    try {
      const orig = window.fetch.bind(window);
      window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const start = Date.now();
        let url = '';
        let method = init?.method ?? 'GET';
        try {
          url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
          if (!init?.method && typeof input === 'object' && input && 'method' in (input as any)) {
            method = String((input as any).method || method);
          }
        } catch {
          // ignore
        }
        try {
          const res = await orig(input, init);
          const duration = Date.now() - start;
          const payload = {
            url: sanitizeUrl(url, sanitizeUrlOpts),
            method: method.toLowerCase(),
            status: res.status,
            durationMs: duration,
          };
          if (!res.ok) {
            client.capture('http_error', payload, { sample: true });
          } else if (duration > 5000) {
            client.capture('http_slow', payload, { sample: true });
          }
          return res;
        } catch (e) {
          const duration = Date.now() - start;
          client.capture(
            'http_error',
            {
              url: sanitizeUrl(url, sanitizeUrlOpts),
              method: method.toLowerCase(),
              durationMs: duration,
              message: e instanceof Error ? e.message : String(e),
            },
            { force: true },
          );
          throw e;
        }
      }) as typeof window.fetch;
    } catch {
      // ignore
    }
  }

  const flushOnLeave = () => {
    void client.flush(true);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flushOnLeave);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushOnLeave();
    });
  }

  return client;
}
