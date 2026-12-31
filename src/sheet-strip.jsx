import React,{useRef,useEffect,useLayoutEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {registerPlugin,Capacitor} from '@capacitor/core';
import {Undo2,Redo2,Search,Copy,ClipboardPaste,Scissors,ArrowDownToLine,ArrowUpToLine,Settings,ChevronDown,Check,ArrowUp,ArrowDown,MoveDown,MoveUp,SquareDashed,PenLine,Delete,X,Rows3} from 'lucide-react';
import {bounds,box,planFill} from './sheet-fill.mjs';
import {bindGestures,cellFrom} from './sheet-gestures.js';
import {placeBadge} from './sheet-badge.js';
import './sheet-strip.css';

const clipboard=registerPlugin('ECGridClipboard');
const native=()=>Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('ECGridClipboard');
const writeText=text=>native()?clipboard.write({text}):navigator.clipboard.writeText(text);
const readText=async()=>native()?(await clipboard.read()).text:navigator.clipboard.readText();

const find=(host,p)=>host&&p&&host.querySelector('[data-sr="'+p.r+'"][data-sc="'+p.c+'"]');
const inside=(p,opts)=>p&&p.r>=0&&p.c>=0&&p.r<opts.rowCount&&p.c<opts.colCount;
const same=(a,b)=>a?.r===b?.r&&a?.c===b?.c;

const normalize=range=>range&&({r:range.r1,c:range.c1});
const idAt=(o,p)=>o.identity?.(p)??p.r+':'+p.c;
const stop=e=>{e.preventDefault();e.stopPropagation()};
const asKey=(target,key,ctrlKey=false,shiftKey=false)=>target?.dispatchEvent(new KeyboardEvent('keydown',{
  key,code:key===' '?'Space':key.length===1?'Key'+key.toUpperCase():key,ctrlKey,shiftKey,bubbles:true,cancelable:true
}));

// The same static element is reused, with one delegated pointer listener per grid.
export const fillCorner=<span aria-hidden="true" className="ec-sheet-grip"/>;

export default function SheetStrip(props){
  const {host,t,editing,disabled,actions={},canUndo,canRedo}=props;
  const rawRange=bounds(props.range);
  const range=inside(normalize(rawRange),props)?rawRange:null;
  const focus=range&&inside(props.focus,props)?props.focus:normalize(range);
  const opts=useRef(),badge=useRef(),ghost=useRef(),menu=useRef(),bar=useRef();
  // Keep the two editing commands within thumb reach when the keyboard opens.
  useLayoutEffect(()=>{
    if(editing && matchMedia('(pointer:coarse)').matches && bar.current)bar.current.scrollLeft=0;
  },[!!editing]);
  const [options,setOptions]=useState(null),[popup,setPopup]=useState(null),[issue,setIssue]=useState('');
  const rtl=t('ar','en')==='ar';
  opts.current={...props,range,focus,rtl,options};
  const [context,setContext]=useState(null);
  function dismiss(){setOptions(null);setPopup(null);setContext(null)}
  function place(){
    const o=opts.current,active=o.options,node=badge.current;
    if(!node)return;
    if(!active||!o.range||o.editing||o.disabled||!inside(active.last,o)||idAt(o,active.last)!==active.id){
      node.hidden=true;return;
    }
    const el=o.host.current;
    placeBadge(node,el,find(el,active.last),active,o.rtl);
  }
  // Most grids render the scroll host after the strip, so its ref is attached
  // only after this component's first layout effect has run.
  useEffect(()=>{
    const el=host.current;if(!el)return;
    el.dataset.sheetDir=rtl?'rtl':'ltr';
    el.dataset.sheetBusy=String(!!(editing||disabled));
  },[host,rtl,!!editing,disabled]);
  useLayoutEffect(place,[host,range?.r0,range?.c0,range?.r1,range?.c1,options,!!editing,disabled,props.rowCount,props.colCount,rtl]);
  function fill(source,dest,allowed){
    const o=opts.current;
    if(o.disabled||o.editing||!source||!dest||!inside(normalize(source),o))return;
    const plan=planFill(source,dest,o.read,allowed||o.allowed,o.serializable);
    if(!plan)return;
    const id=idAt(o,plan.last);
    const ok=o.write(plan.cells,false);
    if(ok===false)return;
    const {r0,c0,r1,c1}=plan.range;
    o.select(plan.dir>0?{r:r0,c:c0}:{r:r1,c:c1},plan.dir>0?{r:r1,c:c1}:{r:r0,c:c0});
    // Never apply a series to a different row after a sort or filtering.
    if(plan.hasSeries)setOptions({...plan,id,mode:'cells',targets:plan.cells.map(p=>idAt(o,p)),remembered:ok!=='unchanged'});
    else dismiss();
    setPopup(null);
  }
  function switchMode(mode){
    const o=opts.current,plan=o.options;
    setPopup(null);
    if(!plan||o.disabled||o.editing||plan.mode===mode)return;
    if(plan.cells.some((p,i)=>!inside(p,o)||!o.allowed(p)||idAt(o,p)!==plan.targets[i]))return dismiss();
    const ok=o.write(plan[mode],plan.remembered);
    if(ok!==false)setOptions({...plan,mode,remembered:plan.remembered||ok!=='unchanged'});
  }
  function fillEdge(dir){
    const o=opts.current,r=o.range;
    if(!r)return;
    const single=r.r1===r.r0;
    const start=dir>0?r.r0-Number(single):r.r1+Number(single);
    if(start<0||start>=o.rowCount)return;
    fill({...r,r0:start,r1:start},{axis:'r',end:dir>0?r.r1:r.r0});
  }
  const dismissRef=useRef();
  dismissRef.current=()=>{
    if(options||popup||context)dismiss();
    if(issue)setIssue('');
  };
  useEffect(()=>{
    const el=host.current;if(!el)return;
    let frame=0;
    const layout=()=>{
      if(!opts.current.options||frame)return;
      frame=requestAnimationFrame(()=>{frame=0;place()});
    };
    const unbind=bindGestures(el,opts,ghost,fill,(x,y)=>setContext({
      top:Math.max(4,Math.min(innerHeight-160,y)),left:Math.max(4,Math.min(innerWidth-180,x))
    }),()=>setContext(null));
    const resizer=new ResizeObserver(layout);
    resizer.observe(el);
    const table=el.querySelector('table');if(table)resizer.observe(table);
    const away=e=>{if(!e.target.closest?.('.ec-sheet-affordance,.ec-sheet-menu'))dismissRef.current()};
    const keydown=e=>{
      if(e.key==='Escape'&&opts.current.options&&menu.current){stop(e);setPopup(null);badge.current?.focus();return;}
      if(!el.contains(e.target)||e.defaultPrevented)return;
      dismissRef.current();
      const o=opts.current;
      if(!e.isComposing&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!o.editing&&o.range&&
         (e.key==='Delete'||e.key==='Backspace')&&(cellFrom(e.target)||e.target===el||e.target.matches('table'))&&
         !e.target.closest('button,[data-cell-editor],[contenteditable=true]:not([data-cell-editing=false]),textarea:not([data-cell-editing=false]),select:not([data-cell-editing=false],[data-cell]),input:not([data-cell-editing=false],[data-cell])')){
        stop(e);
        if(!e.repeat&&!o.disabled)o.actions?.clear?.();
        return;
      }
      if(e.isComposing||e.altKey||o.editing||!o.range||e.target.closest('[contenteditable=true],input:not([data-cell-editing=false]),textarea:not([data-cell-editing=false]),select:not([data-cell-editing=false])'))return;
      if((e.ctrlKey||e.metaKey)&&e.code==='KeyA'){
        stop(e);o.select({r:0,c:0},{r:o.rowCount-1,c:o.colCount-1});return;
      }
      if(o.disabled)return;
      if((e.ctrlKey||e.metaKey)&&e.code==='KeyX'&&o.actions?.cut){
        stop(e);if(!e.repeat)bar.current.querySelector('[data-tool=cut]')?.click();return;
      }
      if((e.ctrlKey||e.metaKey)&&e.code==='KeyD'){
        stop(e);if(!e.repeat)fillEdge(e.shiftKey?-1:1);
      }
    };
    const events=[
      [document,'pointerdown',away,true],[window,'keydown',keydown,true],
      [window,'scroll',layout,true],[window,'resize',layout],
      [window.visualViewport,'resize',layout],[window.visualViewport,'scroll',layout]
    ];
    for(const [target,type,fn,options] of events)target?.addEventListener(type,fn,options);
    return ()=>{for(const [target,type,fn,options] of events)target?.removeEventListener(type,fn,options);
      unbind();resizer.disconnect();cancelAnimationFrame(frame);};
  },[host]);
  async function run(name,key,ctrl=false,shift=false){
    const el=host.current;
    if(!el)return;
    const active=el.contains(document.activeElement)&&document.activeElement;
    setIssue('');
    const target=editing&&active||find(el,focus)||el.querySelector('[data-sr][data-sc]')||el.querySelector('table')||el;
    if(name==='copy'||name==='paste'||name==='cut'){
      try {
        const current=opts.current;
        const valid=()=>target.isConnected&&same(focus,opts.current.focus)&&!opts.current.editing&&
          !opts.current.disabled&&(!focus||inside(focus,opts.current)&&idAt(current,focus)===idAt(opts.current,focus));
        if(name!=='paste'&&actions.text){
          const content=actions.text();
          await writeText(content);
          if(name==='cut'&&valid()&&opts.current.actions?.text?.()===content)opts.current.actions.cut?.();
          return;
        }
        const data=new DataTransfer();
        if(name==='paste'){
          const text=await readText();
          if(!text||!valid())return;
          if(actions.pasteText)return opts.current.actions?.pasteText?.(text);
          data.setData('text/plain',text);
        }
        const ev=new ClipboardEvent(name,{bubbles:true,cancelable:true,clipboardData:data});
        target.focus({preventScroll:true});
        target.dispatchEvent(ev);
        if(name!=='paste'){
          const content=data.getData('text/plain');
          if(!content&&!ev.defaultPrevented)return;
          await writeText(content);
        }
      }catch{setIssue(t('تعذّر الوصول إلى الحافظة','Clipboard unavailable'))}
      return;
    }
    if(name==='down'||name==='up')return fillEdge(name==='down'?1:-1);
    if(name==='toEnd'&&focus&&props.toEndAllowed){
      const dest=actions.toEnd(focus.r);
      if(dest>focus.r)fill(box(focus),{axis:'r',end:dest},p=>props.allowed(p)&&props.toEndAllowed(p.r));
      return;
    }
    if(name==='all')return props.select({r:0,c:0},{r:props.rowCount-1,c:props.colCount-1});
    if(typeof actions[name]==='function')return actions[name]();
    if(!editing&&target.tabIndex===0)target.focus({preventScroll:true});
    asKey(target,key,ctrl,shift);
  }
  const locked=!range||!!editing;
  const tool=(name,icon,label,shortcut,key,off=false,ctrl=false,shift=false)=>{
    const Icon=icon;
    return <button type="button" data-tool={name} disabled={off} aria-label={label} title={shortcut?label+' · '+shortcut:label}
      onMouseDown={e=>e.preventDefault()} onPointerDown={e=>e.preventDefault()}
      onClick={()=>run(name,key,ctrl,shift)}><Icon size={14}/><span>{label}</span><kbd dir="ltr">{shortcut}</kbd></button>;
  };
  const disabledEdit=locked||disabled;
  const modes=[['cells',t('نسخ الخلايا','Copy Cells')],['series',t('نسخ سلسلة','Copy Series')]];
  return <>
    <div ref={bar} dir={rtl?'rtl':'ltr'} className="ec-sheet-strip" data-editing={!!editing} role="toolbar" aria-label={t('اختصارات الجدول','Table shortcuts')}>
      {!disabled&&<>
        {tool('undo',Undo2,t('تراجع','Undo'),'Ctrl+Z','z',!canUndo||!!editing,true)}
        {tool('redo',Redo2,t('إعادة','Redo'),'Ctrl+Y','y',!canRedo||!!editing,true)}
      </>}
      {actions.find!==false&&tool('find',Search,t('بحث','Find'),'Ctrl+F','f',!!editing,true)}
      {tool('copy',Copy,t('نسخ','Copy'),'Ctrl+C','c',locked,true)}
      {!disabled&&<>
        {actions.cut!==false&&tool('cut',Scissors,t('قص','Cut'),'Ctrl+X','x',disabledEdit,true)}
        {tool('paste',ClipboardPaste,t('لصق','Paste'),'Ctrl+V','v',disabledEdit,true)}
        {tool('down',ArrowDownToLine,t('نسخ للأسفل','Fill down'),'Ctrl+D','d',disabledEdit||!range.r1,true)}
        {tool('up',ArrowUpToLine,t('نسخ للأعلى','Fill up'),'Ctrl+Shift+D','d',disabledEdit||range.r0===props.rowCount-1,true,true)}
        {actions.toEnd&&tool('toEnd',ArrowDownToLine,t('نسخ حتى النهاية','Copy to end'),'','',disabledEdit)}
        {tool('edit',PenLine,t('تعديل','Edit'),'F2','F2',disabledEdit)}
        {props.pickers&&tool('list',ChevronDown,t('فتح القائمة','Open list'),'Space',' ',!range||actions.list===false)}
        {tool('accept',Check,t('تطبيق وانتقال','Apply & move'),'Enter','Enter',!range)}
        {tool('cancel',X,t('إلغاء','Cancel'),'Esc','Escape',!editing)}
      </>}
      {tool('all',SquareDashed,t('تحديد الكل','Select all'),'Ctrl+A','a',!props.rowCount||!!editing,true)}
      {tool('jumpUp',ArrowUp,t('انتقال لأعلى','Jump up'),'Ctrl+↑','ArrowUp',locked,true)}
      {tool('jumpDown',ArrowDown,t('انتقال لأسفل','Jump down'),'Ctrl+↓','ArrowDown',locked,true)}
      {tool('extendUp',MoveUp,t('تحديد لأعلى','Select up'),'Ctrl+Shift+↑','ArrowUp',locked,true,true)}
      {tool('extendDown',MoveDown,t('تحديد لأسفل','Select down'),'Ctrl+Shift+↓','ArrowDown',locked,true,true)}
      {actions.insert&&tool('insert',Rows3,t('إدراج','Insert'),'Ctrl++','+',disabledEdit,true)}
      {!disabled&&actions.clear!==false&&tool('clear',Delete,t('مسح','Clear'),'Del','Delete',disabledEdit)}
      {issue&&<span role="status">{issue}</span>}
    </div>
    {createPortal(<>
      <div hidden className="ec-sheet-ghost" ref={ghost}/>
      {context&&<div className="ec-sheet-menu" style={context} dir={rtl?'rtl':'ltr'} role="menu">
        {[['copy',t('نسخ','Copy')],['paste',t('لصق','Paste')],['clear',t('مسح','Clear')]].map(([name,label])=>
          <button key={name} type="button" role="menuitem" disabled={disabled&&name!=='copy'}
            onClick={e=>{stop(e);setContext(null);run(name)}}>{label}</button>)}
      </div>}
      {options&&<button hidden type="button" ref={badge} className="ec-sheet-affordance ec-sheet-settings"
        aria-label={t('خيارات التعبئة','Fill options')} aria-haspopup="menu" aria-expanded={!!popup}
        onPointerDown={stop} onClick={e=>{
          stop(e);const r=e.currentTarget.getBoundingClientRect();
          setPopup(popup?null:{top:Math.max(4,Math.min(innerHeight-107,r.bottom+4)),left:Math.max(4,Math.min(innerWidth-182,rtl?r.right-172:r.left))});
        }}><Settings size={10} aria-hidden="true"/></button>}
      {popup&&options&&<div className="ec-sheet-menu" ref={menu} dir={rtl?'rtl':'ltr'} style={popup} role="menu">
        {modes.map(([mode,label])=><button key={mode} type="button" role="menuitemradio" aria-checked={options.mode===mode}
          onMouseDown={e=>e.preventDefault()} onClick={e=>{stop(e);switchMode(mode)}}>{options.mode===mode?<Check size={15}/>:<span/>}{label}</button>)}
      </div>}
    </>,bar.current?.closest("dialog[open]")||document.body)}
  </>;
}
