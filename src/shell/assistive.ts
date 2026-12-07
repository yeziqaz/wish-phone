import { getSetting, setSetting } from '../core/db';
import { back, navigate } from '../core/router';
import './assistive.css';

export async function mountAssistive(): Promise<void> {
  const [enabled, saved] = await Promise.all([getSetting<boolean>('ball.enabled'), getSetting<{left:boolean;y:number}>('ball.anchor')]);
  let left = saved?.left === true, y = Number.isFinite(saved?.y) ? Math.max(0,Math.min(1,saved!.y)) : .7;
  const host = document.createElement('div'); host.className = 'assistive'; host.hidden = enabled === false;
  host.innerHTML = '<button class="assistive__ball" aria-label="悬浮球" aria-expanded="false"></button><div class="assistive__menu" hidden><button>返回</button><button>桌面</button></div>';
  document.body.append(host);
  const ball = host.querySelector('button')!, menu = host.querySelector('div')!;
  const open = (yes:boolean) => { menu.hidden = !yes; ball.setAttribute('aria-expanded', String(yes)); };
  let drag: {id:number;x:number;y:number;dx:number;dy:number;moved:boolean}|undefined;
  const bounds = () => {
    const v = visualViewport, top = (v?.offsetTop ?? 0) + 44;
    const foot = document.querySelector('.chat-bottom')?.getBoundingClientRect().top;
    const bottom = Math.min((v?.offsetTop ?? 0)+(v?.height ?? innerHeight),foot ?? Infinity);
    return {top, height:Math.max(1,bottom-top-52), width:Math.max(1,innerWidth-48)};
  };
  const place = (x:number, t:number) => {host.style.left=`${x}px`;host.style.top=`${t}px`;};
  const layout = () => { if(drag)return; const b=bounds();place(left?2:b.width,b.top+b.height*y);host.classList.toggle('at-left',left); };
  ball.onpointerdown=e=>{ if(!e.isPrimary || e.button!==0)return; const r=host.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false};ball.setPointerCapture(e.pointerId); };
  ball.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return; if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6)drag.moved=true;if(!drag.moved)return;open(false);const b=bounds();place(Math.max(2,Math.min(b.width,e.clientX-drag.dx)),Math.max(b.top,Math.min(b.top+b.height,e.clientY-drag.dy)));};
  ball.onpointerup=e=>{if(!drag||e.pointerId!==drag.id)return;const moved=drag.moved;drag=undefined;if(moved){const b=bounds(),r=host.getBoundingClientRect();left=r.left+22<innerWidth/2;y=Math.max(0,Math.min(1,(r.top-b.top)/b.height));void setSetting('ball.anchor',{left,y});}else open(menu.hidden === true); layout();};
  ball.onpointercancel=()=>{drag=undefined;layout();};ball.onclick=e=>{if(e.detail===0)open(menu.hidden === true);};
  menu.onclick=e=>{open(false);if(e.target===menu.firstElementChild){const btn=document.querySelector<HTMLButtonElement>('#app .topbar__back');if(btn)btn.click();else back();}else if(e.target===menu.lastElementChild)navigate('/desktop');};
  document.addEventListener('pointerdown',e=>{if(!host.contains(e.target as Node))open(false);});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){open(false);ball.focus();}});
  addEventListener('ball-enabled',e=>{host.hidden=!(e as CustomEvent<boolean>).detail;open(false);layout();});addEventListener('hashchange',()=>{open(false);layout();});
  addEventListener('resize',layout);visualViewport?.addEventListener('resize',layout);visualViewport?.addEventListener('scroll',layout);
  const ro=new ResizeObserver(layout); let observed:Element|null=null;
  new MutationObserver(()=>{const foot=document.querySelector('.chat-bottom');if(foot!==observed){ro.disconnect();if(foot)ro.observe(foot);observed=foot;layout();}}).observe(document.querySelector('#app')!,{childList:true,subtree:true});layout();
}
