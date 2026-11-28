import type { Site, SiteType } from './api-types';

/* ==========================================================================
   站点列表视图纯逻辑（看板统计、复合筛选、置顶排序、打卡状态、Key 脱敏、官网跳转）

   纯函数抽出来单独成模块：
   1. 可以在 Node 单元测试里直接验证，不用起 DOM
   2. api-page.ts 保持干净，只管状态与局部 DOM 更新
   ========================================================================== */

export type HealthFilter = 'all' | 'ok' | 'issue';
export type TypeFilter = 'all' | SiteType;

export interface SiteStats {
  total: number;
  ok: number;
  issue: number;
}

export interface SiteFilter {
  health: HealthFilter;
  type: TypeFilter;
  query: string;
}

/** 本地日期 YYYY-MM-DD（按用户设备时区，不走 UTC 以免凌晨错位） */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 站点今天是否已签到 */
export function isCheckedInToday(site: Site, today: string = localDateKey()): boolean {
  return Boolean(site.checkIn?.lastDate && site.checkIn.lastDate === today);
}

/** 顶部 3 格健康看板统计：总数 / 正常 / 异常或未测 */
export function computeSiteStats(sites: Site[]): SiteStats {
  let ok = 0;
  let issue = 0;
  for (const site of sites) {
    if (site.lastTest?.ok) ok += 1;
    else issue += 1;
  }
  return { total: sites.length, ok, issue };
}

/** 筛选并排序：置顶优先，其次按更新时间倒序 */
export function filterAndSortSites(sites: Site[], filter: SiteFilter): Site[] {
  const q = filter.query.trim().toLowerCase();

  return sites
    .filter((site) => {
      if (filter.health === 'ok' && !site.lastTest?.ok) return false;
      if (filter.health === 'issue' && site.lastTest?.ok) return false;
      if (filter.type !== 'all' && site.siteType !== filter.type) return false;
      if (!q) return true;

      if (site.name.toLowerCase().includes(q)) return true;
      if (site.url.toLowerCase().includes(q)) return true;
      if (site.note && site.note.toLowerCase().includes(q)) return true;
      return site.models.some(
        (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
      );
    })
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return b.updatedAt - a.updatedAt;
    });
}

/** Key 脱敏：只露首尾，中间打码 */
export function maskSiteKey(value: string): string {
  if (value.length > 16) return `${value.slice(0, 6)}****${value.slice(-4)}`;
  if (value.length > 8) return `${value.slice(0, 4)}****`;
  return '****';
}

/** 提取可安全外跳的官网地址：优先用户配置的 links 第一条，否则退回 API 地址的 origin */
export function siteHomeUrl(site: Site): string | null {
  const fromLink = site.links.find((link) => /^https?:\/\//i.test(link.url.trim()))?.url.trim();
  if (fromLink) return fromLink;
  try {
    const parsed = new URL(site.url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // 忽略非标准地址
  }
  return null;
}
