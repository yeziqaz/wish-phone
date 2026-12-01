import './api.css';
import { bindOnce, esc } from '../../core/dom';
import { deleteMcpServer, listMcpServers, newId, putMcpServer } from '../../core/db';
import type { McpServer } from '../../core/api-types';
import { mcpStream } from '../../ai/client';
import { ApiError } from '../../ai/errors';

/* ==========================================================================
   MCP Tab（远程 MCP 服务管理）

   支持 SSE 与 Streamable HTTP 两种远程传输协议，只做浏览器端直连，
   Bearer Token 仅通过 client.ts 放入 Authorization 头（credentials: 'omit'）。
   ========================================================================== */

interface McpDraft {
  name: string;
  url: string;
  transport: 'sse' | 'streamable-http';
  authType: 'none' | 'bearer';
  token: string;
  enabled: boolean;
}

function emptyDraft(): McpDraft {
  return {
    name: '',
    url: '',
    transport: 'streamable-http',
    authType: 'none',
    token: '',
    enabled: true,
  };
}

function draftFromServer(server: McpServer): McpDraft {
  return {
    name: server.name,
    url: server.url,
    transport: server.transport,
    authType: server.auth?.type === 'bearer' ? 'bearer' : 'none',
    token: server.auth?.token ?? '',
    enabled: server.enabled,
  };
}

