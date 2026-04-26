import type { App } from 'vue';
import { createPrismClient, type PrismClient } from '../core/client.js';
import type { PrismPlugin } from '../core/types.js';
import { sanitizeUrl } from '../core/sanitize.js';
import { createUniTransport } from './transport.js';
import { getOrCreateUniSessionId } from './session.js';
import { getCurrentUniRoute } from './route.js';
import { getUni } from './types.js';

export interface PrismUniOptions {
  projectKey: string;
  endpoint: string;
  ingestToken: string;
  app: App;
  /** 显式平台，如 mp-weixin、uni-h5 */
  platform?: string;
  sampleRate?: number;
  release?: string;
  env?: string;
  enabled?: boolean;
  captureVueErrors?: boolean;
  /** 包装全局 uni.request 以采集 http 失败 */
  wrapUniRequest?: boolean;
  plugins?: PrismPlugin[];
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
  /** userId 注入：默认不注入；开启后会随事件一起上报 */
  getUserId?: () => string | undefined;
  /** 可选 session_start/session_end（默认关闭） */
  captureSession?: boolean;
  /** 定期上报 healthcheck（包含 droppedCount/queueLength，默认关闭） */
  captureHealthcheck?: boolean;
  healthcheckIntervalMs?: number;
  /** debug 模式：console 输出 + 采集统计 */
  debug?: boolean;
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

function detectPlatformLabel(fallback: string): string {
  const uni = getUni();
  try {
    const info = uni?.getSystemInfoSync?.();
    if (info?.uniPlatform) return `uni-${info.uniPlatform}`;
  } catch {
    /* ignore */
  }
  return fallback;
}

function deviceFromUni(): Record<string, unknown> | undefined {
  const uni = getUni();
  try {
    const info = uni?.getSystemInfoSync?.();
    if (!info) return undefined;
    return {
      model: info.model,
      system: info.system,
      uniPlatform: info.uniPlatform,
    };
  } catch {
    return undefined;
  }
}

/**
 * uni-app 端初始化（微信 / H5 等）；需在 createApp 之后调用。
 */
export function initPrismUni(options: PrismUniOptions): PrismClient {
  if (!options.enabled) {
    return noopClient();
  }

  const uniApi = getUni();
  const transport = createUniTransport(options.endpoint, options.ingestToken);
  const platform = options.platform ?? detectPlatformLabel('uni-unknown');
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
    platform,
    sampleRate: options.sampleRate ?? 1,
    getSessionId: getOrCreateUniSessionId,
    getRoute: () => getCurrentUniRoute(),
    getDevice: deviceFromUni,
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
    ...(options.debug === true ? { debug: true } : {}),
  };
  const client = createPrismClient(coreConfig);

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
      void client.flush(true);
    };
    try {
      uniApi?.onHide?.(() => onEnd('uni.onHide'));
      uniApi?.onUnload?.(() => onEnd('uni.onUnload'));
    } catch {
      // ignore
    }
  }

  if (uniApi?.onError) {
    uniApi.onError((msg: string) => {
      client.capture('error', { message: msg, source: 'uni.onError' }, { force: true });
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

  if (options.wrapUniRequest !== false && uniApi) {
    const raw = uniApi.request.bind(uniApi);
    uniApi.request = (opts) => {
      const start = Date.now();
      const url = typeof opts.url === 'string' ? opts.url : '';
      const origSuccess = opts.success;
      const origFail = opts.fail;
      opts.success = (res) => {
        if (res.statusCode >= 400) {
          client.capture(
            'http_error',
            {
                  url: sanitizeUrl(
                    url,
                    sanitizeUrlOpts,
                  ),
              status: res.statusCode,
              durationMs: Date.now() - start,
            },
            { force: true },
          );
        } else {
          const duration = Date.now() - start;
          if (duration > 5000) {
            client.capture(
              'http_slow',
              {
                url: sanitizeUrl(
                  url,
                  sanitizeUrlOpts,
                ),
                status: res.statusCode,
                durationMs: duration,
              },
              { sample: true, sampleRate: 0.2 },
            );
          }
        }
        if (origSuccess) origSuccess(res);
      };
      opts.fail = (err) => {
        client.capture(
          'http_error',
          {
            url: sanitizeUrl(
              url,
              sanitizeUrlOpts,
            ),
            message: String(err),
            durationMs: Date.now() - start,
          },
          { force: true },
        );
        if (origFail) origFail(err);
      };
      raw(opts);
    };
  }

  if (options.captureHealthcheck === true) {
    const interval = Math.min(300_000, Math.max(10_000, options.healthcheckIntervalMs ?? 60_000));
    if (typeof setInterval !== 'undefined') {
      setInterval(() => {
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
    }
  }

  return client;
}
