import { getSetting as readPref, setSetting as writePref } from '../core/db';
import { listWorldbooks, stats } from '../core/db';
import type { StorageStats } from '../core/db';
import { accountStore } from '../core/account-api';
import { formatBytes, must, setText } from '../core/dom';
import { setStatusBarVisible, statusBarVisible } from '../core/prefs';
import { line } from '../ui/icons';
import './settings.css';

/* ==========================================================================
   设置 —— 这是「目录」，不是表单堆。

   见 AGENTS.md §3.7：以后每加一个功能，先问它属于哪一类：
     重（要多步操作）→ 进子页面
     轻（就一个开关）→ 就地一行

   所以这个文件永远只应该长成一张清单的样子。

   账号放在最顶部的卡片位：
   基础功能（聊天、角色卡）免登录直接用；论坛、跨设备同步这类附加功能
   才需要账号 —— 卡片跟着登录状态实时变。
   ========================================================================== */

/** 顶部状态栏的开关存在 core/prefs.ts 里，桌面和这里共用同一个来源 */

function dataSummary(storage: StorageStats): string {
  const total = storage.characters + storage.conversations + storage.messages;
  if (total === 0) return '还没有数据';
  return `${total} 条记录 · 占用 ${formatBytes(storage.usageBytes)}`;
}

export async function mountSettings(root: HTMLElement): Promise<() => void> {
  const [storage, books] = await Promise.all([
    stats(),
    listWorldbooks(),
  ]);
  const ballOn = await readPref('ball.enabled') !== false;
  const barOn = statusBarVisible();

  const entryCount = books.reduce((total, book) => total + book.entries.length, 0);
  const loreSummary =
    books.length === 0 ? '还没有世界书' : `${books.length} 本 · ${entryCount} 个条目`;

  root.innerHTML = `
    <div class="settings">
      <header class="topbar">
        <button class="topbar__back jelly" type="button" data-go="/desktop" aria-label="返回">${line('back', 22)}</button>
        <h1 class="topbar__title">设置</h1>
      </header>

      <button class="settings__account" type="button" data-go="/settings/account">
        <span class="settings__account-avatar" id="settings-account-avatar"></span>
        <span class="settings__account-text">
          <span class="settings__account-name" id="settings-account-name"></span>
          <span class="settings__account-sub" id="settings-account-sub"></span>
        </span>
        <span class="settings__account-tail">${line('chevron', 18)}</span>
      </button>

      <div class="nav-group">
        <button class="nav-item" type="button" data-go="/settings/data">
          <span class="nav-item__icon">${line('data')}</span>
          <span class="nav-item__text">
            <span class="nav-item__title">数据储存</span>
            <span class="nav-item__sub">${dataSummary(storage)}</span>
          </span>
          <span class="nav-item__tail">${line('chevron', 18)}</span>
        </button>

        <button class="nav-item" type="button" data-go="/settings/lore">
          <span class="nav-item__icon">${line('book')}</span>
          <span class="nav-item__text">
            <span class="nav-item__title">世界书</span>
            <span class="nav-item__sub">${loreSummary}</span>
          </span>
          <span class="nav-item__tail">${line('chevron', 18)}</span>
        </button>
      </div>

      <div class="nav-group">
        <label class="nav-item"><span class="nav-item__text"><span class="nav-item__title">悬浮球</span></span><span class="switch"><input type="checkbox" id="set-ball" ${ballOn ? 'checked' : ''}><span class="switch__track"></span></span></label>
        <label class="nav-item">
          <span class="nav-item__icon">${line('statusbar')}</span>
          <span class="nav-item__text">
            <span class="nav-item__title">顶部状态栏</span>
            <span class="nav-item__sub">桌面顶部显示时间、信号与电量</span>
          </span>
          <span class="nav-item__tail">
            <span class="switch">
              <input type="checkbox" id="set-statusbar" ${barOn ? 'checked' : ''}>
              <span class="switch__track"></span>
            </span>
          </span>
        </label>
      </div>

      <p class="settings__foot">愿望机 · 聊天记录只存在这台设备上，账号在云端</p>
    </div>`;

  must<HTMLInputElement>(root, '#set-ball').onchange = e => {
    const on = (e.target as HTMLInputElement).checked;
    window.dispatchEvent(new CustomEvent('ball-enabled', { detail: on }));
    void writePref('ball.enabled', on);
  };
  must<HTMLInputElement>(root, '#set-statusbar').addEventListener('change', (e) => {
    // 存下来并广播 —— 如果桌面正开着，它会立刻跟着变
    setStatusBarVisible((e.target as HTMLInputElement).checked);
  });

  // 账号卡片跟着登录状态实时变
  const syncAccount = (): void => {
    const { status, username } = accountStore.get();
    const authed = status === 'authed' && username;
    setText(root.querySelector('#settings-account-avatar'), authed ? username.slice(0, 1).toUpperCase() : '');
    root.querySelector('#settings-account-avatar')?.classList.toggle('is-guest', !authed);
    setText(root.querySelector('#settings-account-name'), authed ? username : '未登录');
    setText(
      root.querySelector('#settings-account-sub'),
      authed ? '账号已就绪，同步等功能陆续开放' : '基础功能免登录，登录后可跨设备使用',
    );
  };
  const offAccount = accountStore.subscribe(syncAccount);
  syncAccount();

  // 返回清理函数：路由切走时撤掉订阅，免得反复进入页面时越叠越多
  return offAccount;
}
