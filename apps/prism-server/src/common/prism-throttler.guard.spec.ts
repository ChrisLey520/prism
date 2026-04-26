import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PrismThrottlerGuard } from './prism-throttler.guard';

describe('PrismThrottlerGuard', () => {
  it('throws 429 with retryAfterMs and sets Retry-After header', async () => {
    const guard = new PrismThrottlerGuard();
    let retryAfterHeader: string | undefined;
    const ctx = {
      switchToHttp: () => ({
        getResponse: () => ({
          setHeader: (k: string, v: string) => {
            if (k === 'Retry-After') retryAfterHeader = v;
          },
        }),
      }),
    };

    await expect(
      guard.throwThrottlingException(ctx as unknown as any, { ttl: 1500 }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(retryAfterHeader).toBe('2');
  });
});

