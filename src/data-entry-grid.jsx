import SheetStrip, {fillCorner} from './sheet-strip.jsx';
import GridChoiceEditor from './grid-choice-editor.jsx';
import {useEffect,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {Filter,Maximize2,Minimize2} from 'lucide-react';
import {ColumnFilter,SelectionStatus,TableSearchPanel,SearchMatchText} from './table-tools.jsx';
import {parseSmartClipboardGrid,findSmartTableMatches,findSmartCtrlArrowDestination,normalizeSmartNumericClipboardValue} from './smart-table-clipboard.mjs';
import {filterRowsForColumn} from './table-tools.mjs';
import './data-entry-grid.css';

// Changes always resolve through visible row identities; filtered-out rows are untouched.
export default function DataEntryGrid({rows,columns,onChange,onInsert,createRows,apiRef,onSelectionChange,t,storageKey='entry',disabled=false,onFocusCell,onEditorValue,suggestions=[],suggestionKey='label',onSuggestion,rowHeight=76,canRemove=()=>true,removeBlockedMessage}){
  const owner=useRef(null),scroll=useRef(null),history=useRef([]),future=useRef([]),cut=useRef(null),drag=useRef(false),editor=useRef(null),pendingFocus=useRef(null);
  const [filters,setFilters]=useState({}),[filter,setFilter]=useState(null),[sort,setSort]=useState(null),[selection,select]=useState(null),[editing,setEditing]=useState(null),[menu,setMenu]=useState(null),[message,setMessage]=useState(''),[suggestionIndex,setSuggestionIndex]=useState(-1),[full,setFull]=useState(false);
  const editingRef=useRef(null),notifyTimer=useRef(null),notifyEditor=useRef(onEditorValue);
  notifyEditor.current=onEditorValue;
  function edit(next){clearTimeout(notifyTimer.current);editingRef.current=next;setEditing(next);}
  useEffect(()=>()=>clearTimeout(notifyTimer.current),[]);
  const [searchOpen,openSearch]=useState(false),[query,setQuery]=useState(''),[matchIndex,setMatch]=useState(0),[viewport,setViewport]=useState({top:0,height:650});
  const [widths,setWidths]=useState(()=>{try{return JSON.parse(localStorage.getItem('grid-widths:'+storageKey)||'{}');}catch{return {};}});
  const keys=columns.map(col=>col.key),labels=Object.fromEntries(columns.map(col=>[col.key,col.label]));
  const colByKey=useMemo(()=>new Map(columns.map(col=>[col.key,col])),[columns]);
  const [suggestionBounds,setSuggestionBounds]=useState(null);
  const scrollFrame=useRef(null);
  useEffect(()=>()=>cancelAnimationFrame(scrollFrame.current),[]);
  function scrolled(event){const node=event.currentTarget;cancelAnimationFrame(scrollFrame.current);scrollFrame.current=requestAnimationFrame(()=>setViewport(old=>!editing&&Math.floor(old.top/rowHeight)===Math.floor(node.scrollTop/rowHeight)&&old.height===node.clientHeight?old:{top:node.scrollTop,height:node.clientHeight}));}
  useLayoutEffect(()=>{if(!editing||!suggestions.length)return;const update=()=>{const box=editor.current?.getBoundingClientRect();if(!box)return;const width=Math.min(520,Math.max(320,box.width)),below=window.innerHeight-box.bottom-10,above=box.top-10,height=Math.max(80,Math.min(260,Math.max(below,above)));setSuggestionBounds({position:'fixed',left:Math.max(8,Math.min(box.left,window.innerWidth-width-8)),top:below>=Math.min(260,above)?box.bottom:Math.max(8,box.top-height),width,maxHeight:height,zIndex:270040});};update();window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update);},[editing?.id,editing?.key,suggestions.length,viewport,full,widths]);
  const optionsFor=(col,row)=>typeof col?.options==='function'?col.options(row):col?.options;
  const show=(row,key)=>{const col=colByKey.get(key);return col?.display?.(row[key],row)??optionsFor(col,row)?.find(option=>String(option.value)===String(row[key]))?.label??row[key]??'';};
  const visible=useMemo(()=>{
    let result=Object.keys(filters).length?rows.filter(row=>Object.entries(filters).every(([key,values])=>values.includes(String(show(row,key))))):rows;
    if(sort)result=[...result].sort((a,b)=>String(show(a,sort.key)).localeCompare(String(show(b,sort.key)),undefined,{numeric:true})*sort.direction);
    return result;
  },[rows,columns,filters,sort]);
  const byId=useMemo(()=>new Map(rows.map(row=>[String(row.id),row])),[rows]);
  const bounded=point=>({row:Math.max(0,Math.min(visible.length-1,point.row)),col:Math.max(0,Math.min(keys.length-1,point.col))});
  const focus=selection&&visible.length?bounded(selection.focus):null,startPoint=focus?bounded(selection.start):null;
  const range=focus?{r0:Math.min(startPoint.row,focus.row),r1:Math.max(startPoint.row,focus.row),c0:Math.min(startPoint.col,focus.col),c1:Math.max(startPoint.col,focus.col)}:null;
  const notifySelection=useRef(onSelectionChange);notifySelection.current=onSelectionChange;
  const visibleKey=visible.map(row=>row.id).join('\0'),columnKey=keys.join('\0');
  useLayoutEffect(()=>{notifySelection.current?.({rowIds:range?visible.slice(range.r0,range.r1+1).map(row=>row.id):[],columnKeys:range?keys.slice(range.c0,range.c1+1):[],focusRowId:focus?visible[focus.row]?.id:null});},[selection,visibleKey,columnKey]);
  const allowed=(row,key)=>!disabled&&colByKey.get(key)?.editable!==false&&(colByKey.get(key)?.available?.(row)??true);
  function commit(next,replace=false){if(disabled)return;if(!replace)history.current.push(rows);if(history.current.length>80)history.current.shift();future.current=[];onChange(next);}
  useImperativeHandle(apiRef,()=>({updateRows:commit,selectedRowIds:()=>range?visible.slice(range.r0,range.r1+1).map(row=>row.id):[]}),[rows,onChange,disabled,selection,visibleKey,columnKey]);
  function apply(cells,baseRows=rows,replace=false){
    const sourceById=baseRows===rows?byId:new Map(baseRows.map(row=>[String(row.id),row]));
    const changes=new Map();let skipped=0;
    for(const {id,key,value} of cells){const original=sourceById.get(String(id)),row=original&&{...original,...changes.get(String(id))},col=colByKey.get(key);if(!row||!allowed(row,key))continue;let next=value;
      if(['number','length'].includes(col.type)&&String(value).trim()!==''){
        next=normalizeSmartNumericClipboardValue(String(value));if(!Number.isFinite(Number(next))||Number(next)<0){skipped++;continue;}
        next=col.parse?col.parse(next,row):Number(next);
      }
      const options=optionsFor(col,{...row,...changes.get(String(id))});if(options&&String(next).trim()){const option=options.find(option=>String(option.value).toLocaleLowerCase()===String(next).toLocaleLowerCase()||String(option.label).toLocaleLowerCase()===String(next).toLocaleLowerCase());if(!option){skipped++;continue;}next=option.value;}
      if(row[key]!==next)changes.set(String(id),{...(changes.get(String(id))||{}),[key]:next});
    }
    if(changes.size||baseRows!==rows)commit(baseRows.map(row=>changes.has(String(row.id))?{...row,...changes.get(String(row.id))}:row),replace);
    if(skipped)setMessage(t('تم تجاوز قيم رقمية غير صالحة.','Invalid numeric values were skipped.'));
    return skipped?false:changes.size||baseRows!==rows?true:"unchanged";
  }
  function navigate(point,extend=false){if(!visible.length)return;const next={row:Math.max(0,Math.min(visible.length-1,point.row)),col:Math.max(0,Math.min(keys.length-1,point.col))};pendingFocus.current=next;select(old=>({start:extend&&old?old.start:next,focus:next}));onFocusCell?.(visible[next.row],keys[next.col]);const top=next.row*rowHeight;if(scroll.current){if(top<scroll.current.scrollTop)scroll.current.scrollTop=top;else if(top+rowHeight>scroll.current.scrollTop+scroll.current.clientHeight-80)scroll.current.scrollTop=top-scroll.current.clientHeight+160;}if(scroll.current)setViewport({top:scroll.current.scrollTop,height:scroll.current.clientHeight});}

  useLayoutEffect(()=>{const point=pendingFocus.current;if(!point||editingRef.current)return;const cell=owner.current?.querySelector(`[data-cell="${point.row}:${point.col}"]`);if(cell&&!cell.querySelector(".data-cell-editor")){pendingFocus.current=null;cell.scrollIntoView({block:'nearest',inline:'nearest'});cell.focus({preventScroll:true});}},[selection,viewport,full,editing,visible.length]);
  function startEdit(row,col,value){const record=visible[row],key=keys[col];if(!record)return;const column=colByKey.get(key);if(column?.onActivate){column.onActivate(record);return;}if(!allowed(record,key))return;pendingFocus.current=null;flushSync(()=>edit({id:record.id,key,row,col,replace:value!==undefined,value:value??String(colByKey.get(key)?.editValue?.(record[key],record)??record[key]??'')}));onFocusCell?.(record,key);}
  function cancelEdit(restore=true){
    const point=editingRef.current;
    if(!point)return;
    if(restore)pendingFocus.current={row:point.row,col:point.col};
    edit(null);
  }
  function finish(move){if(!editingRef.current)return;const value={...editingRef.current,value:editor.current?.value??editingRef.current.value};edit(null);apply([{id:value.id,key:value.key,value:value.value}]);if(move)navigate({row:value.row+(move==='down'?1:0),col:value.col+(move==='next'?1:move==='previous'?-1:0)});}
  function clear(){if(range)apply(visible.slice(range.r0,range.r1+1).flatMap(row=>keys.slice(range.c0,range.c1+1).map(key=>({id:row.id,key,value:''}))));}
  function fill(){if(range)apply(visible.slice(range.r0+1,range.r1+1).flatMap(row=>keys.slice(range.c0,range.c1+1).map(key=>({id:row.id,key,value:colByKey.get(key)?.editValue?.(visible[range.r0][key],visible[range.r0])??visible[range.r0][key]??''}))));}
  function clipboard(event,paste=false){
    const active=editingRef.current,grid=paste?parseSmartClipboardGrid(event.clipboardData.getData('text/plain')):null;
    if(active&&(!paste||grid.length===1&&grid[0].length===1))return;
    const anchor=active?{r0:active.row,r1:active.row,c0:active.col,c1:active.col}:range||(paste&&!visible.length&&createRows?{r0:0,r1:0,c0:0,c1:0}:null);
    if(!anchor)return;event.preventDefault();if(paste&&disabled)return;
    if(!paste){const selected=visible.slice(range.r0,range.r1+1).flatMap(row=>keys.slice(range.c0,range.c1+1).map(key=>({id:row.id,key,value:row[key]})));const text=visible.slice(range.r0,range.r1+1).map(row=>keys.slice(range.c0,range.c1+1).map(key=>String(colByKey.get(key)?.options?show(row,key):colByKey.get(key)?.editValue?.(row[key],row)??row[key]??colByKey.get(key)?.display?.(row[key],row)??'').replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n');event.clipboardData.setData('text/plain',text);if(event.type==='cut')cut.current={text,cells:selected};return;}
    const text=event.clipboardData.getData('text/plain');if(!grid.length)return;
    const height=grid.length===1?Math.max(1,anchor.r1-anchor.r0+1):grid.length,width=grid[0].length===1?Math.max(1,anchor.c1-anchor.c0+1):Math.max(...grid.map(row=>row.length)),cells=[];
    if(anchor.c0+width>keys.length){setMessage(t('النطاق الملصق أكبر من الأعمدة المتاحة. ابدأ من عمود سابق أو أظهر جميع الأعمدة.','The pasted range exceeds the available columns. Start in an earlier column or show all columns.'));return;}
    const needed=Math.max(0,anchor.r0+height-visible.length);
    if(needed&&!createRows){setMessage(t('لا يمكن إضافة صفوف في هذا الجدول. لم يتم لصق النطاق؛ أضف الصفوف من مصدره أولاً.','This table cannot add rows. Nothing was pasted; add the rows in its source first.'));return;}
    const added=needed?createRows(needed,{row:visible[anchor.r0]||visible.at(-1),reason:'paste'}):[],targetRows=[...visible,...added],baseRows=needed?[...rows,...added]:rows;
    if(active)edit(null);
    if(cut.current?.text===text){for(const cell of cut.current.cells)if(visible.some(row=>String(row.id)===String(cell.id))&&String(byId.get(String(cell.id))?.[cell.key]??'')===String(cell.value??''))cells.push({...cell,value:''});cut.current=null;}
    for(let r=0;r<height;r++)for(let c=0;c<width;c++){const row=targetRows[anchor.r0+r],key=keys[anchor.c0+c];if(row&&key)cells.push({id:row.id,key,value:grid[grid.length===1?0:r]?.[grid[0].length===1?0:c]??''});}
    apply(cells,baseRows);pendingFocus.current={row:anchor.r0,col:anchor.c0};select({start:pendingFocus.current,focus:{row:anchor.r0+height-1,col:anchor.c0+width-1}});
  }
  function remove(){if(!range)return;const chosen=visible.slice(range.r0,range.r1+1),ids=new Set(chosen.filter(canRemove).map(row=>row.id));if(!ids.size){setMessage(removeBlockedMessage||t('لا يمكن حذف بند له شحنات مؤكدة.','Items with confirmed shipments cannot be removed.'));return;}if(window.confirm(t(`حذف ${ids.size} بند بالكامل؟`,`Delete ${ids.size} complete rows?`))){commit(rows.filter(row=>!ids.has(row.id)));select(null);}}
  function insert(){if(range)onInsert?.(visible[range.r0]?.id,range.r1-range.r0+1);else onInsert?.(null,1);}
  const searchRows=searchOpen&&query.trim()?visible.map(row=>({_gridId:String(row.id),...Object.fromEntries(keys.map(key=>[key,String(show(row,key))]))})):[];
  const matches=searchOpen?findSmartTableMatches({rows:searchRows,columnOrder:keys,searchText:query}).map(match=>({...match,replaceable:allowed(byId.get(match.rowId),match.columnKey)})):[];
  const current=matches[Math.min(matchIndex,Math.max(0,matches.length-1))],hits=new Set(matches.map(match=>match.rowId+':'+match.columnKey));
  function jump(match,index){setMatch(index);if(match)navigate({row:visible.findIndex(row=>String(row.id)===match.rowId),col:keys.indexOf(match.columnKey)});}
  function replace(text,replacement,match){if(!text)return;const needle=text.toLocaleLowerCase(),cells=[];for(const row of visible)for(const key of keys){if(match&&(String(row.id)!==match.rowId||key!==match.columnKey)||!allowed(row,key))continue;const original=String(colByKey.get(key)?.editValue?.(row[key],row)??row[key]??'');let position=0,value='',found=false;while(position<original.length){const at=original.toLocaleLowerCase().indexOf(needle,position);if(at<0){value+=original.slice(position);break;}found=true;value+=original.slice(position,at)+replacement;position=at+text.length;}if(found)cells.push({id:row.id,key,value});}apply(cells);}
  useEffect(()=>{const release=()=>drag.current=false;window.addEventListener('pointerup',release);return()=>window.removeEventListener('pointerup',release);},[]);
  useEffect(()=>{if(!menu)return;const close=event=>{if(!event.target.closest('.pc-grid-context-menu'))setMenu(null);};window.addEventListener('pointerdown',close);return()=>window.removeEventListener('pointerdown',close);},[menu]);
  useLayoutEffect(()=>{if(editing){const node=editor.current;node?.focus({preventScroll:true});if(editing.replace)node?.setSelectionRange?.(node.value.length,node.value.length);else node?.select?.();}},[editing?.id,editing?.key]);
  useEffect(()=>{if(!full)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>document.body.style.overflow=old;},[full]);
  function keyboard(event){if(event.defaultPrevented||event.nativeEvent.isComposing||event.keyCode===229)return;if((event.ctrlKey||event.metaKey)&&event.code==='KeyF'){event.preventDefault();event.stopPropagation();openSearch(true);return;}if(editingRef.current)return;if(event.target.closest('button,input,select,textarea'))return;
    if((event.ctrlKey||event.metaKey)&&event.code==='KeyD'){event.preventDefault();fill();return;}
    if((event.ctrlKey||event.metaKey)&&['KeyZ','KeyY'].includes(event.code)){event.preventDefault();const from=event.code==='KeyY'||event.shiftKey?future:history,to=from===history?future:history;if(from.current.length){to.current.push(rows);onChange(from.current.pop(),{history:true});}return;}
    if((event.ctrlKey||event.metaKey)&&event.code==='KeyA'){event.preventDefault();if(visible.length)select({start:{row:0,col:0},focus:{row:visible.length-1,col:keys.length-1}});return;}
    if(event.key==='Escape'){if(menu||searchOpen||full){event.preventDefault();event.stopPropagation();if(searchOpen)openSearch(false);else if(full)setFull(false);setMenu(null);}return;}if(!focus)return;
    if((event.ctrlKey||event.metaKey)&&event.code==='Minus'){event.preventDefault();remove();return;}
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();clear();return;}
    if((event.ctrlKey||event.metaKey)&&event.key.startsWith('Arrow')){event.preventDefault();const direction=t('ar','en')==='ar'?event.key:event.key==='ArrowLeft'?'ArrowRight':event.key==='ArrowRight'?'ArrowLeft':event.key;const next=findSmartCtrlArrowDestination({rows:visible.map(row=>({...row,_gridId:String(row.id)})),columnOrder:keys,focusCell:{rowId:String(visible[focus.row].id),columnKey:keys[focus.col]},direction});if(next)navigate({row:visible.findIndex(row=>String(row.id)===next.rowId),col:keys.indexOf(next.columnKey)},event.shiftKey);return;}
    if(['Home','End'].includes(event.key)){event.preventDefault();navigate({row:event.ctrlKey||event.metaKey?(event.key==='End'?visible.length-1:0):focus.row,col:event.key==='End'?keys.length-1:0},event.shiftKey);return;}
    if(['PageDown','PageUp'].includes(event.key)){event.preventDefault();navigate({row:focus.row+(event.key==='PageDown'?1:-1)*Math.max(1,Math.floor((scroll.current?.clientHeight||500)/rowHeight)-1),col:focus.col},event.shiftKey);return;}
    const delta={ArrowDown:[1,0],ArrowUp:[-1,0],ArrowLeft:[0,t('ar','en')==='ar'?1:-1],ArrowRight:[0,t('ar','en')==='ar'?-1:1],Tab:[0,event.shiftKey?-1:1]};
    if(delta[event.key]){event.preventDefault();navigate({row:focus.row+delta[event.key][0],col:focus.col+delta[event.key][1]},event.shiftKey&&event.key!=='Tab');return;}
    if(['Enter','F2'].includes(event.key)||event.key.length===1&&!event.ctrlKey&&!event.metaKey){event.preventDefault();startEdit(focus.row,focus.col,event.key.length===1?event.key:undefined);}
  }
  function resize(event,key){event.preventDefault();const x=event.clientX,width=event.currentTarget.closest('th').getBoundingClientRect().width,node=event.currentTarget;node.setPointerCapture(event.pointerId);let next=widths;const move=e=>{next={...widths,[key]:Math.max(65,width+(e.clientX-x)*(t('ar','en')==='ar'?-1:1))};setWidths(next);};const end=()=>{localStorage.setItem('grid-widths:'+storageKey,JSON.stringify(next));node.removeEventListener('pointermove',move);node.removeEventListener('pointerup',end);};node.addEventListener('pointermove',move);node.addEventListener('pointerup',end);}
  const virtual=visible.length>60,start=virtual?Math.max(0,Math.floor(viewport.top/rowHeight)-5):0,end=virtual?Math.min(visible.length,start+Math.ceil(viewport.height/rowHeight)+15):visible.length;
  const stats=range?visible.slice(range.r0,range.r1+1).flatMap(row=>keys.slice(range.c0,range.c1+1).map(key=>colByKey.get(key)?.editValue?.(row[key],row)??row[key])):[];
  return <div ref={owner} className={'data-entry-grid'+(full?' data-grid-full':'')} style={{'--data-row-height':rowHeight+'px'}} onKeyDown={keyboard}>
    <div className="pc-toolbar"><button type="button" disabled={disabled||!onInsert} onClick={insert}>{t('إدراج صفوف','Insert rows')}</button>{!!Object.keys(filters).length&&<button type="button" onClick={()=>{setFilters({});select(null);}}>{t('إزالة الفلاتر','Clear filters')}</button>}<button type="button" onClick={()=>{setFull(!full);owner.current?.querySelector(`[data-cell="${focus?.row||0}:${focus?.col||0}"]`)?.focus({preventScroll:true});}} aria-label={t('ملء الشاشة','Full screen')}>{full?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div>
    {message&&<p role="status">{message}</p>}
    <SheetStrip host={scroll} t={t} range={range} editing={!!editing} disabled={disabled} pickers={columns.some(col=>col.options)}
      rowCount={visible.length} colCount={keys.length}
      focus={focus && {r:focus.row,c:focus.col}}
      select={(a,b)=>select({start:{row:a.r,col:a.c},focus:{row:b.r,col:b.c}})}
      read={({r,c})=>colByKey.get(keys[c])?.editValue?.(visible[r][keys[c]],visible[r])??visible[r][keys[c]]} allowed={({r,c})=>allowed(visible[r],keys[c])&&!colByKey.get(keys[c])?.render}
      identity={({r,c})=>visible[r]?.id+":"+keys[c]} serializable={({r,c})=>!optionsFor(colByKey.get(keys[c]),visible[r])}
      write={(cells,replace)=>apply(cells.map(({r,c,value})=>({id:visible[r].id,key:keys[c],value})),rows,replace)}
      canUndo={!!history.current.length} canRedo={!!future.current.length}
      actions={{closeMenu:()=>setMenu(null),find:()=>openSearch(true),edit:()=>startEdit(focus.row,focus.col),list:!editing&&focus&&optionsFor(columns[focus.col],visible[focus.row])?()=>startEdit(focus.row,focus.col):false,clear}}/>
    <div ref={scroll} className="data-grid-scroll" onScroll={scrolled}>
      <table role="grid" tabIndex={visible.length?undefined:0} aria-rowcount={visible.length+1} style={{width:54+columns.reduce((sum,col)=>sum+(widths[col.key]||col.width||160),0)}} onCopy={e=>clipboard(e)} onCut={e=>clipboard(e)} onPaste={e=>clipboard(e,true)} onContextMenu={e=>{if(!editing){const marker=e.target.closest('[data-cell]')?.dataset.cell;if(marker){const [row,col]=marker.split(':').map(Number);if(!range||row<range.r0||row>range.r1||col<range.c0||col>range.c1)select({start:{row,col},focus:{row,col}});}else if(!range)return;e.preventDefault();setMenu({left:Math.max(6,Math.min(e.clientX,window.innerWidth-235)),top:Math.max(6,Math.min(e.clientY,window.innerHeight-310))});}}}>
        <colgroup><col style={{width:54}}/>{columns.map(col=><col key={col.key} style={{width:widths[col.key]||col.width||160}}/>)}</colgroup>
        <thead><tr><th>#</th>{columns.map(col=><th key={col.key}><div className="data-column-title"><button type="button" onClick={()=>{setSort(sort?.key===col.key&&sort.direction===-1?null:{key:col.key,direction:sort?.key===col.key?-sort.direction:1});select(null);}}>{col.label}</button>{col.heading}<button type="button" aria-label={t('تصفية ','Filter ')+col.label} onClick={e=>{const box=e.currentTarget.getBoundingClientRect();setFilter({key:col.key,position:{left:Math.max(8,Math.min(box.left,window.innerWidth-310)),top:Math.min(box.bottom,window.innerHeight-360)}});}}><Filter size={13}/></button></div><span className="data-resize" role="separator" onPointerDown={e=>resize(e,col.key)}/></th>)}</tr></thead>
        <tbody>{!visible.length&&createRows&&<tr><td colSpan={keys.length+1} onClick={e=>e.currentTarget.closest("table").focus()}>{t("الصق البيانات هنا لإضافة الصفوف تلقائيًا.","Paste data here to add rows automatically.")}</td></tr>}{virtual&&start>0&&<tr aria-hidden="true"><td colSpan={keys.length+1} style={{height:start*rowHeight,padding:0}}/></tr>}{visible.slice(start,end).map((row,index)=>{const r=start+index;return <tr key={row.id} className={focus?.row===r?'table-active-row':''}><th onClick={e=>{const point={row:r,col:0};select(old=>({start:e.shiftKey&&old?old.start:point,focus:{row:r,col:keys.length-1}}));}}>{r+1}</th>{columns.map((col,c)=>{
          const cellOptions=optionsFor(col,row),active=editing?.id===row.id&&editing.key===col.key,selected=range&&r>=range.r0&&r<=range.r1&&c>=range.c0&&c<=range.c1;
          return <td key={col.key} role="gridcell" data-sr={r} data-sc={c} aria-selected={Boolean(selected)} dir={typeof col.direction==='function'?col.direction(row):col.direction} tabIndex={focus?.row===r&&focus.col===c?0:-1} data-cell={r+':'+c} className={(selected?'selected ':'')+(!allowed(row,col.key)?'read-only ':'')+(current?.rowId===String(row.id)&&current.columnKey===col.key?'table-search-current':hits.has(String(row.id)+':'+col.key)?'table-search-hit':'')} onPointerDown={e=>{if(e.button||active||e.target.closest("button,input,select,textarea,a,[contenteditable=true]"))return;e.preventDefault();window.getSelection()?.removeAllRanges();if(editingRef.current)finish();drag.current=true;navigate({row:r,col:c},e.shiftKey);}} onPointerOver={e=>{if(drag.current&&e.buttons&1)navigate({row:r,col:c},true);}} onDoubleClick={()=>startEdit(r,c)}>
            {!active&&allowed(row,col.key)&&!col.render&&fillCorner}
            {col.render?col.render(row):active?<div className="data-cell-editor">{cellOptions?<GridChoiceEditor options={cellOptions} value={editing.value} replace={editing.replace} inputRef={editor} root={owner.current?.closest('dialog[open]')} cancel={cancelEdit} commit={(value,direction)=>{edit(null);apply([{id:row.id,key:col.key,value}]);if(direction)navigate(direction==='down'?{row:r+1,col:c}:{row:r,col:c+(direction==='previous'?-1:1)});}}/>:<textarea ref={editor} defaultValue={editing.value} onChange={e=>{const current=editingRef.current;if(!current)return;current.value=e.target.value;setSuggestionIndex(-1);clearTimeout(notifyTimer.current);notifyTimer.current=setTimeout(()=>{if(editingRef.current===current)notifyEditor.current?.(row,col.key,current.value);},120);}} onBlur={event=>{if(!event.relatedTarget?.closest(".data-suggestions"))finish();}} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;if(col.key===suggestionKey&&suggestions.length&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();e.stopPropagation();setSuggestionIndex(index=>(index+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length);return;}if(col.key===suggestionKey&&suggestions[suggestionIndex]&&e.key==='Enter'){e.preventDefault();e.stopPropagation();edit(null);onSuggestion?.(row,suggestions[suggestionIndex]);return;}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelEdit();}else if(e.key==='Enter'&&!e.shiftKey||e.key==='Tab'){e.preventDefault();e.stopPropagation();finish(e.key==='Tab'?(e.shiftKey?'previous':'next'):'down');}}}/>} {!!suggestions.length&&col.key===suggestionKey&&createPortal(<div className="data-suggestions data-suggestions-floating" style={suggestionBounds||{display:'none'}} role="listbox">{suggestions.map((item,index)=><button type="button" role="option" aria-selected={index===suggestionIndex} className={index===suggestionIndex?"active":""} key={item.id} onMouseDown={e=>{e.preventDefault();edit(null);onSuggestion?.(row,item);}}><strong><bdi dir="ltr">{item.code}</bdi></strong><span>{item.label}</span></button>)}<button type="button" onMouseDown={e=>{e.preventDefault();finish();}}>{t('استخدام النص المكتوب','Use entered text')}</button></div>,owner.current?.closest('dialog[open]')||document.body)}</div>:<div className="data-cell-text"><SearchMatchText value={show(row,col.key)} query={searchOpen?query:''}/></div>}
          </td>;
        })}</tr>;})}{virtual&&end<visible.length&&<tr aria-hidden="true"><td colSpan={keys.length+1} style={{height:(visible.length-end)*rowHeight,padding:0}}/></tr>}</tbody>
      </table>
    </div><SelectionStatus values={stats} uiLanguage={t('ar','en')}/>
    {filter&&<ColumnFilter t={t} portalRoot={owner.current?.closest('dialog[open]')} column={labels[filter.key]} position={filter.position} zIndex={270010} values={[...new Set(filterRowsForColumn(rows,filters,filter.key,show).map(row=>String(show(row,filter.key))))].map(value=>({value,label:value}))} selected={filters[filter.key]} onClose={()=>setFilter(null)} onApply={values=>{setFilters(old=>{const next={...old};if(values)next[filter.key]=values;else delete next[filter.key];return next;});select(null);setFilter(null);}}/>}
    {searchOpen&&<TableSearchPanel initialQuery={query} results={matches} currentIndex={Math.min(matchIndex,Math.max(0,matches.length-1))} columnLabel={key=>labels[key]} uiLanguage={t('ar','en')} ownerRef={owner} onSearchChange={value=>{setQuery(value);setMatch(0);}} onClose={()=>openSearch(false)} onJump={jump} onPrevious={()=>{const i=(matchIndex-1+matches.length)%matches.length;if(matches.length)jump(matches[i],i);}} onNext={()=>{const i=(matchIndex+1)%matches.length;if(matches.length)jump(matches[i],i);}} onReplace={replace} onReplaceAll={(text,replacement)=>replace(text,replacement)}/>}
    {menu&&createPortal(<div className="pc-grid-context-menu" role="menu" style={{position:'fixed',...menu,zIndex:270030}}>{[['delete',t('حذف الصفوف المحددة','Delete selected rows')],['paste',t('لصق','Paste')],['cut',t('قص النطاق','Cut range')],['copy',t('نسخ','Copy')],['insert',t('إدراج أعلى التحديد','Insert above selection')],['clear',t('مسح الخلايا','Clear cells')]].map(([action,label])=><button key={action} type="button" role="menuitem" onClick={async()=>{setMenu(null);if(action==='delete')remove();else if(action==='insert')insert();else if(action==='clear')clear();else try{if(action==='paste'){const text=cut.current?.text||await navigator.clipboard.readText();clipboard({preventDefault(){},clipboardData:{getData:()=>text}},true);}else{let text='';clipboard({type:action,preventDefault(){},clipboardData:{setData:(_,value)=>text=value}});await navigator.clipboard.writeText(text);}}catch(cause){setMessage(cause.message);}}}>{label}</button>)}<button type="button" onClick={()=>setMenu(null)}>{t('إلغاء','Cancel')}</button></div>,owner.current?.closest('dialog[open]')||document.body)}
  </div>;
}
