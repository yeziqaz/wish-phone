/**
 * 图标：直接内联 SVG 源码，不引任何图标库。
 *
 * 为什么不用 Lucide / Phosphor 的包：
 *   它们要么动辄十几 MB（字体图标包只能全量加载），要么需要构建期转换。
 *   而我们一共就十几个图标 —— 直接写进源码最省事、最可控、零依赖。
 *   几何风格参考 Lucide（ISC 许可），但下面这些形状都是自己画的。
 *
 * 规则（见 design/STYLE.md）：
 *   桌面图标用【实心】→ icon()
 *   内页图标用【线性】→ line()
 */
export type IconName = 'character' | 'chat' | 'settings' | 'help' | 'toolbox';

const SOLID: Record<IconName, string> = {
  // 人形：圆头 + 半圆肩
  character: '<circle cx="12" cy="7.6" r="4.3"/><path d="M3.4 21.4a8.6 8.6 0 0 1 17.2 0z"/>',

  // 气泡：圆角矩形 + 左下角小尾巴（两个形状叠出来，比一条复杂路径好维护）
  chat:
    '<rect x="2.4" y="3" width="19.2" height="13.6" rx="3.4"/>' +
    '<path d="M6.2 15.4h5.4c0 3-2.1 5.1-5.4 5.1z"/>',

  // 滑块：两条横线 + 两个圆点。比齿轮好画，也更符合极简调性
  settings:
    '<rect x="2" y="5.4" width="20" height="2.6" rx="1.3"/>' +
    '<rect x="2" y="16" width="20" height="2.6" rx="1.3"/>' +
    '<circle cx="8.4" cy="6.7" r="3.3"/>' +
    '<circle cx="15.6" cy="17.3" r="3.3"/>',

  // 书：左页实心、右页半透明
  help:
    '<path d="M4 5.2A3.2 3.2 0 0 1 7.2 2H12v20H7.2A3.2 3.2 0 0 1 4 18.8z"/>' +
    '<path d="M13 2h3.8A3.2 3.2 0 0 1 20 5.2v13.6a3.2 3.2 0 0 1-3.2 3.2H13z" opacity=".4"/>',

  // 工具箱：手提工具箱实心轮廓
  toolbox:
    '<path d="M9 4a2 2 0 0 0-2 2v1H4.5A2.5 2.5 0 0 0 2 9.5v9A2.5 2.5 0 0 0 4.5 21h15a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 19.5 7H17V6a2 2 0 0 0-2-2H9zm0 3V6h6v1H9zm-4 5h14v2h-5v1.5h-4V14H5v-2z"/>',
};

export type LineIconName =
  | 'provider'
  | 'data'
  | 'statusbar'
  | 'chevron'
  | 'plus'
  | 'trash'
  | 'back'
  | 'wand'
  | 'check'
  | 'eye'
  | 'eyeOff'
  | 'zap'
  | 'world'
  | 'book'
  | 'pencil'
  | 'image'
  | 'import'
  | 'mic'
  | 'video'
  | 'chat'
  | 'character'
  | 'refresh'
  | 'more'
  | 'send'
  | 'sparkle'
  | 'moments'
  | 'contacts'
  | 'heart'
  | 'search'
  | 'pin'
  | 'copy'
  | 'external'
  | 'key';