function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function mountMcpView(host: HTMLElement): Promise<void> {
  let servers: McpServer[] = await listMcpServers();
  let editingId: string | null = null;
  let draft: McpDraft | null = null;
  let testingId: string | null = null;
  let notice: { text: string; tone: 'ok' | 'bad' } | null = null;

  function editorHTML(): string {
    if (editingId === null || !draft) return '';
    return `
      <section class="api-section">
        <h3 class="api-section__title">${editingId === '__new__' ? '添加 MCP 服务' : '编辑 MCP 服务'}</h3>

        <label class="field">
          <span class="field__label">名称</span>
          <input class="input" type="text" placeholder="例如：高德地图 / 文件检索"
                 data-mcp-field="name" value="${esc(draft.name)}" />
        </label>

        <label class="field">
          <span class="field__label">服务地址</span>
          <input class="input" type="url" placeholder="https://example.com/mcp"
                 data-mcp-field="url" value="${esc(draft.url)}" />
          <span class="field__hint">需要服务端允许浏览器跨域（CORS）。</span>
        </label>

        <div class="field">
          <span class="field__label">传输方式</span>
          <div class="api-mode" role="radiogroup" aria-label="MCP 传输方式">
            <button type="button" role="radio" data-mcp-transport="streamable-http"
                    aria-checked="${draft.transport === 'streamable-http'}"
                    class="${draft.transport === 'streamable-http' ? 'is-on' : ''}">Streamable HTTP</button>
            <button type="button" role="radio" data-mcp-transport="sse"
                    aria-checked="${draft.transport === 'sse'}"
                    class="${draft.transport === 'sse' ? 'is-on' : ''}">SSE</button>
          </div>
        </div>

        <div class="field">
          <span class="field__label">鉴权方式</span>
          <div class="api-mode" role="radiogroup" aria-label="MCP 鉴权方式">
            <button type="button" role="radio" data-mcp-auth="none"
                    aria-checked="${draft.authType === 'none'}"
                    class="${draft.authType === 'none' ? 'is-on' : ''}">无需鉴权</button>
            <button type="button" role="radio" data-mcp-auth="bearer"
                    aria-checked="${draft.authType === 'bearer'}"
                    class="${draft.authType === 'bearer' ? 'is-on' : ''}">Bearer Token</button>
          </div>
        </div>

        ${
          draft.authType === 'bearer'
            ? `<label class="field">
                 <span class="field__label">Token</span>
                 <input class="input" type="password" autocomplete="off"
                        placeholder="只通过 Authorization 头发送，不进地址与日志"
                        data-mcp-field="token" value="${esc(draft.token)}" />
               </label>`
            : ''
        }

        <div class="api-key">
          <button class="btn btn--primary btn--sm jelly" type="button" data-mcp-save>保存</button>
          <button class="btn btn--ghost btn--sm jelly" type="button" data-mcp-cancel>取消</button>
        </div>
      </section>`;
  }

  function cardHTML(server: McpServer): string {
    const dotClass = server.lastTest ? (server.lastTest.ok ? 'is-ok' : 'is-bad') : '';
    const transportLabel = server.transport === 'sse' ? 'SSE' : 'Streamable HTTP';
    const testing = testingId === server.id;

    return `
      <section class="api-section" data-mcp-id="${esc(server.id)}">
        <div class="api-site-card__head">
          <div class="api-site__main">
            <span class="api-site__name">
              <span class="api-site__dot ${dotClass}" style="display:inline-block;margin-right:6px"></span>
              ${esc(server.name)}
            </span>
            <span class="api-site__meta">${transportLabel} · ${server.enabled ? '已启用' : '已停用'}</span>
            <span class="api-site__note">${esc(server.url)}</span>
          </div>
          <button class="btn btn--ghost btn--sm jelly" type="button"
                  data-mcp-toggle="${esc(server.id)}"
                  aria-pressed="${server.enabled}">
            ${server.enabled ? '停用' : '启用'}
          </button>
        </div>

        ${
          server.lastTest
            ? `<p class="field__hint">${esc(server.lastTest.message)}</p>`
            : ''
        }

        <div class="api-key">
          <button class="btn btn--ghost btn--sm jelly" type="button"
                  data-mcp-test="${esc(server.id)}" ${testing ? 'disabled' : ''}>
            ${testing ? '测试中…' : '测试连接'}
          </button>
          <button class="btn btn--ghost btn--sm jelly" type="button"
                  data-mcp-edit="${esc(server.id)}">编辑</button>
          <button class="btn btn--ghost btn--sm jelly" type="button"
                  data-mcp-del="${esc(server.id)}">删除</button>
        </div>
      </section>`;
  }

  function render(): void {
    const listHTML =
      servers.length === 0 && editingId === null
        ? `<div class="empty">
             <p class="empty__title">还没有配置 MCP 服务</p>
             <p class="empty__hint">点上方「添加 MCP 服务」填入 SSE 或 Streamable HTTP 地址即可测试连接。</p>
           </div>`
        : servers.map(cardHTML).join('');

    host.innerHTML = `
      <section class="api-section">
        <div class="api-site-card__head">
          <div class="api-site__main">
            <h3 class="api-section__title">MCP 远程服务</h3>
            <p class="field__hint">用于连接外部工具服务（SSE / Streamable HTTP）。</p>
          </div>
          <button class="btn btn--primary btn--sm jelly" type="button" data-mcp-add>添加服务</button>
        </div>
        ${
          notice
            ? `<p class="field__note ${notice.tone === 'bad' ? 'is-bad' : ''}">${esc(notice.text)}</p>`
            : ''
        }
      </section>
      ${editorHTML()}
      ${listHTML}`;
  }

  async function saveDraft(): Promise<void> {
    if (!draft || editingId === null) return;
    const name = draft.name.trim();
    const url = draft.url.trim();
    if (!name) {
      notice = { text: '请先填写服务名称。', tone: 'bad' };
      render();
      return;
    }
    if (!isHttpUrl(url)) {
      notice = { text: '服务地址请填写完整的 http:// 或 https:// 地址。', tone: 'bad' };
      render();
      return;
    }
    if (draft.authType === 'bearer' && !draft.token.trim()) {
      notice = { text: '选择 Bearer Token 时请填写 Token。', tone: 'bad' };
      render();
      return;
    }

    const now = Date.now();
    const existing = editingId === '__new__' ? undefined : servers.find((s) => s.id === editingId);
    const server: McpServer = {
      id: existing?.id ?? newId(),
      name,
      transport: draft.transport,
      url,
      auth:
        draft.authType === 'bearer'
          ? { type: 'bearer', token: draft.token.trim() }
          : { type: 'none' },
      enabled: draft.enabled,
      lastTest: existing?.lastTest ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await putMcpServer(server);
    servers = await listMcpServers();
    editingId = null;
    draft = null;
    notice = { text: `已保存「${server.name}」`, tone: 'ok' };
    render();
  }

  async function runTest(server: McpServer): Promise<void> {
    testingId = server.id;
    notice = null;
    render();

    const apiKey = server.auth?.type === 'bearer' ? server.auth.token : undefined;
    try {
      const res =
        server.transport === 'streamable-http'
          ? await mcpStream({
              url: server.url,
              method: 'POST',
              apiKey,
              timeoutMs: 12_000,
              body: {
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                  protocolVersion: '2024-11-05',
                  capabilities: {},
                  clientInfo: { name: 'wish-phone', version: '0.1.0' },
                },
              },
            })
          : await mcpStream({
              url: server.url,
              method: 'GET',
              apiKey,
              timeoutMs: 10_000,
              onEvent: () => false,
            });

      const detail =
        res.events.length > 0
          ? `连接成功（收到 ${res.events.length} 条 SSE 事件）`
          : res.json !== undefined
            ? '连接成功（已收到 JSON 响应）'
            : '连接成功（HTTP 响应正常）';

      const updated: McpServer = {
        ...server,
        lastTest: { ok: true, at: Date.now(), message: detail },
        updatedAt: Date.now(),
      };
      await putMcpServer(updated);
      servers = await listMcpServers();
      notice = { text: `${server.name}：${detail}`, tone: 'ok' };
    } catch (error) {
      const msg = error instanceof ApiError ? error.info.detail : '连接失败，请检查地址与跨域设置。';
      const updated: McpServer = {
        ...server,
        lastTest: { ok: false, at: Date.now(), message: msg },
        updatedAt: Date.now(),
      };
      await putMcpServer(updated);
      servers = await listMcpServers();
      notice = { text: `${server.name}：${msg}`, tone: 'bad' };
    } finally {
      testingId = null;
      render();
    }
  }

  bindOnce(host, 'mcp-input', 'input', (event) => {
    if (!draft) return;
    const input = (event.target as HTMLElement).closest<HTMLInputElement>('[data-mcp-field]');
    if (!input) return;
    const key = input.dataset.mcpField;
    if (key === 'name') draft.name = input.value;
    else if (key === 'url') draft.url = input.value;
    else if (key === 'token') draft.token = input.value;
  });

  bindOnce(host, 'mcp-click', 'click', (event) => {
    const target = event.target as HTMLElement;

    if (target.closest('[data-mcp-add]')) {
      editingId = '__new__';
      draft = emptyDraft();
      notice = null;
      render();
      return;
    }

    if (target.closest('[data-mcp-cancel]')) {
      editingId = null;
      draft = null;
      notice = null;
      render();
      return;
    }

    if (target.closest('[data-mcp-save]')) {
      void saveDraft();
      return;
    }

    const transportBtn = target.closest<HTMLElement>('[data-mcp-transport]');
    if (transportBtn && draft) {
      draft.transport = transportBtn.dataset.mcpTransport === 'sse' ? 'sse' : 'streamable-http';
      render();
      return;
    }

    const authBtn = target.closest<HTMLElement>('[data-mcp-auth]');
    if (authBtn && draft) {
      draft.authType = authBtn.dataset.mcpAuth === 'bearer' ? 'bearer' : 'none';
      render();
      return;
    }

    const editBtn = target.closest<HTMLElement>('[data-mcp-edit]');
    if (editBtn) {
      const server = servers.find((s) => s.id === editBtn.dataset.mcpEdit);
      if (!server) return;
      editingId = server.id;
      draft = draftFromServer(server);
      notice = null;
      render();
      return;
    }

    const toggleBtn = target.closest<HTMLElement>('[data-mcp-toggle]');
    if (toggleBtn) {
      const server = servers.find((s) => s.id === toggleBtn.dataset.mcpToggle);
      if (!server) return;
      void (async () => {
        await putMcpServer({ ...server, enabled: !server.enabled, updatedAt: Date.now() });
        servers = await listMcpServers();
        render();
      })();
      return;
    }

    const testBtn = target.closest<HTMLElement>('[data-mcp-test]');
    if (testBtn) {
      const server = servers.find((s) => s.id === testBtn.dataset.mcpTest);
      if (!server || testingId) return;
      void runTest(server);
      return;
    }

    const delBtn = target.closest<HTMLElement>('[data-mcp-del]');
    if (delBtn) {
      const id = delBtn.dataset.mcpDel;
      const server = servers.find((s) => s.id === id);
      if (!id || !server) return;
      void (async () => {
        await deleteMcpServer(id);
        servers = await listMcpServers();
        if (editingId === id) {
          editingId = null;
          draft = null;
        }
        notice = { text: `已删除「${server.name}」`, tone: 'ok' };
        render();
      })();
    }
  });

  render();
}
