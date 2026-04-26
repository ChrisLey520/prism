import { Module } from '@nestjs/common';
import { AlertEvaluatorService } from './alert-evaluator.service';
import { ReleaseDailyService } from './release-daily.service';
import { RetentionService } from './retention.service';
import { WebVitalsAggregatorService } from './web-vitals-aggregator.service';

@Module({
  providers: [RetentionService, AlertEvaluatorService, ReleaseDailyService, WebVitalsAggregatorService],
})
export class JobsModule {}
