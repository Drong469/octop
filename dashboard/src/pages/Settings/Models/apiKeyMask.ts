/**
 * API key 的展示掩码：保留前 4 位与后 4 位，中间用圆点填充。
 * 卡片与配置表单共用，避免两处样式不一致。
 */
export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  if (key.length <= 10) return "•".repeat(key.length);
  return `${key.slice(0, 4)}${"•".repeat(6)}${key.slice(-4)}`;
}

/**
 * 表单输入框专用：保留前 4 位与后 4 位，中间按真实长度铺圆点，
 * 视觉上与原 key 等长。卡片展示仍用 {@link maskApiKey} 的固定长度版本。
 */
export function maskApiKeyFullLength(
  key: string | null | undefined,
): string | null {
  if (!key) return null;
  if (key.length <= 8) return "•".repeat(key.length);
  return `${key.slice(0, 4)}${"•".repeat(key.length - 8)}${key.slice(-4)}`;
}

/** 值里还带圆点，说明是掩码而非用户新输入的 key。 */
export function containsMask(value: string | null | undefined): boolean {
  return !!value && value.includes("•");
}
