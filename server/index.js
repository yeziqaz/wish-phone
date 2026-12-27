/**
 * 愿望机账号后端 —— 零依赖，只用 Node 内置模块。
 *
 * 运行：node server/index.js   （默认监听 127.0.0.1:8787）
 *
 * 接口：
 *   POST /api/register  { username, password }  注册
 *   POST /api/login     { username, password }  登录，返回 token
 *   POST /api/logout    带 Authorization: Bearer <token>，注销
 *   GET  /api/me        带 token，返回当前用户
 *
 * 存储：SQLite（Node 24 内置 node:sqlite），文件在 server/data/。
 * 密码：scrypt 加盐哈希，绝不存明文。
 */

import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天

const dataDir = join(dirname(fileURLToPath(import.meta.url)), 'data');
mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(join(dataDir, 'wish-phone.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
`);

/* ---------- 小工具 ---------- */

function hashPassword(password, salt) {
  return scryptSync(password, salt, 32).toString('hex');
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024) reject(new Error('请求体过大'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON 格式不对'));
      }
    });
    req.on('error', reject);
  });
}

/** 从 Authorization 头里拿用户，拿不到返回 null */
function currentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`,
    )
    .get(token, Date.now());
  return row || null;
}

function makeSession(userId) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    now,
    now + TOKEN_TTL_MS,
  );
  return token;
}

const USERNAME_RE = /^[a-zA-Z0-9_-]{2,20}$/;

function validateCredentials({ username, password }) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return '用户名只能是 2-20 位字母、数字、下划线或短横线';
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 72) {
    return '密码需要 6-72 位';
  }
  return null;
}

/* ---------- 路由 ---------- */

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const { pathname } = url;

  try {
    if (req.method === 'POST' && (pathname === '/api/register' || pathname === '/api/login')) {
      const body = await readBody(req);
      const username = String(body.username || '').trim();
      const password = body.password;
      const invalid = validateCredentials({ username, password });
      if (invalid) return json(res, 400, { error: invalid });

      if (pathname === '/api/register') {
        const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
        if (exists) return json(res, 409, { error: '这个用户名已经被注册了' });

        const salt = randomBytes(16).toString('hex');
        const hash = hashPassword(password, salt);
        const info = db
          .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
          .run(username, `${salt}:${hash}`, Date.now());
        const token = makeSession(Number(info.lastInsertRowid));
        return json(res, 201, { token, username });
      }

      // /api/login
      const user = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username);
      if (!user) return json(res, 401, { error: '用户名或密码不对' });

      const [salt, expected] = user.password_hash.split(':');
      const actual = hashPassword(password, salt);
      const ok = timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
      if (!ok) return json(res, 401, { error: '用户名或密码不对' });

      const token = makeSession(user.id);
      return json(res, 200, { token, username });
    }

    if (req.method === 'GET' && pathname === '/api/me') {
      const user = currentUser(req);
      if (!user) return json(res, 401, { error: '未登录' });
      return json(res, 200, { username: user.username });
    }

    if (req.method === 'POST' && pathname === '/api/logout') {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return json(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return json(res, 200, { ok: true });
    }

    json(res, 404, { error: '接口不存在' });
  } catch (err) {
    json(res, 500, { error: '服务器开小差了，请稍后再试' });
    console.error('[server]', err);
  }
});

// 顺手清理过期会话
db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());

server.listen(PORT, HOST, () => {
  console.log(`愿望机账号后端已启动: http://${HOST}:${PORT}`);
});
