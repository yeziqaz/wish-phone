/* ==========================================================================
   戳一戳

   双击对方头像触发。它落在消息流里的形态是**一条系统消息**（role: 'system'），
   不是气泡 —— 因为它不是「谁说了什么」，是「发生了一件事」。
   这一点决定了三件事：
     1. 不挂头像（bubbles.ts 里的 systemRowHTML 只画一条居中小字）
     2. 不进 AI 的历史（system 夹在对话中间，有些服务商直接 400）
     3. 但 AI 又必须知道「刚被戳了」，所以请求时临时补一条旁白（tapPromptText）

   拆成纯函数放这里，是因为它没有 DOM、能单测。
   ========================================================================== */

import type { Message } from '../../../core/types';

/**
 * 消息流里那条居中小字。
 *
 * 视角是**用户**的：用户双击了对方，所以是「你戳了戳小舞」。
 * （QQ 那边是镜像的「小舞 戳了戳你」，那是站在对方视角写的 ——
 *   同一件事两种写法，这里统一成「屏幕上这个人看到的样子」。）
 */
export function tapNoticeText(targetName: string): string {
  const name = targetName.trim() || '对方';
  return `你戳了戳 ${name}`;
}

/**
 * 给 AI 的旁白，只在「刚被戳完、这次请求就是回应它」时补进历史末尾。
 *
 * 刻意写成一句人话而不是 JSON 之类的结构化标记：
 * 模型对「【xx 戳了戳你】」这种旁白很熟，不会去解释它；
 * 换成 {"event":"poke"} 反而会让它开始「解析数据」。
 *
 * 最后那句「不要解释这条提示本身」是必须的 ——
 * 不写的话，模型有一定概率回一句「（系统提示：对方戳了你一下）」，
 * 那就把聊天演成了调试日志。
 */
export function tapPromptText(userName: string): string {
  const name = userName.trim() || '我';
  return `【${name} 戳了戳你】结合你的人设，用一两句话自然地回应这次戳一戳，不要解释这条提示本身。`;
}

/**
 * 这条消息是不是戳一戳留下的痕迹。
 *
 * 认 extra.tap 而不是认正文：正文是给人看的文案，改一次措辞
 * 就会把所有历史消息判成「不是戳」；extra 是数据，不会因为文案改动而变。
 */
export function isTapMessage(message: Message): boolean {
  return message.role === 'system' && message.extra?.tap !== undefined;
}
