/**
 * 列表/日志等场景展示用：保留首尾少量字符，避免完整密钥进入响应体。
 * 须与 Web 端 `maskIngestToken` 规则保持一致。
 */
export function maskIngestToken(secret: string, headLen = 4, tailLen = 4): string {
  const s = String(secret);
  if (s.length <= headLen + tailLen) return '••••';
  return `${s.slice(0, headLen)}…${s.slice(-tailLen)}`;
}
