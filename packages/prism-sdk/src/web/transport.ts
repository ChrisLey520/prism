import type { TransportSend } from '../core/types.js';

/** 使用 fetch；卸载时使用 keepalive（sendBeacon 无法带 Authorization，故不用） */
export function createFetchTransport(
  endpoint: string,
  ingestToken: string,
  options?: { gzip?: boolean },
): TransportSend {
  return async ({ body, useBeacon, url, headers }) => {
    let outBody: BodyInit = body;
    const outHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ingestToken}`,
      ...(headers ?? {}),
    };

    if (options?.gzip === true && typeof body === 'string') {
      try {
        const CS = (globalThis as unknown as { CompressionStream?: any }).CompressionStream;
        if (typeof CS === 'function') {
          const cs = new CS('gzip');
          const bytes = new TextEncoder().encode(body);
          const compressedStream = new Blob([bytes]).stream().pipeThrough(cs);
          const ab = await new Response(compressedStream).arrayBuffer();
          outBody = new Uint8Array(ab) as unknown as BodyInit;
          outHeaders['Content-Encoding'] = 'gzip';
        }
      } catch {
        // ignore: fallback to plain json
      }
    }
    const init: RequestInit = {
      method: 'POST',
      headers: {
        ...outHeaders,
      },
      body: outBody as any,
      keepalive: useBeacon === true,
    };
    try {
      const r = await fetch(url ?? endpoint, init);
      const ok = r.status === 202 || r.ok;
      let retryAfterMs: number | undefined;
      if (!ok && r.status === 429) {
        const ra = r.headers.get('Retry-After');
        if (ra) {
          const sec = Number(ra);
          if (Number.isFinite(sec) && sec > 0) {
            retryAfterMs = Math.round(sec * 1000);
          } else {
            const t = Date.parse(ra);
            if (!Number.isNaN(t)) {
              const delta = t - Date.now();
              if (delta > 0) retryAfterMs = Math.round(delta);
            }
          }
        }
      }
      const out: { ok: boolean; status: number; retryAfterMs?: number } = { ok, status: r.status };
      if (retryAfterMs !== undefined) out.retryAfterMs = retryAfterMs;
      return out;
    } catch {
      return { ok: false };
    }
  };
}
