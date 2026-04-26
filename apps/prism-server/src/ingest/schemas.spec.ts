import { describe, expect, it } from 'vitest';
import { ingestBatchSchema, prismEventSchema } from './schemas';

function minimalEvent(overrides: Record<string, unknown> = {}) {
  return {
    eventId: 'evt12345678',
    type: 'error',
    timestamp: '2026-01-01T00:00:00.000Z',
    platform: 'web',
    sdkVersion: '1.0.0',
    sessionId: 'sess1234',
    payload: { message: 'x' },
    ...overrides,
  };
}

describe('prismEventSchema', () => {
  it('接受合法事件', () => {
    const r = prismEventSchema.safeParse(minimalEvent());
    expect(r.success).toBe(true);
  });

  it('strict 拒绝多余字段', () => {
    const r = prismEventSchema.safeParse({ ...minimalEvent(), extra: 1 });
    expect(r.success).toBe(false);
  });

  it('eventId 过短失败', () => {
    const r = prismEventSchema.safeParse(minimalEvent({ eventId: 'short' }));
    expect(r.success).toBe(false);
  });

  it('对 timing/web_vital/http payload 做最小严格校验', () => {
    const okTiming = prismEventSchema.safeParse(
      minimalEvent({
        type: 'timing',
        payload: { name: 'long_task', durationMs: 120 },
      }),
    );
    expect(okTiming.success).toBe(true);

    const badTiming = prismEventSchema.safeParse(
      minimalEvent({
        type: 'timing',
        payload: { name: 'long_task', durationMs: 120, extra: 1 },
      }),
    );
    expect(badTiming.success).toBe(false);
  });
});

describe('ingestBatchSchema', () => {
  it('接受单条 batch', () => {
    const r = ingestBatchSchema.safeParse({
      projectKey: 'my-app',
      events: [minimalEvent()],
    });
    expect(r.success).toBe(true);
  });

  it('events 为空失败', () => {
    const r = ingestBatchSchema.safeParse({ projectKey: 'k', events: [] });
    expect(r.success).toBe(false);
  });

  it('strict 拒绝 batch 多余字段', () => {
    const r = ingestBatchSchema.safeParse({
      projectKey: 'k',
      events: [minimalEvent()],
      foo: 1,
    });
    expect(r.success).toBe(false);
  });
});
