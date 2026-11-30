import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTE_MAX,
  payContentText,
  payInfoOf,
  payKindLabel,
  payPromptHint,
  payStatusLabel,
  parsePayContent,
  withPayStatus,
  type PayInfo,
} from '../src/apps/chat/room/pay.ts';

/* 转账 / 红包的数据层。这里只测纯函数 —— pay.ts 不碰 DOM，所以能直接跑。
   重点保三件事：坏字段不能画出半张空卡、正文和卡片必须对得上、改状态不能弄丢别的扩展字段。 */

function info(overrides: Partial<PayInfo> = {}): PayInfo {
  return { kind: 'transfer', amount: 100, note: '', status: 'pending', ...overrides };
}

test('payKindLabel：两种钱各有一个词', () => {
  assert.equal(payKindLabel('transfer'), '转账');
  assert.equal(payKindLabel('redpacket'), '红包');
});

test('payStatusLabel：转账说收款、红包说领取，退回一致', () => {
  assert.equal(payStatusLabel('transfer', 'pending'), '待对方收款');
  assert.equal(payStatusLabel('transfer', 'received'), '已收款');
  assert.equal(payStatusLabel('transfer', 'returned'), '已退回');
  assert.equal(payStatusLabel('redpacket', 'pending'), '待对方领取');
  assert.equal(payStatusLabel('redpacket', 'received'), '已领取');
  assert.equal(payStatusLabel('redpacket', 'returned'), '已退回');
});

test('payInfoOf：正常的钱消息读得出来', () => {
  const result = payInfoOf({ extra: { pay: { kind: 'redpacket', amount: 8.88, note: '新年好', status: 'pending' } } });
  assert.deepEqual(result, { kind: 'redpacket', amount: 8.88, note: '新年好', status: 'pending' });
});

test('payInfoOf：没有 extra、没有 pay 一律返回 null（不能画半张空卡）', () => {
  assert.equal(payInfoOf({}), null);
  assert.equal(payInfoOf({ extra: {} }), null);
  assert.equal(payInfoOf({ extra: { pay: null } }), null);
  assert.equal(payInfoOf({ extra: { pay: 'transfer' } }), null);
});

test('payInfoOf：kind 不认识就整条丢弃', () => {
  assert.equal(payInfoOf({ extra: { pay: { kind: 'cash', amount: 1 } } }), null);
  assert.equal(payInfoOf({ extra: { pay: { amount: 1 } } }), null);
});

test('payInfoOf：金额必须是有穷正数', () => {
  for (const amount of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 'abc', undefined]) {
    assert.equal(payInfoOf({ extra: { pay: { kind: 'transfer', amount } } }), null);
  }
});

test('payInfoOf：备注缺省为空串，超长截到 NOTE_MAX', () => {
  assert.equal(payInfoOf({ extra: { pay: { kind: 'transfer', amount: 1 } } })?.note, '');
  assert.equal(payInfoOf({ extra: { pay: { kind: 'transfer', amount: 1, note: 42 } } })?.note, '');
  const long = '一'.repeat(NOTE_MAX + 10);
  assert.equal(payInfoOf({ extra: { pay: { kind: 'transfer', amount: 1, note: long } } })?.note.length, NOTE_MAX);
});

test('payInfoOf：状态非法时回落到 pending', () => {
  for (const status of ['done', '', 0, null, undefined]) {
    assert.equal(payInfoOf({ extra: { pay: { kind: 'transfer', amount: 1, status } } })?.status, 'pending');
  }
});

test('payContentText：无备注只报钱，有备注加在尾巴上', () => {
  assert.equal(payContentText(info()), '[转账 ¥100.00]');
  assert.equal(payContentText(info({ note: '买奶茶' })), '[转账 ¥100.00] 备注：买奶茶');
  assert.equal(payContentText(info({ kind: 'redpacket', amount: 8.8 })), '[红包 ¥8.80]');
});

test('parsePayContent 与 payContentText 互为镜像', () => {
  for (const sample of [
    info(),
    info({ note: '买奶茶' }),
    info({ kind: 'redpacket', amount: 8.8 }),
    info({ kind: 'redpacket', amount: 0.01, note: '恭喜发财' }),
  ]) {
    const parsed = parsePayContent(payContentText(sample));
    assert.equal(parsed?.kind, sample.kind);
    assert.equal(parsed?.amount, sample.amount);
    assert.equal(parsed?.note, sample.note);
  }
});

test('parsePayContent：不是钱正文就返回 null', () => {
  for (const text of ['你好', '[转账]', '[转账 0]', '[现金 ¥10]', '[转账 ¥10] 额外说明']) {
    assert.equal(parsePayContent(text), null);
  }
});

test('parsePayContent：迁移进来的老记录一律当已收下', () => {
  assert.equal(parsePayContent('[转账 ¥100.00]')?.status, 'received');
});

test('payPromptHint：转账和红包说法不同，备注带引号', () => {
  assert.equal(payPromptHint(info(), '小柚'), '小柚给你转账了 ¥100.00。');
  assert.equal(
    payPromptHint(info({ kind: 'redpacket', amount: 8.8, note: '新年好' }), '小柚'),
    '小柚给你发了一个红包，¥8.80，备注「新年好」。',
  );
});

test('withPayStatus：换状态，别的扩展字段原样保留', () => {
  const source = { extra: { favorited: true, quote: { id: 'x' }, pay: { kind: 'transfer', amount: 5, note: '', status: 'pending' } } };
  const before = structuredClone(source);
  const next = withPayStatus(source, 'received');
  assert.equal((next?.pay as { status: string }).status, 'received');
  assert.equal(next?.favorited, true);
  assert.deepEqual(next?.quote, { id: 'x' });
  // 源数据不能被改掉，否则内存里那条消息和库里就对不上了
  assert.deepEqual(source, before);
});

test('withPayStatus：非钱消息返回 null', () => {
  assert.equal(withPayStatus({}, 'received'), null);
  assert.equal(withPayStatus({ extra: { pay: { kind: 'nope', amount: 1 } } }, 'received'), null);
});