const LINE: Record<LineIconName, string> = {
  // 云 + 一条底线：服务商
  provider: '<path d="M7 16h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 6.8 7.2 3.9 3.9 0 0 0 7 16z"/>',

  // 数据库：三层圆柱
  data:
    '<ellipse cx="12" cy="6" rx="7.5" ry="3"/>' +
    '<path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/>' +
    '<path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>',

  // 手机
  statusbar: '<rect x="5.5" y="2.5" width="13" height="19" rx="3"/><path d="M10 5.2h4"/>',

  chevron: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l1 12.2h9L17.5 7"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',

  // 魔棒：智能导入
  wand:
    '<path d="M3.5 20.5 13 11"/>' +
    '<path d="M15.5 3.5 16.6 6.4 19.5 7.5 16.6 8.6 15.5 11.5 14.4 8.6 11.5 7.5 14.4 6.4z"/>',

  check: '<path d="M5 12.5 10 17.5 19 7"/>',

  // 眼睛：显示 / 隐藏密钥
  eye:
    '<path d="M2.6 12.3a1 1 0 0 1 0-.6 10.4 10.4 0 0 1 18.8 0 1 1 0 0 1 0 .6 10.4 10.4 0 0 1-18.8 0z"/>' +
    '<circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="M10.7 5.1a10.4 10.4 0 0 1 10.7 6.6 1 1 0 0 1 0 .6 10.5 10.5 0 0 1-1.4 2.4"/>' +
    '<path d="M14 14.2a3 3 0 0 1-4.2-4.2"/>' +
    '<path d="M17.5 17.5a10.4 10.4 0 0 1-14.9-4.9 1 1 0 0 1 0-.6 10.5 10.5 0 0 1 4.3-4.9"/>' +
    '<path d="m3 3 18 18"/>',

  // 照片：画框 + 太阳 + 山
  image:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/>' +
    '<circle cx="9" cy="9.6" r="1.6"/>' +
    '<path d="M4.5 17.2l4.6-4.6a1.6 1.6 0 0 1 2.2 0l3.6 3.6"/>' +
    '<path d="M13.6 14.9l1.4-1.4a1.6 1.6 0 0 1 2.2 0l2 2"/>',

  // 气泡：文本
  chat:
    '<path d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H9l-4.5 3v-3H4.5A1.5 1.5 0 0 1 3 15.5V7a1.5 1.5 0 0 1 1.5-1.5z"/>',

  // 纸飞机：发送
  send:
    '<path d="M20.5 3.5 10.2 13.8"/>' +
    '<path d="M20.5 3.5 14 20.5l-3.9-7.1L3 9.5z"/>',

  // 刷新 / 重新生成
  refresh:
    '<path d="M3 12a9 9 0 0 1 15.3-6.4L21 8"/>' +
    '<path d="M21 3v5h-5"/>' +
    '<path d="M21 12a9 9 0 0 1-15.3 6.4L3 16"/>' +
    '<path d="M3 21v-5h5"/>',

  // 更多 / 三个点
  more:
    '<circle cx="12" cy="12" r="1.5"/>' +
    '<circle cx="19" cy="12" r="1.5"/>' +
    '<circle cx="5" cy="12" r="1.5"/>',

  // 人形：角色
  character:
    '<circle cx="12" cy="7.6" r="3.6"/>' +
    '<path d="M4.8 20.4a7.2 7.2 0 0 1 14.4 0"/>',

  // 麦克风：语音
  mic:
    '<rect x="9" y="3" width="6" height="11" rx="3"/>' +
    '<path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/>' +
    '<path d="M12 18v3"/>',

  // 摄像机：视频
  video:
    '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/>' +
    '<path d="m15.5 10.5 5-2.8v8.6l-5-2.8z"/>',

  // 导入：箭头进托盘
  import:
    '<path d="M12 3v12"/>' +
    '<path d="m7.5 10.5 4.5 4.5 4.5-4.5"/>' +
    '<path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17"/>',

  // 铅笔：编辑
  pencil:
    '<path d="M4 20l4.3-.9L19.6 7.8a2 2 0 0 0-2.8-2.8L5.4 16.3 4 20z"/>' +
    '<path d="M14.6 6.8l2.8 2.8"/>',

  // 地球：世界观
  world:
    '<circle cx="12" cy="12" r="8.5"/>' +
    '<path d="M3.5 12h17"/>' +
    '<path d="M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5S9.4 5.9 12 3.5z"/>',

  // 闪电：测试连接
  zap: '<path d="M4.4 14a1 1 0 0 1-.8-1.6l9.6-9.9a.5.5 0 0 1 .9.5l-1.9 5.9a1 1 0 0 0 .9 1.3h6.5a1 1 0 0 1 .8 1.6l-9.6 9.9a.5.5 0 0 1-.9-.5l1.9-5.9a1 1 0 0 0-.9-1.3z"/>',

  // 翻开的书：世界书
  book:
    '<path d="M3.5 5.2A2.2 2.2 0 0 1 5.7 3H11v17H5.7a2.2 2.2 0 0 0-2.2 2.2z"/>' +
    '<path d="M20.5 5.2A2.2 2.2 0 0 0 18.3 3H13v17h5.3a2.2 2.2 0 0 1 2.2 2.2z"/>',

  // 四角星：此刻（角色的动作与神态）
  sparkle:
    '<path d="M11.4 3.2c.5 3.7 2.5 5.7 6.2 6.2-3.7.5-5.7 2.5-6.2 6.2-.5-3.7-2.5-5.7-6.2-6.2 3.7-.5 5.7-2.5 6.2-6.2z"/>' +
    '<path d="M18 15.4c.2 1.5 1 2.3 2.5 2.5-1.5.2-2.3 1-2.5 2.5-.2-1.5-1-2.3-2.5-2.5 1.5-.2 2.3-1 2.5-2.5z"/>',

  // 朋友圈：一个圆 + 绕它几道弧，像「动态在转」
  moments:
    '<circle cx="12" cy="12" r="3.4"/>' +
    '<path d="M12 2.6v3.2M12 18.2v3.2M2.6 12h3.2M18.2 12h3.2"/>' +
    '<path d="M5.5 5.5l2.3 2.3M16.2 16.2l2.3 2.3M18.5 5.5l-2.3 2.3M7.8 16.2l-2.3 2.3"/>',

  // 爱心：点赞用。单条闭合路径，和其余图标的 1.7 描边同一套语言
  heart:
    '<path d="M12 20.1c-.3 0-6.9-4.2-6.9-9a3.9 3.9 0 0 1 6.9-2.6 3.9 3.9 0 0 1 6.9 2.6c0 4.8-6.6 9-6.9 9z"/>',

  // 联系人：两个人，前面实线后面虚线，表达「一摞人」
  contacts:
    '<circle cx="9" cy="8" r="3.4"/>' +
    '<path d="M2.8 19.6a6.2 6.2 0 0 1 12.4 0"/>' +
    '<path d="M16 5.2a3.4 3.4 0 0 1 0 6.6" opacity=".55"/>' +
    '<path d="M17.6 15.4a6.2 6.2 0 0 1 3.6 4.2" opacity=".55"/>',

  // 搜索：放大镜
  search:
    '<circle cx="11" cy="11" r="6.5"/>' +
    '<path d="m16 16 4.5 4.5"/>',

  // 图钉：置顶
  pin:
    '<path d="M12 17v5"/>' +
    '<path d="M8.5 4h7l-1 5.5 3 2.5v2H6.5v-2l3-2.5z"/>',

  // 复制：叠放的两张纸
  copy:
    '<rect x="9" y="9" width="11" height="11" rx="2"/>' +
    '<path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>',

  // 外链：方框 + 右上箭头
  external:
    '<path d="M14 4h6v6"/>' +
    '<path d="M10 14 20 4"/>' +
    '<path d="M19 13.5v4.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4.5"/>',

  // 钥匙：Key 凭据
  key:
    '<circle cx="8" cy="14" r="4"/>' +
    '<path d="m11 11 9-9"/>' +
    '<path d="m17 5 2.5 2.5"/>' +
    '<path d="m14.5 7.5 2 2"/>',
};

const LINE_ATTRS =
  'fill="none" stroke="currentColor" stroke-width="1.7" ' +
  'stroke-linecap="round" stroke-linejoin="round"';

/** 桌面用的实心图标 */
export function icon(name: IconName, size = 24): string {
  return (
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `fill="currentColor" aria-hidden="true" focusable="false">${SOLID[name]}</svg>`
  );
}

/** 内页用的线性图标 */
export function line(name: LineIconName, size = 20): string {
  return (
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `${LINE_ATTRS} aria-hidden="true" focusable="false">${LINE[name]}</svg>`
  );
}
