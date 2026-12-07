export const sizes = ['4×2','2×2','2×1','1×1'] as const;
type Size = typeof sizes[number];
const sheet = './assets/beauty/wallpaper-flowers.jpg';
export interface Widget { id: string; name: string; size: Size; kind: string; source: string; crop: [number,number,number,number] }
export const widgets: Widget[] = [
  { id: 'dot-weather', name: '波点天气', size: '4×2', kind: '天气时钟', source: sheet, crop: [50, 203, 350, 257] },
  { id: 'weekday-note', name: '星期心语', size: '4×2', kind: '数字时钟', source: sheet, crop: [429, 203, 366, 257] },
  { id: 'twin-clock', name: '双时钟', size: '4×2', kind: '双时钟', source: sheet, crop: [823, 203, 432, 257] },
  { id: 'heart-dial', name: '心尖表盘', size: '2×2', kind: '指针时钟', source: sheet, crop: [50, 550, 251, 253] },
  { id: 'split-calendar', name: '分栏日历', size: '2×2', kind: '日历时钟', source: sheet, crop: [359, 550, 250, 253] },
  { id: 'bow-note', name: '蝴蝶结便笺', size: '2×2', kind: '数字时钟', source: sheet, crop: [673, 550, 253, 253] },
  { id: 'grey-rabbit', name: '月灰小兔', size: '2×2', kind: '数字时钟', source: sheet, crop: [990, 550, 250, 253] },
  { id: 'bow-calendar', name: '蝴蝶结日历', size: '2×1', kind: '日历时钟', source: sheet, crop: [50, 873, 251, 116] },
  { id: 'pink-twins', name: '粉盘双钟', size: '2×1', kind: '双时钟', source: sheet, crop: [359, 873, 250, 116] },
  { id: 'weekday-heart', name: '星期爱心', size: '2×1', kind: '数字时钟', source: sheet, crop: [674, 873, 252, 116] },
  { id: 'sketch-twins', name: '简笔双钟', size: '2×1', kind: '双时钟', source: sheet, crop: [990, 873, 250, 116] },
  { id: 'tick-dial', name: '点刻表盘', size: '1×1', kind: '指针时钟', source: sheet, crop: [65, 1058, 116, 116] },
  { id: 'heart-digital', name: '心语数字', size: '1×1', kind: '数字时钟', source: sheet, crop: [274, 1058, 119, 116] },
  { id: 'ring-digital', name: '环点数字', size: '1×1', kind: '数字时钟', source: sheet, crop: [484, 1058, 116, 116] },
  { id: 'pink-heart', name: '粉色爱心', size: '1×1', kind: '装饰', source: sheet, crop: [692, 1058, 121, 116] },
  { id: 'little-bear', name: '小熊线稿', size: '1×1', kind: '装饰', source: sheet, crop: [904, 1058, 119, 116] },
  { id: 'ribbon', name: '丝带结', size: '1×1', kind: '装饰', source: sheet, crop: [1113, 1058, 120, 116] },
];
