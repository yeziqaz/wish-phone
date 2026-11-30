import './app.css';
import { migrateLegacyApiConfig, pruneLogs } from './core/db';
import { migrateProvidersToSites } from './core/api-migrate';
import { loadPrefs } from './core/prefs';
import { HOME, navigate, route, startRouter } from './core/router';
import { mountDesktop } from './shell/desktop';
import { mountLockscreen } from './shell/lockscreen';
import { mountStatusBar } from './shell/statusbar';
import { mountProviderEdit } from './settings/providers/provider-edit';
import { mountProviderList } from './settings/providers/provider-list';
import { mountApiPage } from './settings/api/api-page';
import { mountSiteDetail } from './settings/api/site-detail';
import { mountRoleList, mountRoleDetail } from './settings/api/assign-roles';
import { mountApiType } from './settings/providers/api-type';
import type { ModelKind } from './core/types';
import { mountCharacterList } from './apps/character/character-list';
import { mountCharacterEdit } from './apps/character/character-edit';
import { mountDataStore } from './settings/data-store';
import { mountSettings } from './settings/settings';
import { mountChatHome } from './apps/chat/home/chat-home';
import { mountFavoritesView } from './apps/chat/home/favorites-view';
import { mountProfileView } from './apps/chat/home/profile-view';
import { mountChat } from './apps/chat/room/room';
import { mountWorldEdit } from './settings/worlds/world-edit';
import { mountLoreList } from './settings/lore/lore-list';
import { mountLoreEdit } from './settings/lore/lore-edit';
import { ensureDefaults } from './apps/character/defaults';
import { resetThemeColor } from './ui/theme-color';

/* ==========================================================================
   入口：注册路由、挂载页面。
   设置页现在是**目录式**的（见 AGENTS.md §3.7）：
     /settings                      目录
     /settings/data                 数据储存
     /settings/providers            服务商列表
     /settings/providers/new        新建
     /settings/providers/:id        编辑

   ⚠️ 关于下面那些 `void mountXxx(app)`：
   路由（src/core/router.ts）支持页面返回一个「清理函数」，切走时自动执行。
   但清理函数是 mount 函数的 **返回值**，而 mount 大多是 async 的 ——
   清理函数其实藏在 Promise 里。写了 `void` 就等于把这个 Promise 丢掉，
   路由拿不到它，页面离开时该收的定时器 / 监听器就永远收不掉。

   所以规则是：
     · 页面**不需要**清理 → 可以写 `void mountXxx(app)`，纯粹表示「故意不等它」
     · 页面**需要**清理 → 必须 `() => mountXxx(app)` 直接返回 Promise，**不许加 void**
   目前只有聊天室（/chat/:id）和世界书编辑（/settings/lore/:id）会返回清理函数，
   它们都已经按第二种写法注册。以后给哪个页面加清理函数，记得把那一行的 void 去掉。
   ========================================================================== */

const found = document.querySelector<HTMLDivElement>('#app');
if (!found) throw new Error('index.html 里缺少 #app 挂载点');
const app: HTMLDivElement = found;

/** 临时占位页。title 是写死的字面量，不涉及用户输入 */
function mountPlaceholder(title: string): void {
  app.innerHTML = `
    <div class="placeholder">
      <p class="placeholder__title">${title}</p>
      <p class="placeholder__hint">这一屏还没做</p>
      <button class="btn jelly" type="button" data-go="${HOME}">回桌面</button>
    </div>`;
}

