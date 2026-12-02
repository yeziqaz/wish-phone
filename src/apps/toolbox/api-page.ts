import './api.css';
import { bindOnce, esc, unbindAll } from '../../core/dom';
import { listAssignments, listSites, putSite } from '../../core/db';
import type { Assignment, Site } from '../../core/api-types';
import { SITE_TYPE_LABEL } from '../../core/api-types';
import { parseSites } from '../../core/api-paste';
import type { SiteDraft } from '../../core/api-paste';
import { PRESET_GROUPS, presetById, presetToDraft } from '../../core/api-presets';
import {
  computeSiteStats,
  filterAndSortSites,
  isCheckedInToday,
  localDateKey,
  siteHomeUrl,
} from '../../core/api-sites-view';
import type { HealthFilter, TypeFilter } from '../../core/api-sites-view';
import { line } from '../../ui/icons';
import { kindsText, openSiteEditor } from './site-editor';
import { mountAssignView } from './assign-global';
import { mountUsageView } from './assign-usage';
import { mountMcpView } from './tab-mcp';

/* ==========================================================================
   API 与模型（设计文档 v1.1 §3 页面树 / §4 站点 Tab）

   四个 Tab 同页切换，不跳路由 —— 切 Tab 不该动浏览器历史。
   站点 Tab 整合高频运维操作：
   · 顶部 3 格健康看板（总站点 / 正常 / 异常·未测），点击联动筛选
   · 搜索框 + 类型胶囊复合过滤（只重绘列表区，不碰输入框焦点与软键盘）
   · 折叠式粘贴导入抽屉（有站点默认收起，无站点自动展开引导）
   · 极简站点卡片：右上角收拢外链 / 按需打卡 / 置顶，轻提示走悬浮 Toast
   ========================================================================== */

export type ApiTab = 'sites' | 'assign' | 'usage' | 'mcp';

const TAB_LABEL: Record<ApiTab, string> = {
  sites: '站点',
  assign: '分配',
  usage: '用量',
  mcp: 'MCP',
};

const TYPE_PILLS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'official', label: SITE_TYPE_LABEL.official },
  { value: 'relay', label: SITE_TYPE_LABEL.relay },
  { value: 'aggregator', label: SITE_TYPE_LABEL.aggregator },
];

