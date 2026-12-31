// One event delegate per grid. Pixel geometry is in client coordinates throughout.
// Each visible cell owns its handle. Capturing on the scroll host keeps a fill alive
// even when virtualization unmounts the row where the drag began.
import {box,extend} from './sheet-fill.mjs';

export const cellFrom=node=>node?.closest?.('[data-sr][data-sc]');
const point=cell=>({r:Number(cell.dataset.sr),c:Number(cell.dataset.sc)});
const same=(a,b)=>a?.r===b.r&&a?.c===b.c;
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const stop=e=>{if(e.cancelable)e.preventDefault();e.stopPropagation()};

export function scrollChain(host){
  const chain=[];
  for(let el=host;el&&el!==document.documentElement;el=el.parentElement){
    const style=getComputedStyle(el);
    const x=style.overflowX,y=style.overflowY;
    if(el===host||x!=='visible'||y!=='visible')chain.push({el,x,y});
    if(style.position==='fixed')return chain;
  }
  chain.push({el:document.scrollingElement,x:'auto',y:'auto'});
  return chain;
}
export function gridView(host,chain){
  const v=window.visualViewport;
  let left=v?.offsetLeft||0,top=v?.offsetTop||0;
  let right=left+(v?.width||innerWidth),bottom=top+(v?.height||innerHeight);
  for(const {el,x,y} of chain){
    if(el===document.scrollingElement)continue;
    const rect=el.getBoundingClientRect();
    if(x!=='visible'){
      left=Math.max(left,rect.left+el.clientLeft);
      right=Math.min(right,rect.left+el.clientLeft+el.clientWidth);
    }
    if(y!=='visible'){
      top=Math.max(top,rect.top+el.clientTop);
      bottom=Math.min(bottom,rect.top+el.clientTop+el.clientHeight);
    }
  }
  // Sticky column headers and row selectors aren't selectable cells.
  const head=host.querySelector('thead th')?.getBoundingClientRect();
  if(head&&head.top<=top+3)top=Math.max(top,head.bottom);
  const index=host.querySelector('tbody th');
  if(index&&getComputedStyle(index).position==='sticky'){
    const r=index.getBoundingClientRect();
    if(r.left<=left+3&&r.right>left)left=r.right;
    else if(r.right>=right-3&&r.left<right)right=r.left;
  }
  return {left,top,right,bottom};
}
function speed(coord,min,max){
  const zone=Math.min(36,(max-min)/4);
  const edge=coord-min<zone?coord-min:max-coord;
  if(edge>=zone)return 0;
  const step=clamp(2+(zone-edge)*.43,2,23);
  return coord-min<zone?-step:step;
}
function scrollEdge(chain,axis,amount){
  if(!amount)return false;
  const field=axis==='x'?'scrollLeft':'scrollTop';
  for(const layer of chain){
    if(!['auto','scroll','overlay'].includes(layer[axis]))continue;
    const {el}=layer,old=el[field];
    // Physical deltas work for positive LTR and negative RTL scrollLeft.
    el.scrollBy({[axis==='x'?'left':'top']:amount,behavior:'instant'});
    if(old!==el[field])return true;
  }
  return false;
}
function locate(host,x,y,view){
  const {left,right,top,bottom}=view;
  if(right-left<6||bottom-top<6)return;
  const cx=clamp(x,left+3,right-3),cy=clamp(y,top+3,bottom-3);
  const cell=cellFrom(document.elementFromPoint(cx,cy));
  if(cell&&host.contains(cell))return cell;
  // The long-press menu can still be in the hit stack for the frame when
  // React removes it. Resolve the exact cell underneath before edge fallback.
  for(const node of document.elementsFromPoint(cx,cy)){
    const below=cellFrom(node);
    if(below&&host.contains(below))return below;
  }
  // A sticky index, toolbar, scrollbar or a border may be the top hit.
  // Look inward from that edge rather than losing the selection.
  const dx=cx<(left+right)/2?1:-1,dy=cy<(top+bottom)/2?1:-1;
  for(const step of [8,26,54,88]){
    for(const [ox,oy] of [[0,step],[step,0],[step,step]]){
      const c=cellFrom(document.elementFromPoint(cx+dx*ox,cy+dy*oy));
      if(c&&host.contains(c))return c;
    }
  }
}
export function bindGestures(host,opts,ghost,fill,openFallback,closeFallback){
  let drag=null,frame=0,arm=0,menuTimer=0,blockUntil=0,synthetic;
  function closeMenu(){
    if(!drag?.menu)return;
    drag.menu=false;
    opts.current.actions?.closeMenu?.();
    closeFallback();
  }
  function finish(cancel=false){
    clearTimeout(arm);clearTimeout(menuTimer);
    cancelAnimationFrame(frame);frame=0;
    const d=drag;
    if(d?.touchTarget){
      d.touchTarget.removeEventListener('touchmove',touchmove,true);
      d.touchTarget.removeEventListener('touchend',touchend,true);
      d.touchTarget.removeEventListener('touchcancel',touchend,true);
    }
    if(cancel)closeMenu();
    drag=null;
    if(!d?.started)return;
    if(ghost.current)ghost.current.hidden=true;
    if(d.pointer!=null&&host.hasPointerCapture(d.pointer))host.releasePointerCapture(d.pointer);
    document.documentElement.classList.remove('ec-sheet-drag');
    blockUntil=performance.now()+500;
    if(cancel||d.menu)return;
    if(d.kind==='fill'){
      if(d.dest)fill(d.source,d.dest);
      else opts.current.select(d.anchor,d.anchor);
    }
  }
  function track(scrolling=true){
    frame=0;
    const d=drag;if(!d?.started||!d.moved)return;
    const view=gridView(host,d.chain);
    const {x,y}=d,{left,right,top,bottom}=view;
    if(right<=left||bottom<=top)return;
    if(scrolling){
      const dx=scrollEdge(d.chain,'x',speed(x,left,right));
      const dy=scrollEdge(d.chain,'y',speed(y,top,bottom));
      if(dx||dy)frame=requestAnimationFrame(()=>track());
    }
    const cell=locate(host,x,y,view);
    if(!cell)return;
    const p=point(cell),o=opts.current;
    if(p.r<0||p.c<0||p.r>=o.rowCount||p.c>=o.colCount)return;
    if(d.kind==='range'){
      if(!same(d.last,p)){d.last=p;o.select(d.anchor,p)}
      return;
    }
    // Fills only preview a rectangle while moving. Commit the batch once at release.
    d.dest=extend(d.source,p,x-d.x0,y-d.y0);
    if(!ghost.current)return;
    if(!d.dest){ghost.current.hidden=true;return;}
    const {axis,end}=d.dest,area={...d.source};
    area[axis+(end<area[axis+'0']?'0':'1')]=end;
    const rect=(r,c)=>host.querySelector('[data-sr="'+r+'"][data-sc="'+c+'"]')?.getBoundingClientRect();
    const first=rect(area.r0,area.c0),last=rect(area.r1,area.c1),hit=cell.getBoundingClientRect();
    const l=Math.max(left,Math.min(first?.left??hit.left,last?.left??hit.left));
    const r=Math.min(right,Math.max(first?.right??hit.right,last?.right??hit.right));
    const u=Math.max(top,first?.top??top),b=Math.min(bottom,last?.bottom??bottom);
    Object.assign(ghost.current.style,{left:l+'px',top:u+'px',width:Math.max(0,r-l)+'px',height:Math.max(0,b-u)+'px'});
    ghost.current.hidden=false;
  }
  function move(x,y){
    const d=drag;if(!d)return;
    d.x=x;d.y=y;
    const distance=Math.hypot(x-d.x0,y-d.y0);
    if(!d.started){if(distance>9)finish(true);return;}
    if(!d.moved&&distance<4)return;
    d.moved=true;clearTimeout(menuTimer);closeMenu();
    if(!frame)frame=requestAnimationFrame(()=>track());
  }
  function release(x,y){
    if(Number.isFinite(x)&&Number.isFinite(y))move(x,y);
    cancelAnimationFrame(frame);track(false);finish();
  }
  function startFill(e){
    if(e.button!==0||!e.target.closest('.ec-sheet-grip'))return;
    stop(e);
    const o=opts.current,anchor=point(cellFrom(e.target));
    if(o.disabled||o.editing||!o.allowed(anchor))return;
    finish(true);
    const s=o.range;
    const source=s&&anchor.r>=s.r0&&anchor.r<=s.r1&&anchor.c>=s.c0&&anchor.c<=s.c1?s:box(anchor);
    const {clientX:x,clientY:y}=e;
    host.setPointerCapture(e.pointerId);
    drag={kind:'fill',anchor,pointer:e.pointerId,started:true,x,y,x0:x,y0:y,source,chain:scrollChain(host)};
    document.documentElement.classList.add('ec-sheet-drag');
    if(source!==s)o.select(anchor,anchor);
  }
  function hold(e){
    if(e.touches.length!==1){finish(true);return;}
    if(drag?.kind==='fill')return;
    const cell=cellFrom(e.target);
    if(!cell||e.target.closest('.ec-sheet-grip,button,a,[data-cell-editor],input[type=checkbox]')||opts.current.editing)return;
    finish(true);
    const anchor=point(cell),{clientX:x,clientY:y,identifier}=e.touches[0];
    const d=drag={kind:'range',anchor,last:anchor,x,y,x0:x,y0:y,identifier};
    // Touch events stay targeted at the original element, even after its row
    // leaves the virtual window. Keep listeners only for the lifetime of this touch.
    d.touchTarget=e.target;
    d.touchTarget.addEventListener('touchmove',touchmove,{capture:true,passive:false});
    d.touchTarget.addEventListener('touchend',touchend,true);
    d.touchTarget.addEventListener('touchcancel',touchend,true);
    const valid=()=>drag===d&&cell.isConnected&&same(point(cell),anchor)&&!opts.current.editing;
    arm=setTimeout(()=>{
      if(!valid())return finish(true);
      d.started=true;d.chain=scrollChain(host);
      document.documentElement.classList.add('ec-sheet-drag');
      window.getSelection()?.removeAllRanges();
      opts.current.select(anchor,anchor);
    },2000);
    menuTimer=setTimeout(()=>{
      if(!valid()||!d.started||d.moved)return;
      d.menu=true;
      // Only this deliberate 3s hold may open the same menu as a desktop right-click.
      // Keep the original touch stream alive until release, even over the portal.
      synthetic=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,view:window,button:2,clientX:d.x,clientY:d.y});
      if(cell.dispatchEvent(synthetic))openFallback(d.x,d.y);
      synthetic=null;
    },3000);
  }
  function touchmove(e){
    const d=drag;if(d?.kind!=='range')return;
    if(e.touches.length!==1)return finish(true);
    const p=e.touches[0];if(d.identifier!==p.identifier)return;
    if(d.started)stop(e);
    move(p.clientX,p.clientY);
  }
  function touchend(e){
    const d=drag;if(d?.kind!=='range')return;
    if(!d.started||e.type==='touchcancel')return finish(true);
    stop(e);
    const p=Array.from(e.changedTouches).find(t=>t.identifier===d.identifier);
    release(p?.clientX,p?.clientY);
  }
  function context(e){
    if(e===synthetic||!host.contains(e.target)||!cellFrom(e.target))return;
    if(drag||performance.now()<blockUntil||(e.pointerType==='touch'&&!opts.current.editing))stop(e);
  }
  const click=e=>{if(performance.now()<blockUntil&&host.contains(e.target)&&cellFrom(e.target))stop(e)};
  const pointermove=e=>{if(drag?.pointer===e.pointerId){stop(e);move(e.clientX,e.clientY)}};
  const pointerup=e=>{if(drag?.pointer===e.pointerId){stop(e);release(e.clientX,e.clientY)}};
  const abort=()=>finish(true);
  const lost=e=>{if(drag?.pointer===e.pointerId)abort()};
  const keydown=e=>{if(drag&&e.key==='Escape'){stop(e);abort()}};
  const events=[
    [host,'pointerdown',startFill],[host,'touchstart',hold,{passive:true,capture:true}],

    [window,'contextmenu',context],[window,'click',click],[window,'keydown',keydown],[window,'blur',abort,false],
    [window,'pointermove',pointermove],[window,'pointerup',pointerup],[window,'pointercancel',lost],[host,'lostpointercapture',lost]
  ];
  for(const [node,type,fn,options=true] of events)node.addEventListener(type,fn,options);
  return ()=>{
    for(const [node,type,fn,options=true] of events)node.removeEventListener(type,fn,options);
    abort();
  };
}
