import crypto from 'node:crypto';

function normalizeMessage(m: string | undefined): string {
  if (!m) return '';
  return m.trim().slice(0, 512);
}

function topFrames(stack: string | undefined, maxFrames = 3): string[] {
  if (!stack) return [];
  const lines = stack
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  // 跳过第一行 "Error: xxx"
  const frames = lines.slice(1).filter((l) => l.startsWith('at '));
  return frames.slice(0, maxFrames).map((l) => l.slice(0, 200));
}

export function fingerprintV1(input: { type: string; message?: string; stack?: string }): string {
  const msg = normalizeMessage(input.message);
  const frames = topFrames(input.stack);
  const raw = JSON.stringify({ v: 1, type: input.type, msg, frames });
  return crypto.createHash('sha1').update(raw).digest('hex');
}

export function fingerprintV1Debug(input: { type: string; message?: string; stack?: string }): {
  fingerprint: string;
  normalized: { msg: string; frames: string[] };
} {
  const msg = normalizeMessage(input.message);
  const frames = topFrames(input.stack);
  const raw = JSON.stringify({ v: 1, type: input.type, msg, frames });
  return { fingerprint: crypto.createHash('sha1').update(raw).digest('hex'), normalized: { msg, frames } };
}

