import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BACKUP_APP,
  BACKUP_FORMAT,
  BACKUP_TABLES,
  backupFileName,
  backupSummary,
  buildBackup,
  missingTables,
  parseBackup,
  tablesInFile,
} from '../src/core/backup.ts';

/* ==========================================================================
   备份文件（导出 / 导入）

   这个文件重点盯三件事：
   1. BACKUP_TABLES 和 db.ts 里的表对得上（少一张就是换设备后丢一类数据）
   2. 坏文件必须在「清库之前」就被拦住，不能清了一半才发现文件是坏的
   3. counts 永远现算，不信任文件里写的数字
   4. 分模块（只导一部分表）时，没带走的表不能被当成「0 条」，也不能被当成缺表
   ========================================================================== */

/** 造一份空的全表数据，再按需填几条 */
function makeTables(
  overrides: Partial<Record<(typeof BACKUP_TABLES)[number], unknown[]>> = {},
): Record<(typeof BACKUP_TABLES)[number], unknown[]> {
  const tables = {} as Record<(typeof BACKUP_TABLES)[number], unknown[]>;
  for (const name of BACKUP_TABLES) tables[name] = [];
  return { ...tables, ...overrides };
}

/** 造一份合法备份的原始对象，方便逐字段改坏 */
function makeRaw(): Record<string, unknown> {
  const file = buildBackup(makeTables({ characters: [{ id: 'a' }] }), 7, 1_700_000_000_000);
  return JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
}

/* -------------------------------------------------------------------------- */
/* 表清单                                                                    */
/* -------------------------------------------------------------------------- */

test('表清单恰好是数据库里的 14 张表', () => {
  assert.deepStrictEqual([...BACKUP_TABLES], [
    'characters',
    'conversations',
    'messages',
    'settings',
    'providers',
    'worlds',
    'branches',
    'worldbooks',
    'sites',
    'assignments',
    'requestLogs',
    'moments',
    'schemes',
    'mcpServers',
  ]);
  assert.strictEqual(new Set(BACKUP_TABLES).size, 14, '表清单里有重复项');
});

test('表清单顺序固定，导出顺序不随调用变化', () => {
  assert.strictEqual(BACKUP_TABLES[0], 'characters');
  assert.strictEqual(BACKUP_TABLES[BACKUP_TABLES.length - 1], 'mcpServers');
});

/* -------------------------------------------------------------------------- */
/* 生成                                                                      */
/* -------------------------------------------------------------------------- */

test('buildBackup 带上 app 和格式版本', () => {
  const file = buildBackup(makeTables(), 7);
  assert.strictEqual(file.app, BACKUP_APP);
  assert.strictEqual(file.format, BACKUP_FORMAT);
  assert.strictEqual(file.dbVersion, 7);
});

test('buildBackup 的 counts 是按实际条数现算的', () => {
  const file = buildBackup(
    makeTables({
      characters: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      conversations: [{ id: 'c1' }],
      messages: [{ id: 'm1' }, { id: 'm2' }],
    }),
    7,
  );
  assert.strictEqual(file.counts.characters, 3);
  assert.strictEqual(file.counts.conversations, 1);
  assert.strictEqual(file.counts.messages, 2);
  assert.strictEqual(file.counts.moments, 0);
  assert.strictEqual(file.counts.schemes, 0);
  assert.strictEqual(file.counts.mcpServers, 0);
  assert.strictEqual(Object.keys(file.counts).length, 14);
});

test('buildBackup 的 exportedAt 用传入的时间', () => {
  assert.strictEqual(buildBackup(makeTables(), 7, 12345).exportedAt, 12345);
});

test('导出的整表数据原样保留，不做字段级处理', () => {
  const card = {
    id: 'x',
    name: '测试',
    raw: { spec: 'chara_card_v3', extensions: { deep: { unknown: true } } },
    someoneElsesField: '不能丢',
  };
  const file = buildBackup(makeTables({ characters: [card] }), 7);
  assert.deepStrictEqual(file.tables.characters[0], card);
});

