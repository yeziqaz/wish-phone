import { getSetting, setSetting } from './db';

/**
 * 全局偏好 —— 那些「一行开关」就能表达的东西。
 *
 * 为什么单独一个文件：设置页要**写**它、桌面要**读**它，
 * 而 features 之间不许互相 import（AGENTS.md 铁律 3）。放 core/ 两边都能用。
 *
 * 另外这里刻意不使用 DOM 的 addEventListener / CustomEvent ——
 * core/ 要能在没有 DOM 的环境里跑（铁律 1），所以自己写了个极简订阅。
 */

/** 桌面顶部状态栏（时间 / 信号 / 电量）的开关 */
export const SHOW_STATUS_BAR_KEY = 'showStatusBar';

/** 聊天里把角色的动作 / 心理描写单独剥出来显示 */
export const SHOW_ACTION_NOTE_KEY = 'showActionNote';
/**
 * 发消息模式。
 *   auto   —— 发出去就等 AI 回（现在的行为，默认）
 *   manual —— 发出去先摆着，等用户再点一次才请求
 *
 * 为什么存 prefs 而不是会话属性：这是「用户怎么聊天」的习惯，
 * 不是「这间聊天室」的属性。换个人聊，习惯还是同一个。
 */
export const SEND_MODE_KEY = 'sendMode';
export type SendMode = 'auto' | 'manual';
/** 双击发送按钮快速请求回复（默认关闭） */
export const DOUBLE_CLICK_REPLY_KEY = 'doubleClickReply';
/** 输入框失焦/键盘收起时自动请求回复（默认关闭） */
export const AUTO_REPLY_ON_BLUR_KEY = 'autoReplyOnBlur';

/**
 * 「我」的身份 —— 用户在聊天里叫什么、长什么样。
 *
 * 存成 settings 表里的两个 key，不新建表：
 *   这个数据只有一份、永远只有一份（用户就是用户），
 *   为它建一张表要走 schema 迁移，不划算。
 */
export const USER_NAME_KEY = 'userName';
export const USER_AVATAR_KEY = 'userAvatar';
export const USER_SIGNATURE_KEY = 'userSignature';
export const USER_AVATAR_FRAME_KEY = 'userAvatarFrame';

/**
 * 钱包余额 —— 转账、发红包要真的扣钱。
 *
 * 同样存 settings 表：只有一份、永远只有一份，不改 schema、不升 DB_VERSION。
 * 单位是「元」，存 number，显示时再格式化成 ¥1000.00。
 */
export const WALLET_BALANCE_KEY = 'walletBalance';

/** 第一次进 App 送的体验金 */
export const WALLET_START_BALANCE = 1000;

/** 桌面 APP 位置覆盖（id -> 'grid' | 'dock'），空对象表示全部按 registry 默认位置 */
export const DESKTOP_PLACEMENT_KEY = 'desktopPlacementMap';
export type AppPlace = 'grid' | 'dock';

type Listener = () => void;

const listeners = new Set<Listener>();

/** 订阅「偏好变了」。返回取消订阅的函数 */
export function onPrefsChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function emit(): void {
  for (const fn of listeners) fn();
}

/** 内存里的一份，给同步渲染用。null = 还没加载 */
let statusBar: boolean | null = null;
let actionNote: boolean | null = null;
/** 发消息模式。null = 还没加载完，按 auto 算 */
let sendMode: SendMode | null = null;
let doubleClickReply = false;
let autoReplyOnBlur = false;

/** 用户身份。空字符串 = 没设过，界面用「我」兜底 */
let userName = '';
let userAvatar = '';
let userSignature = '';
let avatarFrameId = '';

/** 钱包余额。null = 还没加载完 */
let walletBalance: number | null = null;
let desktopPlacement: Record<string, AppPlace> = {};

/** 启动时读一次。没存过就是开 —— 用户没表态时不该「悄悄关掉」 */
export async function loadPrefs(): Promise<void> {
  const [
    barValue,
    noteValue,
    nameValue,
    avatarValue,
    signatureValue,
    frameValue,
    balanceValue,
    modeValue,
    placementValue,
    doubleClickValue,
    autoReplyValue,
  ] = await Promise.all([
    getSetting<boolean>(SHOW_STATUS_BAR_KEY),
    getSetting<boolean>(SHOW_ACTION_NOTE_KEY),
    getSetting<string>(USER_NAME_KEY),
    getSetting<string>(USER_AVATAR_KEY),
    getSetting<string>(USER_SIGNATURE_KEY),
    getSetting<string>(USER_AVATAR_FRAME_KEY),
    getSetting<number>(WALLET_BALANCE_KEY),
    getSetting<string>(SEND_MODE_KEY),
    getSetting<string>(DESKTOP_PLACEMENT_KEY),
    getSetting<boolean>(DOUBLE_CLICK_REPLY_KEY),
    getSetting<boolean>(AUTO_REPLY_ON_BLUR_KEY),
  ]);
  // 顶栏：没表态时开（没存过不该「悄悄关掉」）
  statusBar = barValue !== false;
  // 动作描写：没表态时关。这是附加功能，默认不打扰对话
  actionNote = noteValue === true;
  // 发送模式：没表态时 auto —— 老用户升级后手感不能变
  sendMode = modeValue === 'manual' ? 'manual' : 'auto';
  doubleClickReply = doubleClickValue === true;
  autoReplyOnBlur = autoReplyValue === true;
  userName = typeof nameValue === 'string' ? nameValue : '';
  userAvatar = typeof avatarValue === 'string' ? avatarValue : '';
  userSignature = typeof signatureValue === 'string' ? signatureValue : '';
  avatarFrameId = typeof frameValue === 'string' ? frameValue : '';
  // 钱包：没存过就是首次启动，发体验金并落库（下次启动读到真实值）
  if (typeof balanceValue === 'number' && Number.isFinite(balanceValue)) {
    walletBalance = balanceValue;
  } else {
    walletBalance = WALLET_START_BALANCE;
    void setSetting(WALLET_BALANCE_KEY, walletBalance);
  }
  desktopPlacement = parsePlacementMap(placementValue);
  emit();
}

