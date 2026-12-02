/* ==========================================================================
   备份文件（导出 / 导入）

   这个文件只做纯逻辑：把一堆表拼成一个对象、把一段文字解析回一个对象。
   它**不碰数据库**，所以可以脱离浏览器直接跑测试（见 tests/backup.test.ts）。

   真正的读写库在 core/db.ts 的 createBackup / restoreBackup 里。

   为什么要整表原样导出，而不是「按字段重建」：
     Character 上有个 raw 字段，装的是别人卡里的原始 JSON。
     Character Card 规范明文要求 MUST NOT destroy unknown keys ——
     按我们认识的字段重建，会把 extensions 和所有我们不认识的字段抹掉。
     整表原样搬运，未知字段自然就跟着走了。

   分模块：14 张表可以只带走其中几张。
     文件结构不变，tables / counts 里只出现实际带走的那几张表；
     导入时也只清空、只写回这几张，别的表原封不动。
     所以「没带走的表」不能拿空数组占位 —— 那会让导入把别人清掉。

   ⚠️ 文件里含 API Key 明文。这是刻意的：没有 Key 的备份换设备后不能用。
      所以界面上必须明说「别发给别人」。
   ========================================================================== */

/** 备份文件的 app 标记。导入时先认这个，免得把别人的 JSON 塞进来 */
export const BACKUP_APP = 'wish-phone';

/**
 * 备份文件的格式版本。改结构时 +1，并在这里写迁移。
 *
 * 2：tables / counts 允许只出现一部分表（分模块备份）。
 *    文件外形没变，但老版本（format 1）读到这种文件会当成「缺表、文件坏了」，
 *    升个号能让它改口说「来自更新版本，请先升级」——话说得准一点。
 *    format 1 的老文件照样导得进来，下面只拦「比我们新」的。
 */
export const BACKUP_FORMAT = 2;

/**
 * 要备份的表，顺序即导出顺序。
 *
 * ⚠️ 以后 db.ts 里加新表，**必须**同步加到这里 ——
 *    否则导出的备份会漏掉那张表，换设备后就丢了。
 *    tests/backup.test.ts 里有一条测试盯着这件事。
 */