/* -------------------------------------------------------------------------- */
/* 文件名                                                                    */
/* -------------------------------------------------------------------------- */

test('文件名带年月日时分，补零到两位', () => {
  const at = new Date(2026, 0, 5, 9, 7).getTime();
  assert.strictEqual(backupFileName(at), 'wish-phone-backup-2026-01-05-0907.json');
});

test('文件名用 24 小时制，下午说 15 点', () => {
  const at = new Date(2026, 10, 25, 15, 30).getTime();
  assert.strictEqual(backupFileName(at), 'wish-phone-backup-2026-11-25-1530.json');
});

/* -------------------------------------------------------------------------- */
/* 解析：正常路径                                                            */
/* -------------------------------------------------------------------------- */

test('导出再导入能原样回来', () => {
  const before = buildBackup(
    makeTables({ characters: [{ id: 'a' }], messages: [{ id: 'm1' }, { id: 'm2' }] }),
    7,
    1_700_000_000_000,
  );
  const after = parseBackup(JSON.stringify(before));

  assert.strictEqual(after.app, BACKUP_APP);
  assert.strictEqual(after.format, BACKUP_FORMAT);
  assert.strictEqual(after.dbVersion, 7);
  assert.strictEqual(after.exportedAt, 1_700_000_000_000);
  assert.deepStrictEqual(after.tables, before.tables);
  assert.deepStrictEqual(after.counts, before.counts);
});

test('解析时 counts 现算，不信文件里写的数字', () => {
  const raw = makeRaw();
  raw.counts = { characters: 999 };
  const file = parseBackup(JSON.stringify(raw));
  assert.strictEqual(file.counts.characters, 1);
  assert.strictEqual(file.counts.moments, 0);
});

test('缺 dbVersion / exportedAt 时补 0，不抛错', () => {
  const raw = makeRaw();
  delete raw.dbVersion;
  delete raw.exportedAt;
  const file = parseBackup(JSON.stringify(raw));
  assert.strictEqual(file.dbVersion, 0);
  assert.strictEqual(file.exportedAt, 0);
});

test('多出来的未知表不报错，也不会混进 tables', () => {
  const raw = makeRaw();
  (raw.tables as Record<string, unknown>).somethingNew = [{ id: 'z' }];
  const file = parseBackup(JSON.stringify(raw));
  assert.strictEqual(Object.keys(file.tables).length, 14);
  assert.ok(!('somethingNew' in file.tables));
});

/* -------------------------------------------------------------------------- */
/* 解析：坏文件                                                              */
/* -------------------------------------------------------------------------- */

test('不是 JSON 的文件被拦住', () => {
  assert.throws(() => parseBackup('这不是 json'), /读不出 JSON/);
  assert.throws(() => parseBackup(''), /读不出 JSON/);
});

test('JSON 不是对象被拦住', () => {
  assert.throws(() => parseBackup('[1,2,3]'), /内容不是一个对象/);
  assert.throws(() => parseBackup('"hello"'), /内容不是一个对象/);
  assert.throws(() => parseBackup('null'), /内容不是一个对象/);
  assert.throws(() => parseBackup('123'), /内容不是一个对象/);
});

test('别的 App 的 JSON 被拦住', () => {
  const raw = makeRaw();
  raw.app = 'someone-else';
  assert.throws(() => parseBackup(JSON.stringify(raw)), /不是愿望机的备份文件/);
});

test('格式版本读不出来时被拦住', () => {
  for (const bad of [undefined, null, '1', 1.5, 0, -1]) {
    const raw = makeRaw();
    raw.format = bad;
    assert.throws(
      () => parseBackup(JSON.stringify(raw)),
      /格式版本读不出来/,
      `format=${String(bad)}`,
    );
  }
});

