import type { ApiProtocol } from './types';
import type { SiteType } from './api-types';
import { normalizeBaseUrl } from './api-catalog';
import type { SiteDraft } from './api-paste';
/* ==========================================================================
   常见接口预设（「手动添加」的补充：少打一次地址，少猜一次类型）

   规矩：
     - 纯数据 + 纯函数。这个文件不许 import 任何 ai/ 里的东西，也不发请求
     - 预设只预填「名字 / 地址 / 类型 / 协议」，**绝不预填 Key**
     - 地址必须能被 normalizeBaseUrl 原样放行：有些家的路径不是以 /v1 结尾，
       被补成 /v1 就直接调不通了（测试里有逐条校验）
     - 声明的协议必须和 inferProtocol 的判断一致，否则建出来的站点协议是错的
       （siteFromCard 在新建站点时用的是 inferProtocol，不是草稿里的 protocol）
   ========================================================================== */
export interface ApiPreset {
  /** 稳定的 id，界面靠它找回预设。名字可以改，id 改了就相当于换了一条预设 */
  id: string;
  name: string;
  url: string;
  protocol: ApiProtocol;
  siteType: SiteType;
  /** 这条要提前告诉用户的话，会显示在确认卡上（空串 = 没什么要说的） */
  note: string;
}
export interface PresetGroup {
  label: string;
  items: ApiPreset[];
}
/**
 * 分三组，正好对应三种「要操心的事」：
 *   官方直连 —— 只差一个 Key
 *   聚合平台 —— 一个 Key 通吃多家模型
 *   原生协议 —— 格式和 OpenAI 不一样，得知道现在能不能用
 */
export const PRESET_GROUPS: PresetGroup[] = [
  {
    label: '文本对话 · 官方直连',
    items: [
      {
        id: 'openai',
        name: 'OpenAI',
        url: 'https://api.openai.com/v1',
        protocol: 'openai',
        siteType: 'official',
        note: '',
      },
      {
        id: 'deepseek',
        name: 'DeepSeek',
        url: 'https://api.deepseek.com/v1',
        protocol: 'openai',
        siteType: 'official',
        note: '',
      },
      {
        id: 'qwen',
        name: '通义千问',
        url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        protocol: 'openai',
        siteType: 'official',
        note: '走的是阿里云的「兼容模式」路径，别把 compatible-mode 删掉',
      },
      {
        id: 'glm',
        name: '智谱 GLM',
        url: 'https://open.bigmodel.cn/api/paas/v4',
        protocol: 'openai',
        siteType: 'official',
        note: '',
      },
      {
        id: 'kimi',
        name: 'Kimi（Moonshot）',
        url: 'https://api.moonshot.cn/v1',
        protocol: 'openai',
        siteType: 'official',
        note: '',
      },
      {
        id: 'doubao',
        name: '豆包（火山方舟）',
        url: 'https://ark.cn-beijing.volces.com/api/v3',
        protocol: 'openai',
        siteType: 'official',
        note: '豆包要填「接入点 ID」当模型名，不是 doubao-xxx',
      },
    ],
  },
  {
    label: '聚合平台 · 一个 Key 通吃',
    items: [
      {
        id: 'openrouter',
        name: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1',
        protocol: 'openai',
        siteType: 'aggregator',
        note: '',
      },
      {
        id: 'siliconflow',
        name: '硅基流动',
        url: 'https://api.siliconflow.cn/v1',
        protocol: 'openai',
        siteType: 'aggregator',
        note: '',
      },
    ],
  },
  {
    label: '图像与语音 · 原生协议',
    items: [
      {
        id: 'novelai',
        name: 'NovelAI',
        url: 'https://api.novelai.net',
        protocol: 'novelai',
        siteType: 'official',
        note: 'NovelAI 是原生协议，和 OpenAI 格式不一样；这一版还没接上它的调用，先把站点建好备用。',
      },
      {
        id: 'elevenlabs',
        name: 'ElevenLabs',
        url: 'https://api.elevenlabs.io',
        protocol: 'elevenlabs',
        siteType: 'official',
        note: 'ElevenLabs 是原生协议，这一版还没接上它的调用，先把站点建好备用。',
      },
      {
        id: 'fishaudio',
        name: 'FishAudio',
        url: 'https://api.fish.audio',
        protocol: 'fishaudio',
        siteType: 'official',
        note: 'FishAudio 是原生协议，这一版还没接上它的调用，先把站点建好备用。',
      },
    ],
  },
];
/** 按 id 找预设。找不到返回 undefined，界面据此当没点过 */
export function presetById(id: string): ApiPreset | undefined {
  for (const group of PRESET_GROUPS) {
    const hit = group.items.find((item) => item.id === id);
    if (hit) return hit;
  }
  return undefined;
}
/**
 * 把一条预设变成确认卡用的草稿。
 * Key 一定是空的，并且把「缺 Key」标出来 —— 预设不替用户保管密钥，
 * 也不能让人以为点了预设就能直接聊天。
 */
export function presetToDraft(preset: ApiPreset): SiteDraft {
  const { url, note } = normalizeBaseUrl(preset.url, preset.protocol);
  const notes: string[] = [];
  if (note) notes.push(note);
  if (preset.note) notes.push(preset.note);
  return {
    name: preset.name,
    url,
    keys: [],
    siteType: preset.siteType,
    protocol: preset.protocol,
    notes,
    uncertain: { name: false, url: false, keys: true },
  };
}