function normalizeTab(value: string | null | undefined): ApiTab {
  return value === 'assign' || value === 'usage' || value === 'mcp' || value === 'sites'
    ? value
    : 'sites';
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
  let toastTimer: number | null = null;
  // 常见接口预设面板是否展开（与粘贴导入卡各自独立，互不影响）
  let presetOpen = false;

  root.innerHTML = `
    <div class="api-page">
      <header class="topbar">
        <button class="topbar__back jelly" type="button" data-go="/desktop" aria-label="返回">${line('back', 22)}</button>
        <h1 class="topbar__title">工具箱</h1>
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
      <div class="api-toast" id="api-toast" role="status" aria-live="polite"></div>
    </div>`;

  const bodyHost = root.querySelector<HTMLElement>('#api-body');
  const toastEl = root.querySelector<HTMLElement>('#api-toast');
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

  function showToast(text: string, tone: 'ok' | 'bad' = 'ok', autoHideMs = 2000): void {
    if (!toastEl) return;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = text;
    toastEl.classList.toggle('is-bad', tone === 'bad');
    toastEl.classList.add('is-on');
    if (autoHideMs > 0) {
      toastTimer = window.setTimeout(() => {
        toastEl.classList.remove('is-on');
        toastTimer = null;
      }, autoHideMs);
    }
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

  function siteCardHTML(site: Site, today: string): string {
    const enabled = site.models.filter((model) => model.enabled).length;
    const light = site.lastTest ? (site.lastTest.ok ? 'is-ok' : 'is-bad') : '';
    const balance = site.balance ? `${site.balance.value} ${site.balance.unit}` : '—';
    const used = usageOf(site.id);
    const kinds = kindsText(site);
    const pinned = Boolean(site.pinned);
    const checkInEnabled = site.checkIn?.enabled === true;
    const checkedToday = checkInEnabled && isCheckedInToday(site, today);
    const homeUrl = siteHomeUrl(site);
    const noteLine = site.note?.trim().split('\n')[0]?.trim() ?? '';

    const metaParts = [
      SITE_TYPE_LABEL[site.siteType],
      `余额 ${balance}`,
      `${enabled} 个模型`,
    ];
    if (kinds) metaParts.push(kinds);
    if (used > 0) metaParts.push(`${used} 处使用`);

    return `
      <article class="api-site-card ${pinned ? 'is-pinned' : ''}">
        <div class="api-site-card__head">
          <button class="api-site-card__body" type="button" data-site="${esc(site.id)}">
            <span class="api-site__dot ${light}" aria-hidden="true"></span>
            <span class="api-site__main">
              <span class="api-site__name">${esc(site.name)}</span>
              <span class="api-site__meta">${esc(metaParts.join(' · '))}</span>
              ${noteLine ? `<span class="api-site__note">${esc(noteLine)}</span>` : ''}
            </span>
          </button>

          <div class="api-site-card__ops">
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

            ${
              checkInEnabled
                ? `<button
                    class="api-icon-btn jelly ${checkedToday ? 'is-ok' : ''}"
                    type="button"
                    data-action="checkin"
                    data-site-id="${esc(site.id)}"
                    aria-label="${checkedToday ? '今日已签到，点此撤销' : '今日打卡签到'}"
                    aria-pressed="${checkedToday}"
                  >${line('check', 17)}</button>`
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
        </div>
      </article>`;
  }

  function sitesListHTML(): string {
    if (sites.length === 0) {
      return `
        <div class="empty">
          <p class="empty__title">把你的 API 信息粘贴进来，自动填好</p>
          <p class="empty__hint">名称、地址、Key 一起粘进来就行，格式乱了也能认。</p>
          <button class="btn btn--sm jelly" type="button" data-action="open-preset">或者从常见接口里挑一个</button>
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

  /** 预设面板的展开状态；与导入卡互不干扰 */
  function updatePresetPanel(): void {
    const panel = body.querySelector<HTMLElement>('#api-preset-body');
    const toggle = body.querySelector<HTMLButtonElement>('#api-preset-toggle');
    if (panel) panel.hidden = !presetOpen;
    if (toggle) toggle.setAttribute('aria-expanded', String(presetOpen));
  }
  /** 点预设条目：只把地址和类型填好，Key 永远留空给用户自己粘 */
  function openPreset(id: string): void {
    const preset = presetById(id);
    if (!preset) return;
    openSiteEditor({
      title: preset.name,
      items: [{ draft: presetToDraft(preset) }],
      showType: false,
      onSaved: (message) => {
        void refresh(message);
      },
    });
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
      <section class="api-preset">
        <button
          class="api-preset__head"
          type="button"
          id="api-preset-toggle"
          aria-expanded="${presetOpen}"
          aria-controls="api-preset-body"
        >
          <span class="api-preset__icon">${line('provider', 18)}</span>
          <span class="api-preset__text">
            <span class="api-preset__title">常见接口</span>
            <span class="api-preset__sub">选择服务商，填入自己的 Key</span>
          </span>
          <span class="api-preset__chev">${line('chevron', 18)}</span>
        </button>
        <div class="api-preset__body" id="api-preset-body" ${presetOpen ? '' : 'hidden'}>
          ${PRESET_GROUPS.map(
            (group) => `
            <div class="api-preset__group">
              <p class="api-preset__label">${esc(group.label)}</p>
              <div class="api-preset__list">
                ${group.items
                  .map((item) => {
                    const endpoint = item.url.replace(/^https?:\/\//, '');
                    const status = item.protocol === 'openai' ? 'OpenAI 兼容' : '原生 · 暂未接入调用';
                    return `
                  <button
                    class="api-preset__item"
                    type="button"
                    data-preset="${esc(item.id)}"
                    aria-label="${esc(`${item.name}，${endpoint}，${status}`)}"
                  >
                    <span class="api-preset__item-text">
                      <span class="api-preset__item-meta">
                        <span class="api-preset__item-name">${esc(item.name)}</span>
                        <span class="api-preset__item-status">${esc(status)}</span>
                      </span>
                      <span class="api-preset__item-endpoint" title="${esc(item.url)}">${esc(endpoint)}</span>
                    </span>
                    <span class="api-preset__item-chev" aria-hidden="true">${line('chevron', 18)}</span>
                  </button>`;
                  })
                  .join('')}
              </div>
            </div>`,
          ).join('')}
          <p class="field__note">选好后确认地址并填写 Key，保存后再测试连接。</p>
        </div>
      </section>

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

      // 0. 常见接口预设
      if (target.closest('#api-preset-toggle')) {
        presetOpen = !presetOpen;
        updatePresetPanel();
        return;
      }
      const presetBtn = target.closest<HTMLElement>('[data-preset]');
      if (presetBtn) {
        const presetId = presetBtn.dataset.preset;
        if (presetId) openPreset(presetId);
        return;
      }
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

        if (action === 'open-preset') {
          presetOpen = true;
          updatePresetPanel();
          body.querySelector('#api-preset-toggle')?.scrollIntoView({ block: 'center' });
          return;
        }
        if (action === 'reset-filter') {
          healthFilter = 'all';
          typeFilter = 'all';
          searchQuery = '';
          if (searchEl) searchEl.value = '';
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
        return;
      }

      // 7. 点击站点主体 → 站点详情页
      const card = target.closest<HTMLElement>('[data-site]');
      const id = card?.dataset.site;
      if (id) location.hash = `/toolbox/site/${id}`;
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
    showToast(nextPinned ? `已置顶「${updated.name}」` : `已取消置顶「${updated.name}」`, 'ok', 2000);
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
    showToast(
      alreadyDone ? `已撤销「${updated.name}」今日打卡` : `「${updated.name}」今日已打卡`,
      'ok',
      2000,
    );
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
    else if (tab === 'usage') void mountUsageView(body);
    else void mountMcpView(body);
  }

  async function refresh(note?: string): Promise<void> {
    const prevCount = sites.length;
    [sites, assignments] = await Promise.all([listSites(), listAssignments()]);
    if (sites.length === 0) importOpen = true;
    else if (prevCount === 0) importOpen = false;

    if (tab === 'sites') {
      renderSitesShell();
      if (note) showToast(note, 'ok');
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