test('更新版本的备份被拦住，并说明是哪个版本', () => {
  const raw = makeRaw();
  const newer = BACKUP_FORMAT + 1;
  raw.format = newer;
  // 断言里不能写死数字：BACKUP_FORMAT 以后还会涨
  assert.throws(() => parseBackup(JSON.stringify(raw)), new RegExp(`更新版本.*格式 ${newer}`));
});

test('tables 不是对象时被拦住', () => {
  const raw = makeRaw();
  raw.tables = [];
  assert.throws(() => parseBackup(JSON.stringify(raw)), /没有数据/);
  raw.tables = undefined;
  assert.throws(() => parseBackup(JSON.stringify(raw)), /没有数据/);
});

test('某张表不是列表时被拦住，并说清是哪张表', () => {
  const raw = makeRaw();
  (raw.tables as Record<string, unknown>).messages = { notAnArray: true };
  assert.throws(() => parseBackup(JSON.stringify(raw)), /「消息」不是列表/);
});

test('缺表时被拦住，并把缺的表名用中文列出来', () => {
  const raw = makeRaw();
  const tables = raw.tables as Record<string, unknown>;
  delete tables.schemes;
  delete tables.worldbooks;
  assert.throws(() => parseBackup(JSON.stringify(raw)), (err: unknown) => {
    const message = (err as Error).message;
    assert.match(message, /缺少这些数据/);
    assert.match(message, /方案/);
    assert.match(message, /世界书/);
    assert.match(message, /已停止导入/);
    return true;
  });
});

test('空备份（每张表都是空列表）是合法的', () => {
  const file = parseBackup(JSON.stringify(buildBackup(makeTables(), 7)));
  assert.strictEqual(Object.keys(file.tables).length, 14);
  assert.strictEqual(backupSummary(file), '这份备份是空的');
});

/* -------------------------------------------------------------------------- */
/* 分模块：只导一部分表                                                       */
/* -------------------------------------------------------------------------- */

test('只带一部分表时，没带走的表连 counts 的键都不出现', () => {
  const file = buildBackup({ characters: [{ id: 'a' }], worlds: [] }, 7);
  assert.deepStrictEqual(Object.keys(file.counts), ['characters', 'worlds']);
  assert.strictEqual(file.counts.characters, 1);
  // 关键：不能是 0。0 和「这张表没带走」是两件事，混了会让导入误清
  assert.ok(!('moments' in file.counts));
  assert.strictEqual(file.counts.moments, undefined);
});

test('只带一部分表的备份，用 require: [] 能原样解析回来', () => {
  const before = buildBackup(
    { characters: [{ id: 'a' }, { id: 'b' }], providers: [{ id: 'p' }] },
    7,
    1_700_000_000_000,
  );
  const after = parseBackup(JSON.stringify(before), { require: [] });
  assert.deepStrictEqual(after.tables, before.tables);
  assert.deepStrictEqual(after.counts, before.counts);
  assert.strictEqual(Object.keys(after.tables).length, 2);
});

test('require: [] 时缺表不报错，也不会把缺的表补成空列表', () => {
  const raw = makeRaw();
  const tables = raw.tables as Record<string, unknown>;
  delete tables.schemes;
  delete tables.worldbooks;
  const file = parseBackup(JSON.stringify(raw), { require: [] });
  assert.ok(!('schemes' in file.tables));
  assert.ok(!('worldbooks' in file.tables));
});

test('不传 require 时仍然要求 14 张全在（整体导入的老行为不变）', () => {
  const raw = makeRaw();
  delete (raw.tables as Record<string, unknown>).schemes;
  assert.throws(() => parseBackup(JSON.stringify(raw)), /缺少这些数据/);
});

