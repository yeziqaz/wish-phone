/**
 * 转账 / 红包的「数据层」—— 只有纯函数，不碰 DOM，所以能单测。
 *
 * 为什么不改表结构、不升 DB_VERSION：
 *   钱是一次性事件，不是会话属性。Message 已经有 extra:
 *   Record<string, unknown> 这个给扩展留的口子（引用、收藏、撤销都走它），
 *   再为它加一张表、升一次版本、写一次迁移，收益和风险不成比例。
 *
 * 为什么金额存数字、显示才带 ¥：
 *   prefs.ts 里存的是数字，core/ 不认识「¥」；这里也存数字，
 *   格式化统一交给 money.ts 的 formatMoney —— 三处口径一致。
 */
import { formatMoney } from '../money';

/** 两种钱：转账给人、红包讨个彩头 */
export type PayKind = 'transfer' | 'redpacket';

/**
 * 收款状态。
 *   pending  —— 刚发出去，等对方点
 *   received —— 对方收了
 *   returned —— 退回来了（余额已经补回去）
 */
export type PayStatus = 'pending' | 'received' | 'returned';

export interface PayInfo {
  kind: PayKind;
  amount: number;
  note: string;
  status: PayStatus;
}

/** 备注上限。和红包/转账的习惯一致，也免得卡片被撑成两行 */
export const NOTE_MAX = 24;

const KIND_LABEL: Record<PayKind, string> = {
  transfer: '转账',
  redpacket: '红包',
};

const STATUS_LABEL: Record<PayKind, Record<PayStatus, string>> = {
  transfer: {
    pending: '待对方收款',
    received: '已收款',
    returned: '已退回',
  },
  redpacket: {
    pending: '待对方领取',
    received: '已领取',
    returned: '已退回',
  },
};

/** 卡的正面那两个字 */
export function payKindLabel(kind: PayKind): string {
  return KIND_LABEL[kind];
}

/** 卡底部那行状态字 */
export function payStatusLabel(kind: PayKind, status: PayStatus): string {
  return STATUS_LABEL[kind][status] ?? '';
}

function isPayKind(value: unknown): value is PayKind {
  return value === 'transfer' || value === 'redpacket';
}

function isPayStatus(value: unknown): value is PayStatus {
  return value === 'pending' || value === 'received' || value === 'returned';
}

/**
 * 从一条消息里读出转账 / 红包信息。
 *
 * 不是钱消息就返回 null —— 调用方据此决定走气泡还是走卡片。
 * 字段坏了也返回 null：宁可当成普通消息显示正文，也不要画半张空卡。
 */
export function payInfoOf(message: { extra?: Record<string, unknown> }): PayInfo | null {
  const raw = message.extra?.pay;
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const kind = record.kind;
  if (!isPayKind(kind)) return null;
  const amount = Number(record.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const noteRaw = record.note;
  const note = typeof noteRaw === 'string' ? noteRaw.slice(0, NOTE_MAX) : '';
  const status = isPayStatus(record.status) ? record.status : 'pending';
  return { kind, amount, note, status };
}

/**
 * 钱消息的正文。
 *
 * 为什么还要正文：AI 读历史只认 content。
 * 卡片是画给人看的，正文是写给模型看的 —— 两者都得有，且要对得上。
 */
export function payContentText(info: PayInfo): string {
  const head = `[${payKindLabel(info.kind)} ${formatMoney(info.amount)}]`;
  return info.note ? `${head} 备注：${info.note}` : head;
}

/**
 * 从正文反推钱信息（只在 extra 缺失时兜底，不用于正常流程）。
 *
 * 场景：用户手工迁移 / 导入的聊天记录里只有正文，没有 extra。
 */
export function parsePayContent(text: string): PayInfo | null {
  const match = /^\[(转账|红包)\s*¥?([\d.]+)\](?:\s*备注：(.*))?$/.exec(text.trim());
  if (!match) return null;
  const kind: PayKind = match[1] === '转账' ? 'transfer' : 'redpacket';
  const amount = Number(match[2]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    kind,
    amount,
    note: (match[3] ?? '').slice(0, NOTE_MAX),
    status: 'received',
  };
}

/**
 * 给 AI 的一句旁白：钱已经到了，你该有反应。
 *
 * 为什么不带金额以外的东西：模型不需要知道「谁收了」，
 * 它只知道自己收到了钱 —— 收钱的人是它。
 */
export function payPromptHint(info: PayInfo, fromUserName: string): string {
  const amount = formatMoney(info.amount);
  const note = info.note ? `，备注「${info.note}」` : '';
  if (info.kind === 'transfer') {
    return `${fromUserName}给你转账了 ${amount}${note}。`;
  }
  return `${fromUserName}给你发了一个红包，${amount}${note}。`;
}

/** 把状态改成新的，返回新的 extra。只做一层浅拷贝，别的字段原样保留 */
export function withPayStatus(
  message: { extra?: Record<string, unknown> },
  status: PayStatus,
): Record<string, unknown> | null {
  const info = payInfoOf(message);
  if (!info) return null;
  return { ...(message.extra ?? {}), pay: { ...info, status } };
}