/** 桌面顶栏该不该显示。还没加载完时默认显示 */
export function statusBarVisible(): boolean {
  return statusBar !== false;
}

export function setStatusBarVisible(on: boolean): void {
  statusBar = on;
  void setSetting(SHOW_STATUS_BAR_KEY, on);
  emit();
}

/**
 * 聊天里要不要把角色的动作 / 心理单独剥出来显示。
 *
 * 默认关：一进来就是干净的纯对话气泡。
 * 想看的用户自己去「设置 → 聊天」打开。
 */
export function actionNoteVisible(): boolean {
  return actionNote === true;
}
export function setActionNoteVisible(on: boolean): void {
  actionNote = on;
  void setSetting(SHOW_ACTION_NOTE_KEY, on);
  emit();
}

/**
 * 发消息模式。
 *
 * auto：发出去就收起键盘、等几秒自动请求 AI —— 一直以来的行为。
 * manual：发出去先摆着，要用户再点一下「请求回复」才发请求。
 *
 * 还没加载完时按 auto 算：宁可多问一次，也别让首屏看起来「点了没反应」。
 */
export function sendModeValue(): SendMode {
  return sendMode === 'manual' ? 'manual' : 'auto';
}

export function setSendMode(mode: SendMode): void {
  sendMode = mode;
  void setSetting(SEND_MODE_KEY, mode);
  emit();
}
export function doubleClickReplyEnabled(): boolean { return doubleClickReply; }
export function setDoubleClickReplyEnabled(on: boolean): void {
  doubleClickReply = on;
  void setSetting(DOUBLE_CLICK_REPLY_KEY, on);
  emit();
}
export function autoReplyOnBlurEnabled(): boolean { return autoReplyOnBlur; }
export function setAutoReplyOnBlurEnabled(on: boolean): void {
  autoReplyOnBlur = on;
  void setSetting(AUTO_REPLY_ON_BLUR_KEY, on);
  emit();
}



/* ---------- 「我」的身份 ---------- */

/** 用户在聊天里叫什么。没设过就是「我」 */
export function displayUserName(): string {
  const trimmed = userName.trim();
  return trimmed || '我';
}

/** 用户头像的 key（data URL 或空） */
export function userAvatarKey(): string {
  return userAvatar;
}

/** 个性签名，没设就是空 */
export function userSignatureText(): string {
  return userSignature.trim();
}

export function setUserName(name: string): void {
  userName = name;
  void setSetting(USER_NAME_KEY, name);
  emit();
}

export function setUserAvatar(key: string): void {
  userAvatar = key;
  void setSetting(USER_AVATAR_KEY, key);
  emit();
}

export function setUserSignature(text: string): void {
  userSignature = text;
  void setSetting(USER_SIGNATURE_KEY, text);
  emit();
}

/** 用户头像框的内置 id（空 = 无框） */
export function userAvatarFrame(): string {
  return avatarFrameId;
}

export function setUserAvatarFrame(id: string): void {
  avatarFrameId = id;
  void setSetting(USER_AVATAR_FRAME_KEY, id);
  emit();
}

/* ---------- 钱包 ---------- */

/**
 * 余额（元）。还没加载完时按体验金算 —— 首屏闪一个 ¥0.00 会让人以为钱没了。
 *
 * 这里只做「取到两位小数的数字」，格式化交给 UI：
 *   core/ 不该知道「¥」长什么样（铁律 1 的精神：不掺展示）。
 */
export function walletBalanceValue(): number {
  const value = walletBalance;
  if (typeof value !== 'number' || !Number.isFinite(value)) return WALLET_START_BALANCE;
  return roundMoney(value);
}

/** 直接设余额（充值 / 重置用）。负数一律归零，不允许透支 */
export function setWalletBalance(amount: number): void {
  const next = roundMoney(Math.max(0, Number.isFinite(amount) ? amount : 0));
  walletBalance = next;
  void setSetting(WALLET_BALANCE_KEY, next);
  emit();
}

/**
 * 加减余额。转账 / 收红包都走这里。
 *
 * @returns 是否成功。钱不够时不改余额、返回 false —— 调用方据此提示用户
 */
export function changeWalletBalance(delta: number): boolean {
  const current = walletBalanceValue();
  const next = roundMoney(current + delta);
  if (next < 0) return false;
  walletBalance = next;
  void setSetting(WALLET_BALANCE_KEY, next);
  emit();
  return true;
}

/** 金额一律两位小数，避免 0.1 + 0.2 = 0.30000000000000004 这种事 */
function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/* ---------- 桌面 APP 位置覆盖 ---------- */

function parsePlacementMap(raw: unknown): Record<string, AppPlace> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, AppPlace> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'grid' || v === 'dock') result[k] = v;
    }
    return result;
  } catch {
    return {};
  }
}

export function appPlaceOverride(appId: string): AppPlace | undefined {
  return desktopPlacement[appId];
}

export function setAppPlace(appId: string, place: AppPlace | null): void {
  if (place === null) {
    delete desktopPlacement[appId];
  } else {
    desktopPlacement[appId] = place;
  }
  void setSetting(DESKTOP_PLACEMENT_KEY, JSON.stringify(desktopPlacement));
  emit();
}
