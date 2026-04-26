import { z } from 'zod';

const eventTypes = [
  'error',
  'resource_error',
  'http_error',
  'http_slow',
  'web_vital',
  'timing',
  'healthcheck',
  'session_start',
  'session_end',
  'custom',
] as const;

const breadcrumbSchema = z.object({
  t: z.string(),
  category: z.string(),
  message: z.string(),
  data: z.record(z.unknown()).optional(),
});

const webVitalPayloadSchema = z
  .object({
    name: z.string().min(1).max(16),
    value: z.number(),
    delta: z.number().optional(),
    id: z.string().optional(),
    rating: z.string().optional(),
    navigationType: z.string().optional(),
    entries: z.array(z.unknown()).optional(),
  })
  .strict();

const timingPayloadSchema = z
  .object({
    name: z.string().min(1).max(64),
    durationMs: z.number().optional(),
    route: z.string().max(2048).optional(),
    url: z.string().max(2048).optional(),
    initiatorType: z.string().max(64).optional(),
    transferSize: z.number().optional(),
    encodedBodySize: z.number().optional(),
    decodedBodySize: z.number().optional(),
    startTime: z.number().optional(),
    entryType: z.string().max(64).optional(),
    // click
    tag: z.string().max(32).optional(),
    id: z.string().max(64).optional(),
    class: z.string().max(64).optional(),
    text: z.string().max(64).optional(),
  })
  .strict();

const httpPayloadSchema = z
  .object({
    url: z.string().max(2048),
    method: z.string().max(16).optional(),
    status: z.number().int().min(0).max(999).optional(),
    durationMs: z.number().optional(),
    reason: z.string().max(128).optional(),
    message: z.string().max(512).optional(),
  })
  .strict();

export const prismEventSchema = z
  .object({
    eventId: z.string().min(8).max(64),
    type: z.enum(eventTypes),
    timestamp: z.string(),
    platform: z.string().min(1).max(64),
    sdkVersion: z.string().min(1).max(32),
    sessionId: z.string().min(4).max(128),
    payload: z.record(z.unknown()),
    release: z.string().max(128).optional(),
    env: z.string().max(32).optional(),
    userId: z.string().max(128).optional(),
    route: z.string().max(2048).optional(),
    device: z.record(z.unknown()).optional(),
    network: z.string().max(32).optional(),
    sampleRate: z.number().min(0).max(1).optional(),
    breadcrumbs: z.array(breadcrumbSchema).max(50).optional(),
  })
  .strict()
  .superRefine((ev, ctx) => {
    // 最小 payload schema 校验：只对高频且结构稳定的类型做严格校验，避免写入异常字段
    const p = ev.payload;
    const check =
      ev.type === 'web_vital'
        ? webVitalPayloadSchema.safeParse(p)
        : ev.type === 'timing'
          ? timingPayloadSchema.safeParse(p)
          : ev.type === 'http_error' || ev.type === 'http_slow'
            ? httpPayloadSchema.safeParse(p)
            : { success: true as const };
    if (!check.success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid payload schema', path: ['payload'] });
    }
  });

export const ingestBatchSchema = z
  .object({
    projectKey: z.string().min(1).max(128),
    events: z.array(prismEventSchema).min(1).max(100),
  })
  .strict();

export type IngestBatchInput = z.infer<typeof ingestBatchSchema>;
