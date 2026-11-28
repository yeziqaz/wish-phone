import './api.css';
import { bindOnce, esc, unbindAll } from '../../core/dom';
import { listAssignments, listSites, putSite } from '../../core/db';
import type { Assignment, Site } from '../../core/api-types';
import { SITE_TYPE_LABEL } from '../../core/api-types';
import { parseSites } from '../../core/api-paste';
import type { SiteDraft } from '../../core/api-paste';
import {
  computeSiteStats,
  filterAndSortSites,
  isCheckedInToday,
  localDateKey,
  maskSiteKey,
  siteHomeUrl,
} from '../../core/api-sites-view';
import type { HealthFilter, TypeFilter } from '../../core/api-sites-view';
import { line } from '../../ui/icons';
import { kindsText, openSiteEditor } from './site-editor';
import { mountAssignView } from './assign-global';
import { mountUsageView } from './assign-usage';

/* ==========================================================================
   API 与模型（设计文档 v1.1 §3 页面树 / §4 站点 Tab）

   三个 Tab 同页切换，不跳路由 —— 切 Tab 不该动浏览器历史。
   站点 Tab 整合高频运维操作：
   · 顶部 3 格健康看板（总站点 / 正常 / 异常·未测），点击联动筛选
   · 搜索框 + 类型胶囊复合过滤（只重绘列表区，不碰输入框焦点与软键盘）
   · 折叠式粘贴导入抽屉（有站点默认收起，无站点自动展开引导）
   · 站点卡片支持置顶、每日打卡签到、官网外链、就地展开 Key 抽屉（脱敏/显隐/复制）
   ========================================================================== */

export type ApiTab = 'sites' | 'assign' | 'usage';

const TAB_LABEL: Record<ApiTab, string> = {
  sites: '站点',
  assign: '分配',
  usage: '用量',
};

const TYPE_PILLS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'official', label: SITE_TYPE_LABEL.official },
  { value: 'relay', label: SITE_TYPE_LABEL.relay },
  { value: 'aggregator', label: SITE_TYPE_LABEL.aggregator },
];

