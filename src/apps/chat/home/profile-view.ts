import { getCharacter, getWorld, listBranches } from '../../../core/db';
import { esc } from '../../../core/dom';
import { navigate } from '../../../core/router';
import type { Character, CharacterPhoto } from '../../../core/types';
import { avatarHTML } from '../../../ui/avatar';
import { line } from '../../../ui/icons';
import './chat-home.css';

/* ==========================================================================
   「资料」只读卡页（/chat/:id/profile）
   入口：聊天室顶栏点头像。

   为什么单独做一页，而不是复用角色档案页（/character/:id）：
   档案页是**编辑器** —— 输入框、折叠区、保存按钮、照片增删，
   一屏全是「能改的东西」。聊天时点开对方头像，想看的是「TA 是谁」，
   不是「怎么改 TA」。混在一起就得先在一堆输入框里找信息，
   而且误触一下就把人设改坏了。所以这里只读，一个字都不让改。

   ⚠️ 字段口径必须和 character-edit.ts 一致（description / personality /
   scenario 三段、昵称、关系、分组、标签），否则同一个角色在两个页面
   显示的「人设」不一样，用户会以为数据丢了。
   ========================================================================== */

/** 一段带小标题的正文。空内容整段不渲染 —— 不留空壳标题 */
function blockHTML(label: string, text: string): string {
  const body = text.trim();
  if (!body) return '';
  return `
    <section class="profile-block">
      <h2 class="profile-block__label">${esc(label)}</h2>
      <p class="profile-block__text">${esc(body)}</p>
    </section>`;
}

/** 一行「标签：值」。值空着就不画，免得出现一排「未填写」 */
function rowHTML(label: string, value: string): string {
  const text = value.trim();
  if (!text) return '';
  return `
    <div class="profile-row">
      <span class="profile-row__label">${esc(label)}</span>
      <span class="profile-row__value">${esc(text)}</span>
    </div>`;
}

/** 只有真图片才画。'builtin:wuli' 这类标记由头像那一套翻译，这里不重复实现 */
function photoHTML(photo: CharacterPhoto, index: number): string {
  if (!photo.src.startsWith('data:')) return '';
  return `<img class="profile-photo" src="${esc(photo.src)}" alt="照片 ${index + 1}" loading="lazy" decoding="async">`;
}

export async function mountProfileView(root: HTMLElement, characterId: string): Promise<void> {
  const character: Character | undefined = await getCharacter(characterId);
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

  const world = character.worldId ? await getWorld(character.worldId) : undefined;
  const branches = world ? await listBranches(world.id) : [];
  const branch = branches.find((item) => item.id === character.branchId);
  const worldLine = world ? `${world.name}${branch ? ` · ${branch.name}` : ''}` : '';

  const photos = (character.photos ?? []).filter((photo) => photo.src.startsWith('data:'));
  const tags = character.tags.filter((tag) => tag.trim().length > 0);
  const name = character.name || '未命名';
  const chatPath = `/chat/${encodeURIComponent(character.id)}`;
  /* 三段正文和五行资料先各自拼好。全空就整块不渲染，
     免得到一个只有标题、下面空空的区块。 */
  const blocks = [
    blockHTML('人设', character.description),
    blockHTML('性格', character.personality),
    blockHTML('场景', character.scenario),
  ].join('');
  const metaRows = [
    rowHTML('和我的关系', character.relationToUser ?? ''),
    rowHTML('分组', character.group ?? ''),
    rowHTML('世界', worldLine),
    rowHTML('作者', character.creator),
    rowHTML('版本', character.characterVersion),
  ].join('');

  root.innerHTML = `
    <div class="page profile-page">
      <header class="topbar">
        <button class="topbar__back jelly" type="button" data-go="${esc(chatPath)}" aria-label="返回">${line('back', 22)}</button>
        <h1 class="topbar__title">资料</h1>
      </header>

      <section class="profile-hero">
        <div class="profile-hero__avatar">
          ${avatarHTML(name, 88, character.avatarKey, character.avatarFrame)}
        </div>
        <h2 class="profile-hero__name">${esc(name)}</h2>
        ${
          character.nickname?.trim()
            ? `<p class="profile-hero__nickname">${esc(character.nickname.trim())}</p>`
            : ''
        }
        ${
          character.relationToUser?.trim()
            ? `<p class="profile-hero__relation">${esc(character.relationToUser.trim())}</p>`
            : ''
        }
        ${character.builtin === true ? '<p class="profile-hero__badge">内置角色</p>' : ''}
      </section>

      ${
        photos.length > 0
          ? `<section class="profile-photos">${photos.map(photoHTML).join('')}</section>`
          : ''
      }

      ${blocks ? `<div class="profile-blocks">${blocks}</div>` : ''}

      ${metaRows ? `<section class="profile-meta">${metaRows}</section>` : ''}

      ${
        tags.length > 0
          ? `<section class="profile-tags">${tags.map((tag) => `<span class="profile-tag">${esc(tag.trim())}</span>`).join('')}</section>`
          : ''
      }

      ${blockHTML('作者的话', character.creatorNotes)}

      <button class="btn btn--primary jelly profile-chat-btn" type="button" id="profile-chat">和 TA 聊天</button>
    </div>`;

  root.querySelector<HTMLElement>('#profile-chat')?.addEventListener('click', () => {
    navigate(chatPath);
  });
}