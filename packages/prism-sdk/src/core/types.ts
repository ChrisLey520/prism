/** 与 prism-contracts 对齐 */
export type PrismEventType =
  | 'error'
  | 'resource_error'
  | 'http_error'
  | 'http_slow'
  | 'web_vital'
  | 'timing'
  | 'healthcheck'
  | 'session_start'
  | 'session_end'
  | 'custom';

export interface PrismBreadcrumb {
  t: string;
  category: string;
  message: string;
  data?: Record<string, unknown>;
}

export interface PrismEvent {
  eventId: string;
  type: PrismEventType;
  timestamp: string;
  platform: string;
  sdkVersion: string;
  sessionId: string;
  payload: Record<string, unknown>;
  release?: string;
  env?: string;
  userId?: string;
  route?: string;
  device?: Record<string, unknown>;
  network?: string;
  sampleRate?: number;
  breadcrumbs?: PrismBreadcrumb[];
}

export interface IngestBatchRequest {
  projectKey: string;
  events: PrismEvent[];
}

export type TransportSendResult = {
  ok: boolean;
  status?: number;
  retryAfterMs?: number;
};

export type TransportSend = (input: {
  url?: string;
  body: string;
  useBeacon?: boolean;
  contentType?: string;
  headers?: Record<string, string>;
}) => Promise<TransportSendResult>;

/** 插件 teardown，与 setup 注册顺序相反执行 */
export type PrismPluginCleanup = () => void;

/** 不暴露 ingestToken / transport，避免第三方插件滥用 */
export interface PrismPluginContext {
  capture: (
    type: PrismEventType,
    payload: Record<string, unknown>,
    options?: { sample?: boolean; force?: boolean; sampleRate?: number },
  ) => void;
  addBreadcrumb: (entry: Omit<PrismBreadcrumb, 't'> & { t?: string }) => void;
  flush: (useBeacon?: boolean) => Promise<void>;
  platform: string;
  release?: string;
  env?: string;
}

export interface PrismPlugin {
  name: string;
  setup: (ctx: PrismPluginContext) => void | PrismPluginCleanup;
}

export interface PrismCoreConfig {
  projectKey: string;
  /** 完整 ingest URL，如 https://host/v1/ingest/batch */
  endpoint: string;
  ingestToken: string;
  platform: string;
  /** 0~1，默认 1 */
  sampleRate?: number;
  release?: string;
  env?: string;
  /** 会话 ID，由平台注入 */
  getSessionId: () => string;
  /** userId（默认不注入；由平台或业务选择性开启） */
  getUserId?: () => string | undefined;
  /** 当前路由，由平台注入 */
  getRoute?: () => string | undefined;
  getDevice?: () => Record<string, unknown> | undefined;
  getNetwork?: () => string | undefined;
  /** 脱敏：额外敏感字段名（小写匹配） */
  sensitiveKeys?: string[];
  /** 脱敏：URL query 需要移除的 key（大小写不敏感） */
  redactQueryKeys?: string[];
  /** 对象裁剪：最大深度（默认 8） */
  maxDepth?: number;
  /** 对象裁剪：最大 key 数（默认 64） */
  maxKeys?: number;
  /** 数组裁剪：最大长度（默认 32） */
  maxArrayLength?: number;
  /** 字符串裁剪：最大长度（默认 2048） */
  maxStringLength?: number;
  /** 队列上限：避免无界内存增长（默认不限制） */
  maxQueueLength?: number;
  /**
   * 丢弃策略（队列触顶时）
   * - drop_low_priority：优先丢 timing/custom/healthcheck，其次 http_* / resource_error，最后 error/web_vital
   * - drop_oldest：始终丢最早的事件
   * - drop_newest：始终丢最新的事件（不推荐，但可用）
   */
  dropPolicy?: 'drop_low_priority' | 'drop_oldest' | 'drop_newest';
  /** 失败退避重试（默认关闭） */
  retryPolicy?: {
    /** 初始退避（默认 1000ms） */
    baseDelayMs?: number;
    /** 最大退避（默认 60000ms） */
    maxDelayMs?: number;
    /** 总退避窗口上限（默认 10 分钟）；超过窗口后不再继续退避（避免永远不发送） */
    maxRetryWindowMs?: number;
    /** 抖动上限（默认 500ms） */
    jitterMs?: number;
  };
  maxBatchSize?: number;
  flushIntervalMs?: number;
  /** 面包屑条数上限 */
  maxBreadcrumbs?: number;
  /** 单条 breadcrumb data 序列化长度上限 */
  maxBreadcrumbDataChars?: number;
  transport: TransportSend;
  /** 覆盖默认 SDK 版本号 */
  sdkVersion?: string;
  /** 自定义采集插件，构造时依次 setup；shutdown 时逆序 teardown 再 flush */
  plugins?: PrismPlugin[];
  /**
   * 仅浏览器：IndexedDB 持久化内存队列（已脱敏后的 PrismEvent）。
   * flush 失败时回灌；条数上限默认 100。
   */
  persistQueue?: { maxItems?: number; dbName?: string };
  /** debug 模式：console 输出 + 采集统计 */
  debug?: boolean;
}
