import { icon } from '../ui/icons';
import { getSetting, setSetting } from '../core/db';
import { APPS, dockApps, gridApps } from './registry';
import { move, reconcile, type Zone } from './desktop-layout';
import './desktop.css';

const KEY = 'desktopLayout.v1';
export async function mountDesktop(root: HTMLElement) {
  root.innerHTML = `<div class="desktop"><div class="desktop__tools" hidden><span role="status">移动图标</span><button type="button">完成</button></div><main class="desktop__grid" data-zone="grid"></main><footer class="desktop__dock" data-zone="dock"></footer></div>`;
  const page = root.querySelector<HTMLElement>('.desktop')!;
  const tools = page.querySelector<HTMLElement>('.desktop__tools')!;
  const done = tools.querySelector('button')!;
  const hint = tools.querySelector('span')!;
  let layout = reconcile(await getSetting(KEY).catch(() => undefined), {
    grid: gridApps().map(a => a.id), dock: dockApps().map(a => a.id),
  });
  if (!page.isConnected) return;
  let editing = false;
  function draw() {
    for (const zone of ['grid','dock'] as const) {
      page.querySelector(`[data-zone="${zone}"]`)!.innerHTML = layout[zone].map(id => {
        const a = APPS.find(app => app.id === id)!;
        return `<button class="app jelly ${zone === 'dock' ? 'app--dock' : ''}" type="button" data-id="${id}" data-go="${a.route}" aria-label="${a.label}"><span class="app__icon">${icon(a.icon,24)}</span><span class="app__label">${a.label}</span></button>`;
      }).join('');
    }
  }
  draw();
  function edit(active: boolean) {
    editing = active;
    page.classList.toggle('is-editing', active);
    tools.hidden = !active;
    hint.textContent = '移动图标';
  }
  done.onclick = async () => {
    done.disabled = true;
    try { await setSetting(KEY, layout); edit(false); }
    catch { hint.textContent = '未能保存，请重试'; }
    finally { done.disabled = false; }
  };
  function place(id: string, zone: Zone, target?: string) {
    const next = move(layout, id, zone, target);
    hint.textContent = next === layout ? '常用栏最多放四个图标' : '移动图标';
    layout = next;
    draw();
  }
  page.oncontextmenu = e => e.preventDefault();
  page.onclick = e => { if (editing && (e.target as Element).closest('[data-id]')) e.stopPropagation(); };
  let pid: number | undefined, timer = 0, x = 0, y = 0;
  let source: HTMLElement | null = null, ghost: HTMLElement | null = null, target: HTMLElement | null = null;
  function clear() {
    clearTimeout(timer);
    if (pid !== undefined && page.hasPointerCapture(pid)) page.releasePointerCapture(pid);
    pid = undefined;
    source?.classList.remove('is-lifted'); target?.classList.remove('is-target'); ghost?.remove();
    source = ghost = target = null;
  }
  page.onpointerdown = e => {
    if (pid !== undefined || e.button !== 0 || done.disabled || tools.contains(e.target as Node)) return;
    pid = e.pointerId; x = e.clientX; y = e.clientY;
    source = (e.target as Element).closest('[data-id]');
    if (editing) page.setPointerCapture(pid);
    else timer = window.setTimeout(() => { if (page.isConnected && pid !== undefined) { edit(true); page.setPointerCapture(pid); } }, 470);
  };
  function hit(e: PointerEvent) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    return el && page.contains(el) ? el.closest<HTMLElement>('[data-id], [data-zone]') : null;
  }
  page.onpointermove = e => {
    if (pid !== e.pointerId || (!ghost && Math.hypot(e.clientX-x,e.clientY-y) < 7)) return;
    if (!editing) { clear(); return; }
    if (!source) return;
    if (!ghost) {
      ghost = source.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-go'); ghost.removeAttribute('data-id'); ghost.setAttribute('aria-hidden','true'); ghost.tabIndex = -1;
      ghost.classList.add('desktop__ghost'); page.append(ghost); source.classList.add('is-lifted');
    }
    ghost.style.left = `${e.clientX}px`; ghost.style.top = `${e.clientY}px`;
    target?.classList.remove('is-target'); target = hit(e); target?.classList.add('is-target');
  };
  page.onpointerup = e => {
    if (pid !== e.pointerId) return;
    const dest = hit(e), zone = dest?.closest<HTMLElement>('[data-zone]')?.dataset.zone;
    if (ghost && source?.dataset.id && (zone === 'dock' || zone === 'grid')) place(source.dataset.id, zone, dest?.dataset.id);
    clear();
  };
  page.onpointercancel = page.onlostpointercapture = e => { if (e.pointerId === pid && !page.hasPointerCapture(pid)) clear(); };
  page.onpointerleave = () => { if (!editing) clear(); };
  page.onkeydown = e => {
    const app = (e.target as Element).closest<HTMLElement>('[data-id]');
    if (!app || done.disabled) return;
    if (e.key === 'F2') { edit(true); return; }
    const id = app.dataset.id!, zone = app.closest<HTMLElement>('[data-zone]')!.dataset.zone as Zone;
    if (!editing || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') place(id, e.key === 'ArrowUp' ? 'grid' : 'dock');
    else {
      const neighbor = layout[zone][layout[zone].indexOf(id) + (e.key === 'ArrowLeft' ? -1 : 1)];
      if (neighbor) place(id, zone, neighbor);
    }
    page.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();
  };
}
