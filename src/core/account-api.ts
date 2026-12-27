/**
 * 账号 API 客户端：注册 / 登录 / 注销 / 当前用户。
 *
 * token 存在本地 IndexedDB 的 settings 表里（key: account.token），
 * 请求时放进 Authorization 头 —— 和 API Key 同一套规矩：不进 URL、不进日志。
 */

import { createStore } from './store';
import { getSetting, setSetting } from './db';

export interface AccountState {
  /** 未加载=启动时还没查过 token 是否有效 */
  status: 'loading' | 'guest' | 'authed';
  username: string | null;
}

export const accountStore = createStore<AccountState>({ status: 'loading', username: null });

const TOKEN_KEY = 'account.token';
const USERNAME_KEY = 'account.username';

async function call<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'omit',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(body.error || '网络出了点问题，请稍后再试');
  return body;
}

async function authed<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getSetting<string>(TOKEN_KEY);
  if (!token) throw new Error('未登录');
  return call<T>(path, {
    ...options,
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function saveSession(token: string, username: string): Promise<void> {
  await setSetting(TOKEN_KEY, token);
  await setSetting(USERNAME_KEY, username);
  accountStore.set({ status: 'authed', username });
}

/** 启动时恢复登录状态。token 失效就退回游客。 */
export async function restoreSession(): Promise<void> {
  const token = await getSetting<string>(TOKEN_KEY);
  if (!token) {
    accountStore.set({ status: 'guest', username: null });
    return;
  }
  try {
    const me = await authed<{ username: string }>('/me');
    accountStore.set({ status: 'authed', username: me.username });
  } catch {
    await setSetting(TOKEN_KEY, null);
    accountStore.set({ status: 'guest', username: null });
  }
}

export async function register(username: string, password: string): Promise<void> {
  const res = await call<{ token: string; username: string }>('/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  await saveSession(res.token, res.username);
}

export async function login(username: string, password: string): Promise<void> {
  const res = await call<{ token: string; username: string }>('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  await saveSession(res.token, res.username);
}

export async function logout(): Promise<void> {
  await authed('/logout', { method: 'POST' }).catch(() => {});
  await setSetting(TOKEN_KEY, null);
  await setSetting(USERNAME_KEY, null);
  accountStore.set({ status: 'guest', username: null });
}
