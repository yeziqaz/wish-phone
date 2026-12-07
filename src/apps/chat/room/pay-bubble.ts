/* ==========================================================================
   转账 / 红包的卡片气泡

   为什么不去改 bubbles.ts：
   bubbleRowHTML 里塞满了「说话」的规则 —— 拆气泡、剥动作描写、贴贴纸、
   渐变色。钱卡片一条都不适用：它不是话，是一张凭证。
   硬塞进去，以后每次动气泡都得绕开这一支，迟早改坏。

   所以这里单独一份，只画钱。room.ts 按 extra.pay 二选一。
   与 bubbles.ts 共用的东西只有「外壳」：头像 + .msg-content 的排布。
   ========================================================================== */

import { esc } from '../../../core/dom';
import { displayUserName, userAvatarKey } from '../../../core/prefs';
import type { Character, Message } from '../../../core/types';
import { avatarHTML } from '../../../ui/avatar';
import { avatarDecorOf } from '../beauty/render';
import { formatMoney } from '../money';
import { payInfoOf, payKindLabel, payStatusLabel, type PayInfo } from './pay';

export interface PayRowOptions {
  message: Message;
  character: Character;
  /** 这张卡现在能点（对方发来的、还没收的），点一下就算收下 */
  clickable?: boolean;
}

/**
 * 卡片本体。
 *
 * 用 span 不用 div：气泡容器 .msg-content 是 flex 纵向排的，
 * 这里所有行都是「一行字」，span + flex 足够，也免得再套一层块。
 */
function cardHTML(info: PayInfo, clickable: boolean, outgoing: boolean): string {
  const done = info.status !== 'pending';
  const cls = [
    'msg-pay',
    info.kind === 'redpacket' ? 'msg-pay--redpacket' : '',
    done ? 'is-done' : '',
    clickable ? 'is-clickable' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const note = info.note ? `<span class="msg-pay__note">${esc(info.note)}</span>` : '';
  const tag = clickable ? 'button' : 'span';
  const packet = info.kind === 'redpacket';
  const status = info.status === 'pending' && !outgoing ? '待收款' : payStatusLabel(info.kind, info.status);
  const body = packet ? `<span class="msg-pay__envelope" aria-hidden="true"></span>
    <span>${esc(info.note || '恭喜发财')}</span>${done ? `<span>${esc(status)}</span>` : ''}` :
    `<span class="msg-pay__kind">${info.status === 'received' ? '<span class="msg-pay__check" aria-hidden="true">✓</span>' : ''}${payKindLabel(info.kind)}</span>
    <span class="msg-pay__amount">${esc(formatMoney(info.amount))}</span>${note}<span class="msg-pay__status">${esc(status)}</span>`;
  return `<${tag} class="${cls}" ${clickable ? 'type="button" data-pay' : ''}>${body}</${tag}>`;
}

/**
 * 一条钱消息 → 一整行。
 *
 * 不是钱消息返回空串，调用方据此回落到 bubbleRowHTML。
 * 这样 room.ts 那边可以写成 `payRowHTML(o) || bubbleRowHTML(o)`，
 * 不用自己判断 extra.pay。
 */
export function payRowHTML(options: PayRowOptions): string {
  const { message, character, clickable = false } = options;
  const info = payInfoOf(message);
  if (!info) return '';

  const isUser = message.role === 'user';

  // 头像与气泡保持同一套：自己也有头像，否则一眼看出这是「另一套 UI」
  const avatar = isUser
    ? avatarHTML(displayUserName(), 36, userAvatarKey(), undefined, avatarDecorOf('user'))
    : avatarHTML(
        character.name || '未命名',
        36,
        character.avatarKey,
        character.avatarFrame,
        avatarDecorOf('wuli'),
      );

  // 自己发的钱：等对方收；对方发的：等你收。
  // 卡片上的状态文字由 payStatusLabel 给，这里只决定「现在能不能点」。
  return `<div class="msg-row ${isUser ? 'msg-row--user' : 'msg-row--assistant'}" data-msg-id="${esc(message.id)}">
    <div class="msg-avatar">${avatar}</div>
    <div class="msg-content">
      ${cardHTML(info, clickable, isUser)}
    </div>
  </div>`;
}