test('只要求其中一张时，缺别的表不报错，缺这张才报错', () => {
  const raw = makeRaw();
  const tables = raw.tables as Record<string, unknown>;
  for (const name of [...BACKUP_TABLES]) delete tables[name];
  tables.characters = [{ id: 'a' }];
  // 只要角色 → 通过
  assert.doesNotThrow(() => parseBackup(JSON.stringify(raw), { require: ['characters'] }));
  // 同时要消息 → 报缺消息
  assert.throws(
    () => parseBackup(JSON.stringify(raw), { require: ['characters', 'messages'] }),
    /缺少这些数据.*消息/,
  );
});

test('一张表都没带（tables 是空对象）的文件被拒', () => {
  const raw = makeRaw();
  raw.tables = {};
  assert.throws(() => parseBackup(JSON.stringify(raw), { require: [] }), /没有任何可导入的数据/);
});

test('tablesInFile 按 BACKUP_TABLES 的固定顺序列出文件里有哪些表', () => {
  // 故意用「后→前」的顺序塞进去，出来还得是固定顺序
  const file = buildBackup({ messages: [], characters: [], providers: [] }, 7);
  assert.deepStrictEqual(tablesInFile(file), ['characters', 'messages', 'providers']);
  assert.deepStrictEqual(tablesInFile(buildBackup({}, 7)), []);
});

/* -------------------------------------------------------------------------- */
/* 导入前的缺表预检（restoreBackup 在清库之前调它）                            */
/* -------------------------------------------------------------------------- */

test('missingTables：文件里没带的表按中文名报出来', () => {
  const file = buildBackup({ characters: [{ id: 'a' }] }, 7);
  assert.deepStrictEqual(missingTables(file, ['characters']), []);
  assert.deepStrictEqual(missingTables(file, ['characters', 'messages', 'schemes']), [
    '消息',
    '方案',
  ]);
});

test('missingTables：全表备份对任何子集都不缺', () => {
  const file = buildBackup(makeTables(), 7);
  assert.deepStrictEqual(missingTables(file, BACKUP_TABLES), []);
});

test('missingTables：空清单不报缺（没勾任何表是另一回事）', () => {
  assert.deepStrictEqual(missingTables(buildBackup({}, 7), []), []);
});

test('摘要传了 only 就只数这几张表', () => {
  const file = buildBackup(
    makeTables({
      characters: [{ id: 'a' }, { id: 'b' }],
      messages: [{ id: 'm' }, { id: 'n' }, { id: 'o' }],
      providers: [{ id: 'p' }],
    }),
    7,
  );
  assert.strictEqual(backupSummary(file), '角色 2 · 消息 3 · 服务商 1');
  assert.strictEqual(backupSummary(file, ['characters']), '角色 2');
  assert.strictEqual(backupSummary(file, ['characters', 'providers']), '角色 2 · 服务商 1');
  // 勾了但没有内容的表不出现
  assert.strictEqual(backupSummary(file, ['characters', 'moments']), '角色 2');
  // 勾的表全空 → 跟整体为空一样给一句人话
  assert.strictEqual(backupSummary(file, ['moments', 'schemes']), '这份备份是空的');
});

/* -------------------------------------------------------------------------- */
/* 摘要                                                                      */
/* -------------------------------------------------------------------------- */

test('摘要只列有内容的表，按固定顺序', () => {
  const file = buildBackup(
    makeTables({
      messages: [{ id: 'm' }, { id: 'n' }],
      characters: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      conversations: [{ id: 'c' }],
    }),
    7,
  );
  assert.strictEqual(backupSummary(file), '角色 3 · 会话 1 · 消息 2');
});

test('摘要里一张有内容的表都没有时给一句人话', () => {
  assert.strictEqual(backupSummary(buildBackup(makeTables(), 7)), '这份备份是空的');
});

test('摘要不含条数为 0 的表', () => {
  const file = buildBackup(makeTables({ providers: [{ id: 'p' }] }), 7);
  assert.strictEqual(backupSummary(file), '服务商 1');
});
