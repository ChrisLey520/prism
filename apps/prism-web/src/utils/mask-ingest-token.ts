/**
 * 与 `apps/prism-server/src/common/mask-ingest-token.ts` 规则一致，用于前端提示文案。
 */
export function maskIngestToken(secret: string, headLen = 4, tailLen = 4): string {
  const s = String(secret);
  if (s.length <= headLen + tailLen) return '••••';
  return `${s.slice(0, headLen)}…${s.slice(-tailLen)}`;
}
