import assert from 'node:assert/strict';
import test from 'node:test';

import { inferProtocol, inferSiteType, normalizeBaseUrl } from '../src/core/api-catalog.ts';
import { PRESET_GROUPS, presetById, presetToDraft } from '../src/core/api-presets.ts';

const ALL = PRESET_GROUPS.flatMap((group) => group.items);

test('预设一共三组，十一条', () => {
  assert.equal(PRESET_GROUPS.length, 3);
  assert.equal(ALL.length, 11);
});

test('每组都有名字和至少一条预设', () => {
  for (const group of PRESET_GROUPS) {
    assert.ok(group.label.length > 0);
    assert.ok(group.items.length > 0);
  }
});

test('预设 id 全局唯一', () => {
  const ids = ALL.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('每条预设的名字、id、地址都不为空', () => {
  for (const preset of ALL) {
    assert.ok(preset.id.length > 0, preset.name);
    assert.ok(preset.name.length > 0, preset.id);
    assert.ok(preset.url.startsWith('https://'), preset.id);
  }
});

test('地址里不带尾斜杠（否则 normalizeBaseUrl 会补出双斜杠）', () => {
  for (const preset of ALL) {
    assert.ok(!preset.url.endsWith('/'), preset.id);
  }
});

test('每条地址都能被 normalizeBaseUrl 原样放行', () => {
  for (const preset of ALL) {
    const normalized = normalizeBaseUrl(preset.url, preset.protocol);
    assert.equal(normalized.url, preset.url, preset.id);
  }
});

test('声明的协议与 inferProtocol 的判断一致', () => {
  for (const preset of ALL) {
    assert.equal(inferProtocol(preset.url), preset.protocol, preset.id);
  }
});

test('声明的站点类型与 inferSiteType 的判断一致', () => {
  for (const preset of ALL) {
    assert.equal(inferSiteType(preset.url), preset.siteType, preset.id);
  }
});

test('豆包地址被认成官方直连（这条曾经会被误判成中转站）', () => {
  const doubao = presetById('doubao');
  assert.ok(doubao);
  assert.equal(inferSiteType('https://ark.cn-beijing.volces.com/api/v3'), 'official');
  assert.equal(doubao.siteType, 'official');
});

test('聚合平台两条被认成聚合站', () => {
  for (const id of ['openrouter', 'siliconflow']) {
    const preset = presetById(id);
    assert.ok(preset, id);
    assert.equal(preset.siteType, 'aggregator', id);
  }
});

test('原生协议三条都不是 openai 协议', () => {
  for (const id of ['novelai', 'elevenlabs', 'fishaudio']) {
    const preset = presetById(id);
    assert.ok(preset, id);
    assert.notEqual(preset.protocol, 'openai', id);
    assert.ok(preset.note.length > 0, id);
  }
});

test('presetById 找不到就返回 undefined', () => {
  assert.equal(presetById('nope'), undefined);
  assert.equal(presetById(''), undefined);
});

test('presetToDraft 绝不预填 Key', () => {
  for (const preset of ALL) {
    const draft = presetToDraft(preset);
    assert.deepEqual(draft.keys, [], preset.id);
    assert.equal(draft.uncertain.keys, true, preset.id);
  }
});

test('presetToDraft 的名字、地址、类型、协议与预设一致', () => {
  for (const preset of ALL) {
    const draft = presetToDraft(preset);
    assert.equal(draft.name, preset.name, preset.id);
    assert.equal(draft.url, preset.url, preset.id);
    assert.equal(draft.siteType, preset.siteType, preset.id);
    assert.equal(draft.protocol, preset.protocol, preset.id);
    assert.equal(draft.uncertain.name, false, preset.id);
    assert.equal(draft.uncertain.url, false, preset.id);
  }
});

test('presetToDraft 把预设自己的提醒带进 notes', () => {
  const qwen = presetById('qwen');
  assert.ok(qwen);
  const draft = presetToDraft(qwen);
  assert.ok(draft.notes.some((line) => line.includes('compatible-mode')));
});

test('没有备注的预设不会往 notes 里塞空行', () => {
  const openai = presetById('openai');
  assert.ok(openai);
  const draft = presetToDraft(openai);
  assert.deepEqual(draft.notes, []);
});
