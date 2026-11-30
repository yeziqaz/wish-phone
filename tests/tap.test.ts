import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isTapMessage, tapNoticeText, tapPromptText } from '../src/apps/chat/room/tap.ts';
import type { Message } from '../src/core/types.ts';

function makeMsg(overrides: Partial<Message> = {}): Message {
  return {
    id: 'm1',
    conversationId: 'c1',
    role: 'system',
    content: '你戳了戳 小舞',
    createdAt: '2026-11-30T12:00:00.000Z',
    ...overrides,
  };
}

test('tapNoticeText：正常角色名与空名兜底', () => {
  assert.equal(tapNoticeText('小舞'), '你戳了戳 小舞');
  assert.equal(tapNoticeText('  小舞  '), '你戳了戳 小舞');
  assert.equal(tapNoticeText(''), '你戳了戳 对方');
  assert.equal(tapNoticeText('   '), '你戳了戳 对方');
});

test('tapPromptText：包含用户名、人设提示与禁止解释提示', () => {
  const prompt = tapPromptText('阿哲');
  assert.match(prompt, /【阿哲 戳了戳你】/);
  assert.match(prompt, /不要解释这条提示本身/);

  const fallback = tapPromptText('   ');
  assert.match(fallback, /【我 戳了戳你】/);
});

test('isTapMessage：只认 role === system 且带 extra.tap', () => {
  assert.equal(isTapMessage(makeMsg({ role: 'system', extra: { tap: true } })), true);
  assert.equal(isTapMessage(makeMsg({ role: 'system', extra: { tap: false } })), true);
  assert.equal(isTapMessage(makeMsg({ role: 'system' })), false);
  assert.equal(isTapMessage(makeMsg({ role: 'system', extra: {} })), false);
  assert.equal(isTapMessage(makeMsg({ role: 'user', extra: { tap: true } })), false);
  assert.equal(isTapMessage(makeMsg({ role: 'assistant', extra: { tap: true } })), false);
});