function normalizeTab(value: string | null | undefined): ApiTab {
  return value === 'assign' || value === 'usage' || value === 'sites' ? value : 'sites';
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 某些 WebView / 非安全上下文下退回到隐藏 textarea 复制
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function mountApiPage(
  root: HTMLElement,
  initialTab?: string | null,
): Promise<void> {
  let tab: ApiTab = normalizeTab(initialTab);
  let sites: Site[] = await listSites();
  let assignments: Assignment[] = await listAssignments();

  // 站点 Tab 视图状态（同页生命周期内保持，不因局部重绘丢失）
  let healthFilter: HealthFilter = 'all';
  let typeFilter: TypeFilter = 'all';
  let searchQuery = '';
  let importOpen = sites.length === 0;
  let importDraftText = '';
  let statusBanner: { text: string; tone: 'ok' | 'bad' } | null = null;
  let bannerTimer: number | null = null;

  /** 展开了 Key 抽屉的站点 ID 集合 */
  const expandedKeys = new Set<string>();
  /** 显露明文的 Key（`${siteId}:${keyId}`），离开页面即收回 */
  const revealedKeys = new Set<string>();
  /** 刚复制成功的 Key，短时显示「已复制」 */
  const copiedKeys = new Set<string>();

  root.innerHTML = `
    <div class="api-page">
      <header class="topbar">
        <button class="topbar__back jelly" type="button" data-go="/settings" aria-label="返回">${line('back', 22)}</button>
        <h1 class="topbar__title">API 与模型</h1>
        <button class="topbar__action jelly" type="button" id="api-add" aria-label="手动添加站点">${line('plus', 22)}</button>
      </header>

      <div class="api-tabs" role="tablist">
        ${(Object.keys(TAB_LABEL) as ApiTab[])
          .map(
            (key) =>
              `<button type="button" role="tab" data-tab="${key}" aria-selected="${key === tab}">${TAB_LABEL[key]}</button>`,
          )
          .join('')}
      </div>

      <div class="api-body" id="api-body"></div>
    </div>`;

  const bodyHost = root.querySelector<HTMLElement>('#api-body');
  if (!bodyHost) return;
  const body: HTMLElement = bodyHost;

  /** 被引用的次数：分配里指向这个站点的条数 */
  const usageOf = (siteId: string): number =>
    assignments.filter(
      (item) =>
        item.target?.siteId === siteId ||
        item.fallback?.siteId === siteId ||
        item.aux?.siteId === siteId,
    ).length;

  function showBanner(text: string, tone: 'ok' | 'bad' = 'ok', autoHideMs = 3200): void {
    statusBanner = { text, tone };
    if (bannerTimer !== null) window.clearTimeout(bannerTimer);
    renderBannerSlot();
    if (autoHideMs > 0) {
      bannerTimer = window.setTimeout(() => {
        statusBanner = null;
        bannerTimer = null;
        renderBannerSlot();
      }, autoHideMs);
    }
  }

  function renderBannerSlot(): void {
    const slot = body.querySelector<HTMLElement>('#api-banner');
    if (!slot) return;
    if (!statusBanner) {
      slot.innerHTML = '';
      slot.hidden = true;
      return;
    }
    slot.hidden = false;
    slot.innerHTML = `<p class="field__note ${statusBanner.tone === 'ok' ? 'is-ok' : 'is-bad'}">${esc(statusBanner.text)}</p>`;
  }

  function statsHTML(): string {
    const stats = computeSiteStats(sites);
    return `
      <div class="api-stats" role="group" aria-label="站点健康概览">
        <button class="api-stat jelly" type="button" data-health="all" aria-pressed="${healthFilter === 'all'}">
          <span class="api-stat__value tabular">${stats.total}</span>
          <span class="api-stat__label">全部站点</span>
        </button>
        <button class="api-stat api-stat--ok jelly" type="button" data-health="ok" aria-pressed="${healthFilter === 'ok'}">
          <span class="api-stat__value tabular">${stats.ok}</span>
          <span class="api-stat__label">正常可用</span>
        </button>
        <button class="api-stat api-stat--issue jelly" type="button" data-health="issue" aria-pressed="${healthFilter === 'issue'}">
          <span class="api-stat__value tabular">${stats.issue}</span>
          <span class="api-stat__label">异常 / 未测</span>
        </button>
      </div>`;
  }

  function keyDrawerHTML(site: Site): string {
    if (!expandedKeys.has(site.id)) return '';
    if (site.keys.length === 0) {
      return `
        <div class="api-keys-drawer">
          <p class="api-keys-drawer__empty">暂未保存 Key，点上方卡片进详情页添加。</p>
        </div>`;
    }

    return `
      <div class="api-keys-drawer">
        ${site.keys
          .map((keyItem, idx) => {
            const token = `${site.id}:${keyItem.id}`;
            const isRevealed = revealedKeys.has(token);
            const isCopied = copiedKeys.has(token);
            const shown = isRevealed ? keyItem.value : maskSiteKey(keyItem.value);
            const label = keyItem.label.trim() || `Key ${idx + 1}`;
            const statusClass = keyItem.abnormal
              ? 'is-bad'
              : keyItem.enabled
                ? 'is-ok'
                : 'is-off';

            return `
              <div class="api-key-item">
                <div class="api-key-item__main">
                  <div class="api-key-item__head">
                    <span class="api-key-item__dot ${statusClass}"></span>
                    <span class="api-key-item__label">${esc(label)}</span>
                    ${!keyItem.enabled ? '<span class="api-key-item__badge">已停用</span>' : ''}
                    ${keyItem.abnormal ? '<span class="api-key-item__badge is-bad">异常</span>' : ''}
                  </div>
                  <code class="api-key-item__val">${esc(shown)}</code>
                </div>
                <div class="api-key-item__ops">
                  <button
                    class="api-icon-btn jelly"
                    type="button"
                    data-action="reveal-key"
                    data-site-id="${esc(site.id)}"
                    data-key-id="${esc(keyItem.id)}"
                    aria-label="${isRevealed ? '隐藏 Key' : '显示完整 Key'}"
                    aria-pressed="${isRevealed}"
                  >${line(isRevealed ? 'eyeOff' : 'eye', 18)}</button>
                  <button
                    class="api-icon-btn jelly ${isCopied ? 'is-ok' : ''}"
                    type="button"
                    data-action="copy-key"
                    data-site-id="${esc(site.id)}"
                    data-key-id="${esc(keyItem.id)}"
                    aria-label="复制 Key"
                  >${line(isCopied ? 'check' : 'copy', 18)}</button>
                </div>
              </div>`;
          })
          .join('')}
      </div>`;
  }

  function siteCardHTML(site: Site, today: string): string {
    const enabled = site.models.filter((model) => model.enabled).length;
    const light = site.lastTest ? (site.lastTest.ok ? 'is-ok' : 'is-bad') : '';
    const balance = site.balance ? `${site.balance.value} ${site.balance.unit}` : '—';
    const used = usageOf(site.id);
    const kinds = kindsText(site);
    const pinned = Boolean(site.pinned);
    const checkedToday = isCheckedInToday(site, today);
    const keysOpen = expandedKeys.has(site.id);
    const homeUrl = siteHomeUrl(site);

    const metaParts = [
      SITE_TYPE_LABEL[site.siteType],
      `余额 ${balance}`,
      `${enabled} 个模型`,
    ];
    if (kinds) metaParts.push(kinds);
    if (used > 0) metaParts.push(`${used} 处使用`);

    return `
      <article class="api-site-card ${pinned ? 'is-pinned' : ''}">
        <button class="api-site-card__body" type="button" data-site="${esc(site.id)}">
          <span class="api-site__dot ${light}" aria-hidden="true"></span>
          <span class="api-site__main">
            <span class="api-site__title-row">
              ${pinned ? `<span class="api-site__pin-tag">置顶</span>` : ''}
              <span class="api-site__name">${esc(site.name)}</span>
            </span>
            <span class="api-site__meta">${esc(metaParts.join(' · '))}</span>
          </span>
          <span class="api-site__tail">${line('chevron', 18)}</span>
        </button>

        <div class="api-site-card__bar">
          <button
            class="api-chip-btn jelly ${keysOpen ? 'is-active' : ''}"
            type="button"
            data-action="toggle-keys"
            data-site-id="${esc(site.id)}"
            aria-expanded="${keysOpen}"
          >
            ${line('key', 15)}
            <span>Key (${site.keys.length})</span>
          </button>

          <button
            class="api-chip-btn jelly ${checkedToday ? 'is-done' : ''}"
            type="button"
            data-action="checkin"
            data-site-id="${esc(site.id)}"
            aria-pressed="${checkedToday}"
          >
            ${line('check', 15)}
            <span>${checkedToday ? '今日已签' : '打卡'}</span>
          </button>

          <div class="api-site-card__bar-spacer"></div>

          ${
            homeUrl
              ? `<a
                  class="api-icon-btn jelly"
                  href="${esc(homeUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="打开官网"
                >${line('external', 17)}</a>`
              : ''
          }

          <button
            class="api-icon-btn jelly ${pinned ? 'is-active' : ''}"
            type="button"
            data-action="pin"
            data-site-id="${esc(site.id)}"
            aria-label="${pinned ? '取消置顶' : '置顶站点'}"
            aria-pressed="${pinned}"
          >${line('pin', 17)}</button>
        </div>

        ${keyDrawerHTML(site)}
      </article>`;
  }

  function sitesListHTML(): string {
    if (sites.length === 0) {
      return `
        <div class="empty">
          <p class="empty__title">把你的 API 信息粘贴进来，自动填好</p>
          <p class="empty__hint">名称、地址、Key 一起粘进来就行，格式乱了也能认。</p>
        </div>`;
    }

    const filtered = filterAndSortSites(sites, {
      health: healthFilter,
      type: typeFilter,
      query: searchQuery,
    });

    if (filtered.length === 0) {
      return `
        <div class="empty api-empty-filter">
          <p class="empty__title">没有匹配的站点</p>
          <p class="empty__hint">换个关键词或筛选条件试试。</p>
          <button class="btn btn--sm jelly" type="button" data-action="reset-filter">重置筛选</button>
        </div>`;
    }

    const today = localDateKey();
    return `<div class="api-sites">${filtered.map((site) => siteCardHTML(site, today)).join('')}</div>`;
  }

  /** 只更新列表与计数区，绝对不重建搜索框与导入框，保住输入法焦点 */
  function updateSitesList(): void {
    const statsSlot = body.querySelector<HTMLElement>('#api-stats-slot');
    if (statsSlot) statsSlot.innerHTML = statsHTML();

    const listSlot = body.querySelector<HTMLElement>('#api-sites-slot');
    if (listSlot) listSlot.innerHTML = sitesListHTML();

    const clearBtn = body.querySelector<HTMLButtonElement>('#api-search-clear');
    if (clearBtn) clearBtn.hidden = searchQuery.length === 0;

    for (const pill of body.querySelectorAll<HTMLElement>('[data-type-filter]')) {
      pill.setAttribute('aria-pressed', String(pill.dataset.typeFilter === typeFilter));
    }
  }

  function updateImportDrawer(): void {
    const drawer = body.querySelector<HTMLElement>('#api-import-drawer');
    const toggle = body.querySelector<HTMLButtonElement>('#api-import-toggle');
    if (drawer) drawer.hidden = !importOpen;
    if (toggle) toggle.setAttribute('aria-expanded', String(importOpen));
  }

  function renderSitesShell(): void {
    body.innerHTML = `
      <div id="api-stats-slot">${statsHTML()}</div>

      <section class="api-import-accordion">
        <button
          class="api-import-accordion__head"
          type="button"
          id="api-import-toggle"
          aria-expanded="${importOpen}"
          aria-controls="api-import-drawer"
        >
          <span class="api-import-accordion__icon">${line('wand', 18)}</span>
          <span class="api-import-accordion__text">
            <span class="api-import-accordion__title">粘贴智能导入</span>
            <span class="api-import-accordion__sub">名称、地址、Key 一起粘，自动识别分站</span>
          </span>
          <span class="api-import-accordion__chev">${line('chevron', 18)}</span>
        </button>

        <div class="api-import-accordion__body" id="api-import-drawer" ${importOpen ? '' : 'hidden'}>
          <textarea
            class="api-import__box"
            id="api-paste"
            rows="4"
            spellcheck="false"
            autocapitalize="off"
            placeholder="我的中转站&#10;https://api.example.com/v1&#10;sk-xxxxxxxx"
          >${esc(importDraftText)}</textarea>
          <div class="field">
            <button class="btn btn--primary jelly" type="button" id="api-recognize">识别并确认</button>
            <p class="field__note" id="api-note"></p>
          </div>
        </div>
      </section>

      <div id="api-banner" class="api-banner" ${statusBanner ? '' : 'hidden'}></div>

      ${
        sites.length > 0
          ? `
        <section class="api-toolbar" aria-label="筛选站点">
          <div class="api-site-search">
            <span class="api-site-search__icon">${line('search', 17)}</span>
            <input
              class="api-site-search__input"
              id="api-search"
              type="search"
              value="${esc(searchQuery)}"
              placeholder="搜站点名、地址、模型..."
              autocomplete="off"
              spellcheck="false"
            />
            <button
              class="api-site-search__clear"
              type="button"
              id="api-search-clear"
              aria-label="清空搜索"
              ${searchQuery ? '' : 'hidden'}
            >×</button>
          </div>

          <div class="api-pills" role="group" aria-label="站点类型筛选">
            ${TYPE_PILLS.map(
              (pill) => `
                <button
                  class="api-pill jelly"
                  type="button"
                  data-type-filter="${pill.value}"
                  aria-pressed="${typeFilter === pill.value}"
                >${pill.label}</button>`,
            ).join('')}
          </div>
        </section>`
          : ''
      }

      <div id="api-sites-slot">${sitesListHTML()}</div>
    `;

    renderBannerSlot();

    const pasteEl = body.querySelector<HTMLTextAreaElement>('#api-paste');
    const searchEl = body.querySelector<HTMLInputElement>('#api-search');

    bindOnce(body, 'sites-input', 'input', (event) => {
      const target = event.target as HTMLElement;
      if (target === searchEl) {
        searchQuery = searchEl.value;
        updateSitesList();
      } else if (target === pasteEl) {
        importDraftText = pasteEl.value;
      }
    });

    bindOnce(body, 'sites-click', 'click', (event) => {
      const target = event.target as HTMLElement;

      // 1. 折叠/展开智能导入
      if (target.closest('#api-import-toggle')) {
        importOpen = !importOpen;
        updateImportDrawer();
        return;
      }

      // 2. 粘贴识别
      if (target.closest('#api-recognize')) {
        const text = pasteEl?.value ?? importDraftText;
        importDraftText = text;
        const drafts = parseSites(text);
        const note = body.querySelector<HTMLElement>('#api-note');

        if (drafts.length === 0) {
          if (note) {
            note.className = 'field__note is-bad';
            note.textContent = '没认出地址来。检查一下是不是少了 https:// 开头的网址。';
          }
          return;
        }
        if (note) {
          note.className = 'field__note is-ok';
          note.textContent = `认出 ${drafts.length} 个站点，确认一下再保存。`;
        }
        openImport(drafts);
        return;
      }

      // 3. 清空搜索框
      if (target.closest('#api-search-clear')) {
        searchQuery = '';
        if (searchEl) {
          searchEl.value = '';
          searchEl.focus();
        }
        updateSitesList();
        return;
      }

      // 4. 顶部 3 格健康看板筛选（再点当前选中项回到「全部」）
      const healthBtn = target.closest<HTMLElement>('[data-health]');
      if (healthBtn) {
        const next = healthBtn.dataset.health as HealthFilter | undefined;
        if (next) {
          healthFilter = healthFilter === next && next !== 'all' ? 'all' : next;
          updateSitesList();
        }
        return;
      }

      // 5. 类型胶囊筛选
      const typeBtn = target.closest<HTMLElement>('[data-type-filter]');
      if (typeBtn) {
        const next = typeBtn.dataset.typeFilter as TypeFilter | undefined;
        if (next && next !== typeFilter) {
          typeFilter = next;
          updateSitesList();
        }
        return;
      }

      // 6. 卡片内快捷动作（不触发进入详情页）
      const actionBtn = target.closest<HTMLElement>('[data-action]');
      if (actionBtn) {
        const action = actionBtn.dataset.action;
        const siteId = actionBtn.dataset.siteId ?? '';
        const keyId = actionBtn.dataset.keyId ?? '';

        if (action === 'reset-filter') {
          healthFilter = 'all';
          typeFilter = 'all';
          searchQuery = '';
          if (searchEl) searchEl.value = '';
          updateSitesList();
          return;
        }

        if (action === 'toggle-keys' && siteId) {
          if (expandedKeys.has(siteId)) expandedKeys.delete(siteId);
          else expandedKeys.add(siteId);
          updateSitesList();
          return;
        }

        if (action === 'pin' && siteId) {
          void togglePin(siteId);
          return;
        }

        if (action === 'checkin' && siteId) {
          void toggleCheckIn(siteId);
          return;
        }

        if (action === 'reveal-key' && siteId && keyId) {
          const token = `${siteId}:${keyId}`;
          if (revealedKeys.has(token)) revealedKeys.delete(token);
          else revealedKeys.add(token);
          updateSitesList();
          return;
        }

        if (action === 'copy-key' && siteId && keyId) {
          void handleCopyKey(siteId, keyId);
          return;
        }
        return;
      }

      // 7. 点击站点主体 → 站点详情页
      const card = target.closest<HTMLElement>('[data-site]');
      const id = card?.dataset.site;
      if (id) location.hash = `/settings/api/site/${id}`;
    });
  }

  async function togglePin(siteId: string): Promise<void> {
    const idx = sites.findIndex((s) => s.id === siteId);
    const target = idx >= 0 ? sites[idx] : undefined;
    if (!target) return;
    const nextPinned = !target.pinned;
    const updated: Site = { ...target, pinned: nextPinned };
    sites[idx] = updated;
    updateSitesList();
    await putSite(updated);
    showBanner(nextPinned ? `已置顶「${updated.name}」` : `已取消置顶「${updated.name}」`, 'ok', 2000);
  }

  async function toggleCheckIn(siteId: string): Promise<void> {
    const idx = sites.findIndex((s) => s.id === siteId);
    const target = idx >= 0 ? sites[idx] : undefined;
    if (!target) return;
    const today = localDateKey();
    const alreadyDone = isCheckedInToday(target, today);
    const updated: Site = {
      ...target,
      checkIn: {
        enabled: true,
        lastDate: alreadyDone ? undefined : today,
      },
    };
    sites[idx] = updated;
    updateSitesList();
    await putSite(updated);
    showBanner(
      alreadyDone ? `已撤销「${updated.name}」今日打卡` : `「${updated.name}」今日已打卡`,
      'ok',
      2200,
    );
  }

  async function handleCopyKey(siteId: string, keyId: string): Promise<void> {
    const site = sites.find((s) => s.id === siteId);
    const keyItem = site?.keys.find((k) => k.id === keyId);
    if (!keyItem) return;
    const ok = await copyText(keyItem.value);
    if (!ok) {
      showBanner('复制失败，请点眼睛展开后手动复制。', 'bad');
      return;
    }
    const token = `${siteId}:${keyId}`;
    copiedKeys.add(token);
    updateSitesList();
    showBanner('Key 已复制到剪贴板', 'ok', 1800);
    window.setTimeout(() => {
      copiedKeys.delete(token);
      if (tab === 'sites') updateSitesList();
    }, 1600);
  }

  function openImport(drafts: SiteDraft[]): void {
    openSiteEditor({
      title: drafts.length > 1 ? `认出 ${drafts.length} 个站点` : '确认站点信息',
      items: drafts.map((draft) => ({ draft })),
      showType: false,
      onSaved: (message) => {
        if (message) {
          importDraftText = '';
          importOpen = false;
        }
        void refresh(message);
      },
    });
  }

  function render(): void {
    // 换内容前把上一个 Tab 的绑定摘掉：它们捕获的是上一个 Tab 的状态
    unbindAll(body);
    if (tab === 'sites') renderSitesShell();
    else if (tab === 'assign') void mountAssignView(body, () => render());
    else void mountUsageView(body);
  }

  async function refresh(note?: string): Promise<void> {
    const prevCount = sites.length;
    [sites, assignments] = await Promise.all([listSites(), listAssignments()]);
    if (sites.length === 0) importOpen = true;
    else if (prevCount === 0) importOpen = false;

    if (tab === 'sites') {
      renderSitesShell();
      if (note) showBanner(note, 'ok');
    }
  }

  // 切 Tab：只换内容区，不动整页
  root.querySelector('.api-tabs')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    const next = button?.dataset.tab as ApiTab | undefined;
    if (!next || next === tab) return;
    tab = next;
    for (const item of root.querySelectorAll<HTMLElement>('[data-tab]')) {
      item.setAttribute('aria-selected', String(item.dataset.tab === tab));
    }
    render();
  });

  // 手动添加
  root.querySelector('#api-add')?.addEventListener('click', () => {
    openSiteEditor({
      title: '手动添加站点',
      items: [
        {
          draft: {
            name: '',
            url: '',
            keys: [],
            siteType: 'relay',
            protocol: 'openai',
            notes: [],
            uncertain: { name: false, url: false, keys: false },
          },
        },
      ],
      showType: true,
      onSaved: (message) => {
        if (!message) return;
        tab = 'sites';
        for (const item of root.querySelectorAll<HTMLElement>('[data-tab]')) {
          item.setAttribute('aria-selected', String(item.dataset.tab === 'sites'));
        }
        void refresh(message);
      },
    });
  });

  render();
}