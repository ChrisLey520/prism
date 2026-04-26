const DEFAULT_DENY = new Set([
  'password',
  'passwd',
  'token',
  'authorization',
  'cookie',
  'cookies',
  'secret',
  'apikey',
  'api_key',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
]);

const MAX_DEPTH = 8;
const MAX_KEYS = 64;
const MAX_ARRAY = 32;
const MAX_STRING = 2048;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isProbablyDomLike(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const anyV = v as Record<string, unknown>;
  return (
    typeof anyV['nodeType'] === 'number' ||
    typeof anyV['tagName'] === 'string' ||
    typeof anyV['innerHTML'] === 'string' ||
    typeof anyV['outerHTML'] === 'string'
  );
}

export type PrismSanitizeOptions = {
  maxDepth?: number;
  maxKeys?: number;
  maxArrayLength?: number;
  maxStringLength?: number;
};

/** 浅层复制并脱敏，用于事件 payload / breadcrumb */
export function sanitizeValue(
  value: unknown,
  extraDenyKeys: string[],
  options?: PrismSanitizeOptions,
  depth = 0,
  keyCount: { n: number } = { n: 0 },
): unknown {
  const seen = (options as (PrismSanitizeOptions & { __seen?: WeakSet<object> }) | undefined)?.__seen;
  const maxDepth = options?.maxDepth ?? MAX_DEPTH;
  const maxKeys = options?.maxKeys ?? MAX_KEYS;
  const maxArrayLength = options?.maxArrayLength ?? MAX_ARRAY;
  const maxStringLength = options?.maxStringLength ?? MAX_STRING;

  if (depth > maxDepth) return '[MaxDepth]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > maxStringLength ? `${value.slice(0, maxStringLength)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'function') return '[Function]';
  if (Array.isArray(value)) {
    if (seen) {
      if (seen.has(value)) return '[Circular]';
      seen.add(value);
    }
    return value.slice(0, maxArrayLength).map((x) => sanitizeValue(x, extraDenyKeys, options, depth + 1, keyCount));
  }
  if (value instanceof Error) {
    const out: Record<string, unknown> = {
      name: value.name,
      message: value.message,
    };
    if (typeof value.stack === 'string') out.stack = value.stack;
    return sanitizeValue(out, extraDenyKeys, options, depth + 1, keyCount);
  }
  if (isProbablyDomLike(value)) return '[DOM]';
  if (!isPlainObject(value)) return String(value);

  if (seen) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
  }

  const deny = new Set([...DEFAULT_DENY, ...extraDenyKeys.map((k) => k.toLowerCase())]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (keyCount.n >= maxKeys) {
      out['_truncatedKeys'] = true;
      break;
    }
    keyCount.n += 1;
    if (deny.has(k.toLowerCase())) {
      out[k] = '[Redacted]';
      continue;
    }
    out[k] = sanitizeValue(v, extraDenyKeys, options, depth + 1, keyCount);
  }
  return out;
}

/** 脱敏 URL：去掉 query */
export function sanitizeUrl(url: string, opts?: { redactQueryKeys?: string[]; maxLength?: number }): string {
  try {
    const u = new URL(url, 'http://local');
    const maxLen = opts?.maxLength ?? 512;
    const redact = (opts?.redactQueryKeys ?? []).map((k) => k.toLowerCase());
    if (redact.length > 0) {
      for (const k of [...u.searchParams.keys()]) {
        if (redact.includes(k.toLowerCase())) {
          u.searchParams.delete(k);
        }
      }
    } else {
      u.search = '';
    }
    if (u.origin === 'http://local') return u.pathname || url;
    const out = `${u.origin}${u.pathname}${u.search}`;
    return out.length > maxLen ? `${out.slice(0, maxLen)}…` : out;
  } catch {
    return url.slice(0, opts?.maxLength ?? 512);
  }
}
