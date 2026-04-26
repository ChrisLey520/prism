import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { metricsSingleton } from '../metrics/metrics.service';

@Injectable()
export class PrismThrottlerGuard extends ThrottlerGuard {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override async throwThrottlingException(context: any, throttlerLimitDetail?: any): Promise<void> {
    metricsSingleton.incRateLimitHit();
    const res = context?.switchToHttp?.()?.getResponse?.();
    const ttlMs =
      typeof throttlerLimitDetail?.ttl === 'number'
        ? throttlerLimitDetail.ttl
        : typeof throttlerLimitDetail?.timeToExpire === 'number'
          ? throttlerLimitDetail.timeToExpire
          : 60_000;
    const retryAfterMs = Math.max(0, Math.round(ttlMs));

    if (res && typeof res.setHeader === 'function') {
      res.setHeader('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
    }

    throw new HttpException(
      {
      code: 'PRISM_RATE_LIMITED',
      message: 'rate limited',
      retryAfterMs,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

