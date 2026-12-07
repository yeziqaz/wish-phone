import { dialogueMode, modeKey } from './dialogue-mode';
import { getCharacter, getSetting, setSetting } from '../../../core/db';
import { esc } from '../../../core/dom';
import { line } from '../../../ui/icons';
import { actionNoteVisible, autoReplyOnBlurEnabled, sendModeValue, setActionNoteVisible, setAutoReplyOnBlurEnabled, setSendMode } from '../../../core/prefs';
import { openBeautyPanel } from '../beauty/editor/panel';
import './room.css';
/* ==========================================================================
   聊天室菜单页（/chat/:id/menu）
   用户 2026-11-17 要求把「···」背后的两件事分开：
     1. 角色档案 —— 人设、照片、开场白（角色 APP 的那一页）
     2. 聊天室美化 —— 气泡、背景、字体（只影响这一间）
   用户 2026-12 又提了一次：这个菜单不该是个弹一下就消失的小面板，
   应该是**一整个页面**，能停下来看清楚每项是干什么的。
   所以这里从 room-menu.ts 的底部弹层改成独立路由页面：
     · 底部弹层的问题：手机上一弹就盖住聊天，读两行字要先把面板按住；
       而且弹层里塞不下第三项（聊天设置），入口只能散在抽屉里。
     · 独立页面的好处：返回键语义清楚（回这间聊天室）、能加说明文字、
       以后再加项不用重新排弹层高度。
   ⚠️ 美化面板的作用域是 room，需要角色 id；它自己会 loadBeauty(characterId)，
      所以离开本页回到聊天室时，room.ts 挂载时会再读一次，样式不会丢。
   ========================================================================== */
export async function mountRoomMenuPage(root: HTMLElement, characterId: string): Promise<void> {
  const character = await getCharacter(characterId);
  if (!character) {
    root.innerHTML = `
      <div class="page">
        <header class="topbar">
          <button class="topbar__back jelly" type="button" data-go="/chat" aria-label="返回">${line('back', 22)}</button>
          <h1 class="topbar__title">找不到</h1>
        </header>
        <p class="field__note">这个人已经不在了，可能刚被删掉。</p>
      </div>`;
    return;
  }
  const name = character.name || '未命名';
  const chatPath = `/chat/${encodeURIComponent(character.id)}`;
  const dossierPath = `/character/${encodeURIComponent(character.id)}?back=${encodeURIComponent(`${chatPath}/menu`)}`;
  root.innerHTML = `
    <div class="page room-menu-page">
      <header class="topbar">
        <button class="topbar__back jelly" type="button" data-go="${esc(chatPath)}" aria-label="返回聊天">${line('back', 22)}</button>
        <h1 class="topbar__title">${esc(name)}</h1>
      </header>
      <section class="room-menu-page__group">
        <button class="room-menu-page__row" type="button" data-go="${esc(dossierPath)}">
          <span class="room-menu__icon">${line('character', 20)}</span>
          <span class="room-menu__text">
            <span class="room-menu__title">角色档案</span>
            <span class="room-menu__sub">人设、照片、开场白</span>
          </span>
          <span class="room-menu-page__chevron">${line('chevron', 16)}</span>
        </button>
        <button class="room-menu-page__row" type="button" id="room-menu-beauty">
          <span class="room-menu__icon">${line('sparkle', 20)}</span>
          <span class="room-menu__text">
            <span class="room-menu__title">聊天室美化</span>
            <span class="room-menu__sub">气泡、背景、字体</span>
          </span>
          <span class="room-menu-page__chevron">${line('chevron', 16)}</span>
        </button>
        <div class="room-menu-page__settings">
          <label class="cs-row"><span class="cs-row__title">对话模式</span><select id="dialogue-mode" aria-label="对话模式"><option value="online">线上</option><option value="scene">线下</option><option value="long">长文</option></select></label>
          <label class="cs-row"><span class="cs-row__text"><span class="cs-row__title">动作与心理描写</span><span class="cs-row__sub">像翻译一样显示在气泡下方</span></span><span class="switch"><input type="checkbox" id="menu-action-note" ${actionNoteVisible() ? 'checked' : ''}><span class="switch__track"></span></span></label>
          <label class="cs-row"><span class="cs-row__text"><span class="cs-row__title">手动发送模式</span><span class="cs-row__sub">点击发送按钮请求 AI 回复</span></span><span class="switch"><input type="checkbox" id="menu-manual-send" ${sendModeValue() === 'manual' ? 'checked' : ''}><span class="switch__track"></span></span></label>
          <label class="cs-row"><span class="cs-row__text"><span class="cs-row__title">键盘收起时自动回复</span><span class="cs-row__sub">手动模式下输入框失焦后请求 AI</span></span><span class="switch"><input type="checkbox" id="menu-auto-blur" ${autoReplyOnBlurEnabled() ? 'checked' : ''}><span class="switch__track"></span></span></label>
        </div>
      </section>
      <p class="room-menu-page__note">
        美化和聊天设置只影响这一间聊天室；角色档案改的是角色本身，所有会话都会跟着变。
      </p>
    </div>`;

  const picker = root.querySelector<HTMLSelectElement>('#dialogue-mode')!;
  picker.value = dialogueMode(await getSetting(modeKey(characterId)));
  picker.onchange = () => { void setSetting(modeKey(characterId), dialogueMode(picker.value)); };
  const actionNote = root.querySelector<HTMLInputElement>('#menu-action-note');
  const manualSend = root.querySelector<HTMLInputElement>('#menu-manual-send');
  const autoBlur = root.querySelector<HTMLInputElement>('#menu-auto-blur');
  actionNote?.addEventListener('change', () => { setActionNoteVisible(actionNote.checked); window.dispatchEvent(new Event('wish-chat-action-note-changed')); });
  manualSend?.addEventListener('change', () => { setSendMode(manualSend.checked ? 'manual' : 'auto'); window.dispatchEvent(new Event('wish-chat-send-mode-changed')); });
  autoBlur?.addEventListener('change', () => { setAutoReplyOnBlurEnabled(autoBlur.checked); window.dispatchEvent(new Event('wish-chat-send-mode-changed')); });
  /** 打开美化。作用域是 room，只改这一个角色那套配置 */
  const openBeauty = (): void => {
    void openBeautyPanel({
      scope: 'room',
      characterId: character.id,
      characterName: name,
      /* 本页没有气泡可重画，改完只需要让返回后的聊天室重新挂变量，
         而 room.ts 挂载时本来就会读一次，所以这里什么都不用做。 */
      onChange: () => {},
    });
  };
  root.querySelector<HTMLElement>('#room-menu-beauty')?.addEventListener('click', () => {
    openBeauty();
  });
}
