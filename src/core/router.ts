/**
 * hash 路由。
 *
 * 为什么用 hash 而不是 History API：
 *   1. GitHub Pages 部署零配置，不需要 404 回退重写
 *   2. Capacitor 在 WebView 117+ 上自定义 scheme 改不了 URL 路径，
 *      官方明确建议用 hash 策略（见 docs/research/技术调研报告.md）
 *
 * 支持动态段，为了分级子页面：
 *   route('/toolbox/site/:id', ({ params }) => { ... params.id ... })
 *   匹配按**注册顺序**，所以 /toolbox/site/new 要注册在 /:id 前面。
 *
 * 页面可以返回一个「清理函数」，切走时自动执行。
 */
export interface RouteContext {
  /** 路径里的动态段，如 /toolbox/site/:id → { id: 'xxx' } */
  params: Record<string, string>;
  /** ? 后面的查询参数 */
  query: URLSearchParams;
  /** 当前路径，不含 query */
  path: string;
}

type Cleanup = () => void;
type Handler = (ctx: RouteContext) => Promise<Cleanup | void> | Cleanup | void;

/**
 * 页面在导航树上的「上一层」。
 *
 * 写字符串就是固定的父路径（可含 :id 之类的动态段，用当前页的参数填）；
 * 写函数则按当前页的上下文现算，返回 null 表示没有上一层。
 *
 * 为什么需要它：浏览器的 history 在「直接打开链接」「刷新」之后
 * 依然 length > 1，但里面并没有我们的上一页 —— 这时按历史退会直接把用户
 * 甩出应用。有了 parent，back() 就能退到逻辑上的上一层，而不是回桌面。
 */
type ParentOf = string | ((ctx: RouteContext) => string | null);

interface Route {
  pattern: string;
  regex: RegExp;
  keys: string[];
  handler: Handler;
  parent?: ParentOf;
}

const routes: Route[] = [];

/** 默认落地页 */
export const HOME = '/desktop';

let current = '';
let cleanup: (() => void) | null = null;
/**
 * 本次会话里我们自己主动跳转走过的路径，最后一项就是「来路」。
 *
 * 为什么不直接用 history.length：刷新、直接打开链接之后 history.length 依然 > 1，
 * 但里面并没有我们的上一页，按历史退会把用户甩出应用。
 *
 * 为什么是数组而不是计数器：用户手动按浏览器后退时，计数器不会自己减，
 * 再点页面上的返回就会退过头。数组靠 resolve() 里的一次比对就能对齐 ——
 * 如果当前路径正好等于来路栈的末项，说明这次是后退回来的，弹掉即可。
 */
const trail: string[] = [];
/** 当前页面可优先处理一次返回的面板/模式。返回 true 表示已消费。 */
type BackHandler = () => boolean;
const backHandlers = new Set<BackHandler>();
export function registerBackHandler(handler: BackHandler): () => void {
  backHandlers.add(handler);
  return () => backHandlers.delete(handler);
}

/** 来路栈最多记这么多层，防止长时间使用后无限长 */
const TRAIL_LIMIT = 40;

/**
 * back() 自己发起的那一次跳转要打标记。
 *
 * 不打的话：来路栈空时 back() 会 navigate(parent)，而 navigate 会被记成
 * 「往前走了一步」，于是再点一次返回反而回到刚才那一页 —— 越退越乱。
 */
let backJump = false;