route('/desktop', () => mountDesktop(app));
route('/character', () => void mountCharacterList(app));
// 注意：'/character/new' 必须排在 '/character/:id' 前面，否则 new 会被当成 id
route('/character/new', () => void mountCharacterEdit(app, 'new'));
route('/character/:id', ({ params, query }) =>
  void mountCharacterEdit(app, params.id ?? '', { back: query.get('back') ?? undefined }),
);
route('/chat', () => void mountChatHome(app));
// 注意：'/chat/favorites' 必须排在 '/chat/:id' 前面，否则 favorites 会被当成 id
route('/chat/favorites', () => void mountFavoritesView(app));
// 注意：'/chat/:id/profile' 必须排在 '/chat/:id' 前面。
// 路由正则的动态段是 ([^/]+)，不会跨 '/'，所以两条其实不会互相吃掉；
// 但顺序先具体后通配是这个仓库一贯的写法，别改回去。
route('/chat/:id/profile', ({ params }) =>
  void mountProfileView(app, params.id ?? ''),
);
route('/chat/:id', ({ params }) => mountChat(app, params.id ?? ''));
route('/help', () => mountPlaceholder('帮助'));

route('/settings', () => void mountSettings(app));
route('/settings/data', () => void mountDataStore(app));
route('/world/new', () => void mountWorldEdit(app, 'new'));
route('/world/:id', ({ params }) => void mountWorldEdit(app, params.id ?? ''));
route('/settings/lore', () => void mountLoreList(app));
route('/settings/lore/:id', ({ params }) => mountLoreEdit(app, params.id ?? ''));
// 新版「API 与模型」（设计文档 v1.1）。必须注册在老路由 /settings/api/:kind 之前
route('/settings/api', ({ query }) => void mountApiPage(app, query.get('tab')));
// 站点详情。带 /site/ 前缀，免得和老路由 /settings/api/:kind 撞上
route('/settings/api/site/:id', ({ params }) => void mountSiteDetail(app, params.id ?? ''));
// 角色模型设置：列表 + 单个角色。必须注册在 /settings/api 之后、:kind 之前
route('/settings/api/roles', ({ query }) => {
  const roleId = query.get('role');
  if (roleId) void mountRoleDetail(app, roleId);
  else void mountRoleList(app);
});
route('/settings/providers', () => void mountProviderList(app));
route('/settings/api/:kind', ({ params }) => void mountApiType(app, params.kind ?? ''));
// ⚠️ 'new' 必须注册在 ':id' 前面 —— 路由匹配按注册顺序走
route('/settings/providers/new', ({ query }) =>
  void mountProviderEdit(app, 'new', (query.get('kind') as ModelKind | null) ?? 'text'),
);
route('/settings/providers/:id', ({ params }) => void mountProviderEdit(app, params.id ?? ''));

// 全局事件委托：绑在挂载点上，页面怎么换都不用重新绑
app.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
  const go = el?.dataset.go;
  if (go) navigate(go);
});

// 老版本把 API 配置存在 settings 表里，这里把它升级成一个「服务商」。
// 不 await：它只在第一次启动、且确实有老数据时才做事，
// 而用户从解锁到点进设置至少也要一两秒，撞不上。
void migrateLegacyApiConfig();
// 服务商 → 站点（设计文档 v1.1）。同样不 await，且老 providers 表原样留着，
// 所以这一步失败也不影响用户继续用老界面。
void migrateProvidersToSites().catch(() => {});
// 请求日志按文档 §8.3 只留 30 天，启动时顺手清一次，不用定时器
void pruneLogs().catch(() => {});
// 偏好读进内存，桌面才知道顶部状态栏该不该显示
void loadPrefs();
// 内置世界 + 内置角色（wuli）。幂等；失败不挡桌面，
// 角色页会再试一次并显示提示（不在这里打日志，见 AGENTS §5）
void ensureDefaults().catch(() => {});

if (!location.hash) navigate(HOME);
// 换屏时先把顶部那条状态栏的颜色恢复默认，等新页面自己挂完再量一次
// （注册在 startRouter 之前 → 比路由的 hashchange 先跑）
addEventListener('hashchange', resetThemeColor);
startRouter();

// 状态栏是外壳：整块屏幕最上面那一条，每屏都在，只挂一次
mountStatusBar();

// 顺序很重要：先把桌面渲染好（此时它被锁屏盖住），再盖上锁屏。
// 反过来的话，上滑解锁的那一瞬间底下还是空的，会闪一下白。
// 将来「要不要锁屏」的开关只影响这一行。
mountLockscreen();