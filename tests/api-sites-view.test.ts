import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeSiteStats,
  filterAndSortSites,
  isCheckedInToday,
  localDateKey,
  maskSiteKey,
  siteHomeUrl,
} from '../src/core/api-sites-view.ts';
import type { Site } from '../src/core/api-types.ts';

function makeSite(overrides: Partial<Site> = {}): Site {
  return {
    id: 's1',
    name: '示例站点',
    url: 'https://api.example.com/v1',
    siteType: 'relay',
    protocol: 'openai',
    keys: [],
    keyMode: 'roundrobin',
    models: [],
    balance: null,
    links: [],
    note: '',
    limits: { rpm: 0, concurrency: 0, retry: 1, overflow: 'queue' },
    lastTest: null,
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

test('computeSiteStats：统计全部 / 正常 / 异常或未测数量', () => {
  const sites = [
    makeSite({ id: 'a', lastTest: { ok: true, at: 1, latencyMs: 120 } }),
    makeSite({ id: 'b', lastTest: { ok: false, at: 2, error: '401' } }),
    makeSite({ id: 'c', lastTest: null }),
  ];
  assert.deepEqual(computeSiteStats(sites), { total: 3, ok: 1, issue: 2 });
});

test('filterAndSortSites：置顶优先，其次按更新时间倒序', () => {
  const sites = [
    makeSite({ id: 'old-normal', updatedAt: 100 }),
    makeSite({ id: 'new-normal', updatedAt: 500 }),
    makeSite({ id: 'old-pinned', updatedAt: 50, pinned: true }),
    makeSite({ id: 'new-pinned', updatedAt: 300, pinned: true }),
  ];

  const sorted = filterAndSortSites(sites, { health: 'all', type: 'all', query: '' });
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['new-pinned', 'old-pinned', 'new-normal', 'old-normal'],
  );
});

test('filterAndSortSites：健康态 + 类型 + 关键词（含名称/URL/备注/模型）复合过滤', () => {
  const sites = [
    makeSite({
      id: 'official-ok',
      name: 'OpenAI 官方',
      url: 'https://api.openai.com/v1',
      siteType: 'official',
      lastTest: { ok: true, at: 1 },
      models: [
        {
          id: 'gpt-4o',
          name: 'GPT-4o',
          kinds: ['text'],
          series: 'gpt',
          enabled: true,
          source: 'api',
          manualEdited: { kinds: false, series: false, name: false },
        },
      ],
    }),
    makeSite({
      id: 'relay-bad',
      name: '中转一号',
      url: 'https://relay.demo.org/v1',
      siteType: 'relay',
      note: '备用 claude 节点',
      lastTest: { ok: false, at: 1, error: 'timeout' },
    }),
    makeSite({
      id: 'agg-untested',
      name: 'OpenRouter',
      url: 'https://openrouter.ai/api/v1',
      siteType: 'aggregator',
      lastTest: null,
    }),
  ];

  assert.deepEqual(
    filterAndSortSites(sites, { health: 'ok', type: 'all', query: '' }).map((s) => s.id),
    ['official-ok'],
  );
  assert.deepEqual(
    filterAndSortSites(sites, { health: 'issue', type: 'all', query: '' }).map((s) => s.id),
    ['relay-bad', 'agg-untested'],
  );
  assert.deepEqual(
    filterAndSortSites(sites, { health: 'all', type: 'aggregator', query: '' }).map((s) => s.id),
    ['agg-untested'],
  );
  assert.deepEqual(
    filterAndSortSites(sites, { health: 'all', type: 'all', query: 'gpt-4o' }).map((s) => s.id),
    ['official-ok'],
  );
  assert.deepEqual(
    filterAndSortSites(sites, { health: 'all', type: 'all', query: 'CLAUDE' }).map((s) => s.id),
    ['relay-bad'],
  );
});

test('localDateKey 与 isCheckedInToday：按本地日期精准判定今日打卡', () => {
  const d = new Date(2026, 10, 5, 8, 30, 0); // 2026-11-05
  assert.equal(localDateKey(d), '2026-11-05');

  const checked = makeSite({ checkIn: { enabled: true, lastDate: '2026-11-05' } });
  const yesterday = makeSite({ checkIn: { enabled: true, lastDate: '2026-11-04' } });
  const none = makeSite();

  assert.equal(isCheckedInToday(checked, '2026-11-05'), true);
  assert.equal(isCheckedInToday(yesterday, '2026-11-05'), false);
  assert.equal(isCheckedInToday(none, '2026-11-05'), false);
});

test('maskSiteKey：长 Key 露首 6 尾 4，中长露首 4，短 Key 全打码', () => {
  assert.equal(maskSiteKey('sk-1234567890abcdef9876'), 'sk-123****9876');
  assert.equal(maskSiteKey('sk-123456789'), 'sk-1****');
  assert.equal(maskSiteKey('short'), '****');
});

test('siteHomeUrl：优先用户配置的安全链接，否则退回 API 地址 origin，拒绝非法协议', () => {
  assert.equal(
    siteHomeUrl(
      makeSite({
        url: 'https://api.example.com/v1',
        links: [
          { label: '非法', url: 'javascript:alert(1)' },
          { label: '官网', url: 'https://console.example.com/billing' },
        ],
      }),
    ),
    'https://console.example.com/billing',
  );

  assert.equal(
    siteHomeUrl(makeSite({ url: 'https://api.example.com/v1/chat', links: [] })),
    'https://api.example.com',
  );

  assert.equal(
    siteHomeUrl(makeSite({ url: 'not-a-valid-url', links: [] })),
    null,
  );
});