export const BACKUP_TABLES = [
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
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

/**
 * 一份备份里实际带了的表。
 *
 * 整体备份时 14 张全在；分模块备份时只有用户勾的那几张。
 * 用 Partial 而不是「缺的填空数组」：空数组和「这张表没带走」是两件事，
 * 混成一件会让导入把没带走的表也清掉。
 */
export type BackupTables = Partial<Record<BackupTable, unknown[]>>;

/** 表名的人话说法。报错和摘要都用它，不把英文表名甩给用户 */
export const BACKUP_TABLE_LABEL: Record<BackupTable, string> = {
  characters: '角色',
  conversations: '会话',
  messages: '消息',
  settings: '设置',
  providers: '服务商',
  worlds: '世界',
  branches: '时间线',
  worldbooks: '世界书',
  sites: '站点',
  assignments: '模型分配',
  requestLogs: '请求日志',
  moments: '朋友圈',
  schemes: '方案',
  mcpServers: 'MCP 服务',
};

export interface BackupFile {
  app: string;
  format: number;
  /** 导出时数据库的版本号，方便以后排查「老备份导进新库」 */
  dbVersion: number;
  exportedAt: number;
  /** 每张表各多少条。由 tables 现算，不信任文件里写的数字。只有带走的表才有键 */
  counts: Partial<Record<BackupTable, number>>;
  /** 实际带走的表。分模块备份时只是 14 张里的一部分 */
  tables: BackupTables;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countTables(tables: BackupTables): Partial<Record<BackupTable, number>> {
  const counts: Partial<Record<BackupTable, number>> = {};
  // 只给实际带走的表记数：没带走的表连键都不出现，界面才不会把它算成「0 条」
  for (const name of BACKUP_TABLES) {
    const rows = tables[name];
    if (rows !== undefined) counts[name] = rows.length;
  }
  return counts;
}

/** 把从库里读出来的各表数据拼成一个备份对象 */
export function buildBackup(
  tables: BackupTables,
  dbVersion: number,
  now = Date.now(),
): BackupFile {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    dbVersion,
    exportedAt: now,
    counts: countTables(tables),
    tables,
  };
}

/** 导出的文件名：wish-phone-backup-2026-11-25-1530.json */
export function backupFileName(now = Date.now()): string {
  const d = new Date(now);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `wish-phone-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

/** parseBackup 的开关 */
export interface ParseOptions {
  /**
   * 只要求这些表在文件里。
   *
   * 默认是 14 张全要 —— 整体备份少一张就该停（导进去会先清空，缺表就是白白丢一类数据）。
   * 分模块导入时传空数组：文件里有什么就认什么，具体导哪几张由用户另外勾。
   */
  require?: readonly BackupTable[];
}

/**
 * 解析一段备份文本。
 *
 * 全部校验都在写库之前做完 —— 宁可在这里报错，也不要清了一半再发现文件是坏的。
 * 任何一条不满足都抛错，message 是可以直接显示给用户的中文。
 */
export function parseBackup(text: string, options: ParseOptions = {}): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('这个文件不是备份文件（读不出 JSON）。');
  }

  if (!isRecord(raw)) throw new Error('这个文件不是备份文件（内容不是一个对象）。');
  if (raw.app !== BACKUP_APP) throw new Error('这不是愿望机的备份文件。');

  const format = raw.format;
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1) {
    throw new Error('备份文件的格式版本读不出来，文件可能损坏了。');
  }
  if (format > BACKUP_FORMAT) {
    throw new Error(`这份备份来自更新版本的愿望机（格式 ${format}），请先升级后再导入。`);
  }

  if (!isRecord(raw.tables)) throw new Error('备份文件里没有数据。');
  const bag = raw.tables;

  const required = options.require ?? BACKUP_TABLES;
  const tables: BackupTables = {};
  const missing: string[] = [];
  for (const name of BACKUP_TABLES) {
    const rows = bag[name];
    if (rows === undefined) {
      // 分模块的备份本来就可能没有这张表，只有「这次要导」的才算缺
      if (required.includes(name)) missing.push(BACKUP_TABLE_LABEL[name]);
      continue;
    }
    if (!Array.isArray(rows)) {
      throw new Error(`备份文件里的「${BACKUP_TABLE_LABEL[name]}」不是列表，文件可能损坏了。`);
    }
    tables[name] = rows;
  }
  // 缺表就整个停下：导进去会先清空，少一张表就是白白丢一类数据
  if (missing.length > 0) {
    throw new Error(`备份文件缺少这些数据：${missing.join('、')}。为免覆盖后丢东西，已停止导入。`);
  }
  // 允许只带一部分表，但「一张都没有」还是个空文件，导进去等于清库
  if (Object.keys(tables).length === 0) {
    throw new Error('备份文件里没有任何可导入的数据。');
  }

  return {
    app: BACKUP_APP,
    format,
    dbVersion: typeof raw.dbVersion === 'number' ? raw.dbVersion : 0,
    exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0,
    counts: countTables(tables),
    tables,
  };
}

/**
 * 这次要导入的表里，文件里没有的那几张（返回中文名，按传入顺序）。
 *
 * restoreBackup 是「先清空、再写入」的，所以「缺表」必须在清空之前就发现。
 * 抽成纯函数是为了让这条约束能在 tests/backup.test.ts 里直接盯住 ——
 * 它不碰 IndexedDB，也就没什么好绕的。
 */
export function missingTables(
  file: BackupFile,
  names: readonly BackupTable[],
): string[] {
  const missing: string[] = [];
  for (const name of names) {
    if (file.tables[name] === undefined) missing.push(BACKUP_TABLE_LABEL[name]);
  }
  return missing;
}

/** 文件里实际带了哪些表，按 BACKUP_TABLES 的固定顺序 */
export function tablesInFile(file: BackupFile): BackupTable[] {
  const names: BackupTable[] = [];
  for (const name of BACKUP_TABLES) {
    if (file.tables[name] !== undefined) names.push(name);
  }
  return names;
}

/**
 * 一行摘要，给导入前的确认框用：「角色 3 · 会话 5 · 消息 120」
 *
 * 传了 only 就只数这几张表 —— 分模块导入时确认框要说的正是「这次会覆盖哪几块」。
 */
export function backupSummary(file: BackupFile, only?: readonly BackupTable[]): string {
  const parts: string[] = [];
  for (const name of only ?? BACKUP_TABLES) {
    const count = file.counts[name] ?? 0;
    if (count > 0) parts.push(`${BACKUP_TABLE_LABEL[name]} ${count}`);
  }
  return parts.length === 0 ? '这份备份是空的' : parts.join(' · ');
}
