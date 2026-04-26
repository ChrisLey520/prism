import type { TransportSend } from '../core/types.js';
import { getUni } from './types.js';

export function createUniTransport(endpoint: string, ingestToken: string): TransportSend {
  return ({ body, url, headers }) => {
    const uni = getUni();
    if (!uni) return Promise.resolve({ ok: false });

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(body) as Record<string, unknown>;
    } catch {
      return Promise.resolve({ ok: false });
    }

    return new Promise((resolve) => {
      uni.request({
        url: url ?? endpoint,
        method: 'POST',
        header: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ingestToken}`,
          ...(headers ?? {}),
        },
        data: parsed,
        success: (res) => {
          const ok = res.statusCode === 202 || (res.statusCode >= 200 && res.statusCode < 300);
          resolve({ ok, status: res.statusCode });
        },
        fail: () => resolve({ ok: false }),
      });
    });
  };
}
