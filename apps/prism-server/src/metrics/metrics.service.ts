import { Injectable } from '@nestjs/common';

@Injectable()
export class MetricsService {
  private rateLimitHits = 0;
  private duplicateEventHits = 0;

  incRateLimitHit(): void {
    this.rateLimitHits += 1;
  }

  incDuplicateEventHit(): void {
    this.duplicateEventHits += 1;
  }

  snapshot(): { rateLimitHits: number; duplicateEventHits: number } {
    return { rateLimitHits: this.rateLimitHits, duplicateEventHits: this.duplicateEventHits };
  }
}

// 轻量内存指标：避免在测试环境依赖 reflect metadata 注入
export const metricsSingleton = new MetricsService();

