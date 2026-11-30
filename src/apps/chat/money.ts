/**
 * 金额的显示与解析 —— 钱包、转账、红包共用一份。
 *
 * 为什么单独一个文件而不是塞进 core/：
 *   「¥」和「元」是聊天这个 APP 的显示口径，core/ 只存数字（见 prefs.ts 的注释）。
 *   放 chat/ 根下，home/ 和 room/ 都能 import，又不跨 APP（铁律 3）。
 */

/** 单笔金额上限。防手滑输入 99999999 把体验金玩成笑话 */
export const MAX_AMOUNT = 100000;

/**
 * 把数字格式化成 `¥1000.00`。
 *
 * 非法值一律当 0 显示 —— 宁可显示 ¥0.00，也不要显示 ¥NaN。
 */
export function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `¥${safe.toFixed(2)}`;
}

/**
 * 解析用户输入的金额。
 *
 * 容忍这些写法：`100`、`12.5`、`12.50`、`0.01`、`¥100`、`100 元`、全角数字。
 * 拒绝：空、负数、0、非数字、超过 MAX_AMOUNT。
 *
 * @returns 合法的两位小数金额；不合法返回 null
 */
export function parseAmount(text: string): number | null {
  // 全角数字 / 全角句点先转半角，手机上中文输入法很容易吐全角
  const normalized = text
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[．。]/g, '.')
    .replace(/[¥￥,\s元块]/g, '');
  if (!normalized) return null;
  if (!/^\d*(\.\d{0,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) return null;
  if (rounded > MAX_AMOUNT) return null;
  return rounded;
}