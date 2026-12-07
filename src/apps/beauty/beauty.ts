import { line } from '../../ui/icons';
import { HOME, back } from '../../core/router';
import { sizes, widgets, type Widget } from './catalog';
import './beauty.css';

const categories: [string,string][] = [ ['library','小组件'], ['themes','主题'], ['walls','壁纸'], ['icons','图标'], ['fonts','字体'] ];
const covers = [
  { page:'walls', name:'小猫午睡', file:'wallpaper-cat-meadow.jpg' },
  { page:'themes', name:'云朵星星', file:'wallpaper-clouds.jpg' },
  { page:'walls', name:'夏夜森林', file:'wallpaper-fox-night.jpg' },
];
const link = (page: string) => '#/beauty' + (page === 'home' ? '' : '/' + page);
const grid = (columns: number, content: string) => `<div class="bv-grid" style="--columns:${columns}">${content}</div>`;
function art(w: Widget) {
  return `<svg aria-hidden="true" width="${w.crop[2]}" height="${w.crop[3]}" viewBox="${w.crop.join(' ')}"><image href="${w.source}" width="1306" height="1204"/></svg>`;
}
function tile(w: Widget) {
  return `<a class="bv-tile" href="${link('widget/'+w.id)}">${art(w)}<span>${w.name}</span></a>`;
}
function cover(c: typeof covers[number], linked: boolean) {
  const inner = `<img src="./assets/beauty/${c.file}" alt=""><span>${c.name}</span>`;
  return linked ? `<a class="bv-tile" href="${link(c.page)}">${inner}</a>` : `<figure class="bv-tile">${inner}</figure>`;
}
function featured() {
  const pick = (id: string) => tile(widgets.find(w => w.id === id)!);
  return `<header><h2>时钟小组件</h2><a href="${link('library')}">${widgets.length} 款 ›</a></header>${grid(1,pick('twin-clock'))}${grid(3,['bow-note','grey-rabbit','little-bear'].map(pick).join(''))}<h2>壁纸与主题</h2>${grid(2,covers.slice(0,2).map(c=>cover(c,true)).join(''))}`;
}
function library() {
  return `<nav class="bv-sizes" aria-label="定位尺寸">${sizes.map((s,i)=>`<button data-jump="${i}">${s}</button>`).join('')}</nav>` + sizes.map((s,i)=>{
    const group = widgets.filter(w=>w.size===s);
    return `<section id="bv-group-${i}"><h2>${s} <small>${group.length} 款</small></h2>${grid([1,2,2,3][i] ?? 2, group.map(tile).join(''))}</section>`;
  }).join('');
}
function preview(w: Widget) {
  return `<div class="bv-hero">${art(w)}</div><h2>${w.name}</h2><p>占格 ${w.size} · ${w.kind}</p>`;
}
let libraryTop = 0;
let homeQuery = '';
export function mountBeauty(root: HTMLElement, page='home', id='') {
  const tab = ['home','categories','mine'].includes(page);
  const category = categories.find(c=>c[0]===page);
  let title = category?.[1] ?? '美化';
  let content: string;
  if (page==='home') {
    content = '<input type="search" aria-label="搜索美化内容" placeholder="搜索美化内容"><section data-results></section>';
  } else if (page==='categories') {
    title = '分类';
    content = categories.map(([key,name])=>`<a class="bv-row" href="${link(key ?? 'home')}">${name}<span>${key==='library'?widgets.length+' 款 ':''}›</span></a>`).join('');
  } else if (page==='mine') {
    title = '我的';
    content = ['我的收藏','我的搭配','本地素材'].map(n=>`<button class="bv-row" disabled>${n}</button>`).join('');
  } else if (page==='library') {
    title = '小组件库'; content = library();
  } else if (page==='detail') {
    title = '组件预览';
    const w = widgets.find(w=>w.id===id);
    content = w ? `<section data-preview>${preview(w)}</section><h2>同尺寸款式</h2>${grid(3,widgets.filter(x=>x.size===w.size).map(x=>`<button class="bv-tile" data-pick="${x.id}" aria-pressed="${x===w}">${art(x)}<span>${x.name}</span></button>`).join(''))}<button class="bv-action" disabled>添加到桌面</button>` : '<p>未找到组件</p>';
  } else {
    const found = covers.filter(c=>c.page===page);
    content = found.length ? grid(2,found.map(c=>cover(c,false)).join('')) : '<p>暂无内容</p>';
  }
  root.innerHTML = `<div class="bv"><header class="topbar"><button class="topbar__back jelly" type="button" ${tab ? `data-go="${HOME}"` : 'data-back'} aria-label="返回">${line('back', 22)}</button><h1 class="topbar__title">${title}</h1></header><main>${content}</main>${tab?`<nav class="bv-bottom" aria-label="美化导航">${[['home','首页'],['categories','分类'],['mine','我的']].map(([key,name])=>`<a href="${link(key ?? 'home')}" ${page===key?'aria-current="page"':''}>${name}</a>`).join('')}</nav>`:''}</div>`;
  const main = root.querySelector('main')!;
  const input = main.querySelector('input');
  if (input) {
    const filter = () => {
      const q = input.value.trim();
      const found = widgets.filter(w=>(w.name+w.kind+w.size+'小组件').includes(q)).map(tile).join('') + covers.filter(c=>(c.name+categories.find(k=>k[0]===c.page)?.[1]).includes(q)).map(c=>cover(c,true)).join('');
      main.querySelector('[data-results]')!.innerHTML = !q ? featured() : found ? grid(2,found) : '<p>没有找到相关内容</p>';
    };
    input.value = homeQuery; input.addEventListener('input', filter); filter();
  }
  if (page==='library') main.scrollTop = libraryTop;
  root.querySelector('[data-back]')?.addEventListener('click', back);
  main.addEventListener('click', event=>{
    const b = (event.target as Element).closest('button');
    if (!b) return;
    if (b.dataset.jump) main.querySelector(`#bv-group-${b.dataset.jump}`)?.scrollIntoView({block:'start'});
    const pick = widgets.find(w=>w.id===b.dataset.pick);
    if (pick) {
      main.querySelector('[data-preview]')!.innerHTML = preview(pick);
      main.querySelectorAll('[data-pick]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
    }
  });
  return () => {
    if (page==='library') libraryTop = location.hash.startsWith('#/beauty/widget/') ? main.scrollTop : 0;
    if (input) homeQuery = location.hash.startsWith('#/beauty/widget/') ? input.value : '';
  };
}