/** 把 '/a/:b/c' 编译成正则，并记下动态段的名字 */
function compile(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const source = pattern
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        keys.push(segment.slice(1));
        return '([^/]+)';
      }
      // 静态段要转义，免得 '.' 之类被当成正则元字符
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${source}$`), keys };
}

/** 注册一条路由。带动态段时，具体路径要注册在通配路径之前 */
export function route(pattern: string, handler: Handler, parent?: ParentOf): void {
  const { regex, keys } = compile(pattern);
  routes.push({ pattern, regex, keys, handler, parent });
}

/** 跳转。已在同一路径时不重复触发 */
export function navigate(path: string): void {
  if (location.hash.slice(1) === path) {
    // 没真的跳，那 back() 打的标记就别留着，免得污染下一次真实导航
    backJump = false;
    return;
  }
  location.hash = path;
}

/** 用当前页的参数，把父路径里的 :xxx 填成实际值 */
function fillParent(template: string, params: Record<string, string>): string {
  return template
    .split('/')
    .map((segment) => (segment.startsWith(':') ? params[segment.slice(1)] ?? '' : segment))
    .join('/');
}

/**
 * 返回上一页。
 *
 * 顺序是：
 *   1. 本次会话里我们确实往前走过 → 按浏览器历史退，保留用户真实的来路；
 *   2. 否则（直接打开链接 / 刷新过，来路栈是空的）→ 退到这条路由声明的上一层；
 *   3. 连上一层都没有 → 回首页。
 *
 * 第 2 步是这次改的重点：以前只判断 history.length，
 * 刷新深层页面后点返回会直接掉出应用。
 */
export function back(): void {
  // 面板、选择模式等局部状态优先于路由退栈。
  for (const handler of Array.from(backHandlers).reverse()) {
    if (handler()) return;
  }
  if (trail.length > 0 && history.length > 1) {
    history.back();
    return;
  }

  const raw = decodeURIComponent(location.hash.slice(1)) || HOME;
  const mark = raw.indexOf('?');
  const path = mark >= 0 ? raw.slice(0, mark) : raw;
  const query = new URLSearchParams(mark >= 0 ? raw.slice(mark + 1) : '');

  const matched = routes.find((r) => r.regex.test(path));
  if (matched?.parent) {
    const params: Record<string, string> = {};
    const result = matched.regex.exec(path);
    matched.keys.forEach((key, index) => {
      const value = result?.[index + 1];
      if (value !== undefined) params[key] = value;
    });
    const parent =
      typeof matched.parent === 'function'
        ? matched.parent({ params, query, path })
        : fillParent(matched.parent, params);
    if (parent) {
      backJump = true;
      navigate(parent);
      return;
    }
  }

  backJump = true;
  navigate(HOME);
}

function resolve(): void {
  const raw = decodeURIComponent(location.hash.slice(1)) || HOME;

  const mark = raw.indexOf('?');
  const path = mark >= 0 ? raw.slice(0, mark) : raw;
  const query = new URLSearchParams(mark >= 0 ? raw.slice(mark + 1) : '');
  const full = query.toString() ? `${path}?${query.toString()}` : path;

  if (full === current) return;

  const matched = routes.find((r) => r.regex.test(path));
  if (!matched) {
    // 地址敲错了就回首页；首页本身没注册就老实待着，避免死循环
    if (path !== HOME && routes.some((r) => r.pattern === HOME)) navigate(HOME);
    return;
  }

  const params: Record<string, string> = {};
  const result = matched.regex.exec(path);
  matched.keys.forEach((key, index) => {
    const value = result?.[index + 1];
    if (value !== undefined) params[key] = value;
  });

  /* 维护来路栈。落在栈里已有的某一页 = 用户按了后退，把栈截到那一页之前；
     否则是往前走，把刚才那一页压进去。首屏加载时 current 还是空串，不算来路。
     back() 自己发起的那一跳不算「往前走」—— 否则再点一次返回会原地打转。 */
  if (current && !backJump) {
    const backTo = trail.lastIndexOf(full);
    if (backTo >= 0) {
      trail.length = backTo;
    } else {
      trail.push(current);
      if (trail.length > TRAIL_LIMIT) trail.shift();
    }
  }
  backJump = false;

  // 先拆掉上一页，再搭新页 —— 顺序反了会清掉新页刚建立的东西
  cleanup?.();
  cleanup = null;
  current = full;

  const returned = matched.handler({ params, query, path });
  if (typeof returned === 'function') {
    cleanup = returned;
  } else if (returned instanceof Promise) {
    returned.then((res) => {
      if (typeof res === 'function' && current === full) {
        cleanup = res;
      }
    }).catch(() => {});
  }
}

export function startRouter(): void {
  addEventListener('hashchange', resolve);
  resolve();
}
