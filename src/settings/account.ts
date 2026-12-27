/**
 * 账号页：登录 / 注册 / 注销。
 *
 * 三种状态：
 *   loading —— 启动时还在确认本地 token 是否有效
 *   guest   —— 显示登录 / 注册表单（同一个表单两个提交按钮）
 *   authed  —— 显示用户名和「退出登录」
 */

import { accountStore, login, logout, register } from '../core/account-api';
import { esc, must, setText } from '../core/dom';
import { line } from '../ui/icons';
import './account.css';

export function mountAccount(root: HTMLElement): () => void {
  const render = (): void => {
    const { status, username } = accountStore.get();

    if (status === 'authed' && username) {
      root.innerHTML = `
        <div class="account">
          <header class="topbar">
            <button class="topbar__back jelly" type="button" data-go="/settings" aria-label="返回">${line('back', 22)}</button>
            <h1 class="topbar__title">账号</h1>
          </header>
          <div class="account__profile">
            <span class="account__avatar">${esc(username.slice(0, 1).toUpperCase())}</span>
            <span class="account__name">${esc(username)}</span>
          </div>
          <div class="row-actions row-actions--main">
            <button class="btn" type="button" id="acct-logout">退出登录</button>
          </div>
          <p class="page-foot">云同步还没做，登录暂时只是占个坑</p>
        </div>`;
      must<HTMLButtonElement>(root, '#acct-logout').onclick = () => {
        void logout();
      };
      return;
    }

    // guest / loading：登录 + 注册共用一张表单
    root.innerHTML = `
      <div class="account">
        <header class="topbar">
          <button class="topbar__back jelly" type="button" data-go="/settings" aria-label="返回">${line('back', 22)}</button>
          <h1 class="topbar__title">账号</h1>
        </header>

        <form class="account__form" id="acct-form" novalidate>
          <label class="field">
            <span class="field__label">用户名</span>
            <input class="input" id="acct-username" name="username" type="text"
                   autocomplete="username" placeholder="2-20 位字母、数字、_ 或 -"
                   ${status === 'loading' ? 'disabled' : ''} required>
          </label>
          <label class="field">
            <span class="field__label">密码</span>
            <input class="input" id="acct-password" name="password" type="password"
                   autocomplete="current-password" placeholder="至少 6 位"
                   ${status === 'loading' ? 'disabled' : ''} required>
          </label>
          <p class="field__note" id="acct-note"></p>
          <div class="row-actions row-actions--main">
            <button class="btn btn--primary" type="submit" data-action="login"
                    ${status === 'loading' ? 'disabled' : ''}>登录</button>
            <button class="btn" type="submit" data-action="register"
                    ${status === 'loading' ? 'disabled' : ''}>注册</button>
          </div>
        </form>
        <p class="page-foot">账号数据存在愿望机自己的服务器上，聊天记录仍在您设备本地</p>
      </div>`;

    const form = must<HTMLFormElement>(root, '#acct-form');
    const note = must<HTMLParagraphElement>(root, '#acct-note');
    let action: 'login' | 'register' = 'login';

    form.querySelectorAll<HTMLButtonElement>('button[type="submit"]').forEach((btn) => {
      btn.onclick = () => {
        action = btn.dataset.action === 'register' ? 'register' : 'login';
      };
    });

    form.onsubmit = async (e) => {
      e.preventDefault();
      const username = must<HTMLInputElement>(root, '#acct-username').value.trim();
      const password = must<HTMLInputElement>(root, '#acct-password').value;
      if (!username || !password) {
        note.className = 'field__note is-bad';
        setText(note, '用户名和密码都要填');
        return;
      }
      note.className = 'field__note';
      setText(note, action === 'login' ? '登录中…' : '注册中…');
      form.querySelectorAll('button, input').forEach((el) => {
        (el as HTMLButtonElement | HTMLInputElement).disabled = true;
      });
      try {
        if (action === 'login') await login(username, password);
        else await register(username, password);
      } catch (err) {
        note.className = 'field__note is-bad';
        setText(note, err instanceof Error ? err.message : '网络出了点问题');
        form.querySelectorAll('button, input').forEach((el) => {
          (el as HTMLButtonElement | HTMLInputElement).disabled = false;
        });
      }
    };
  };

  const off = accountStore.subscribe(render);
  render();
  return off;
}
