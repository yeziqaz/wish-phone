import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatMoney, MAX_AMOUNT, parseAmount } from '../src/apps/chat/money.ts';

/* 钱包 / 转账 / 红包共用的金额格式化与解析。这两件事出错就是「钱算错了」，必须有测试兜底。 */

test('formatMoney：一律两位小数，前面带 ¥', () => {
  assert.equal(formatMoney(1000), '¥1000.00');
  assert.equal(formatMoney(0), '¥0.00');
  assert.equal(formatMoney(12.5), '¥12.50');
  assert.equal(formatMoney(0.01), '¥0.01');
  assert.equal(formatMoney(99999.99), '¥99999.99');
});

test('formatMoney：非法值当 0，绝不吐 NaN', () => {
  assert.equal(formatMoney(Number.NaN), '¥0.00');
  assert.equal(formatMoney(Number.POSITIVE_INFINITY), '¥0.00');
});

test('parseAmount：常见写法都认得', () => {
  assert.equal(parseAmount('100'), 100);
  assert.equal(parseAmount('12.5'), 12.5);
  assert.equal(parseAmount('12.50'), 12.5);
  assert.equal(parseAmount('0.01'), 0.01);
  assert.equal(parseAmount('¥100'), 100);
  assert.equal(parseAmount('￥100'), 100);
  assert.equal(parseAmount('100 元'), 100);
  assert.equal(parseAmount(' 88 '), 88);
  assert.equal(parseAmount('1,000'), 1000);
});

test('parseAmount：全角数字也认（手机中文输入法常吐全角）', () => {
  assert.equal(parseAmount('１００'), 100);
  assert.equal(parseAmount('１２．５'), 12.5);
});

test('parseAmount：该拒绝的一律 null', () => {
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('   '), null);
  assert.equal(parseAmount('0'), null);
  assert.equal(parseAmount('0.00'), null);
  assert.equal(parseAmount('-5'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('1.234'), null, '三位小数不许进来');
  assert.equal(parseAmount('1.2.3'), null);
  assert.equal(parseAmount('.'), null);
});

test('parseAmount：上限卡住', () => {
  assert.equal(parseAmount(String(MAX_AMOUNT)), MAX_AMOUNT);
  assert.equal(parseAmount(String(MAX_AMOUNT + 1)), null);
});

test('parseAmount 与 formatMoney 对得上：解析出来的都能格式化回去', () => {
  for (const text of ['1', '9.9', '1000', '0.07']) {
    const amount = parseAmount(text);
    assert.notEqual(amount, null);
    assert.match(formatMoney(amount as number), /^¥\d+\.\d{2}$/);
  }
});