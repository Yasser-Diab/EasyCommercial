import SheetStrip, {fillCorner} from '../sheet-strip.jsx';
import React,{memo,useState} from 'react'
import {box} from '../sheet-fill.mjs'
import {hdText} from './HDWorkspace.jsx'
import {uuid} from './hd-studio.mjs'

export function newRow(x){
  const r={id:uuid(),E:'1'}
  if(x.rules?.inputChoices?.kind)return r
  const i=x.rules?.orderCases?.indexOf(x.orderCase)
  return {...r,glassWidthSource:'M',I:['حلق ببار منفصل','حلق+فيكس علوي','حلق+فيكس سفلي','حلق ببار منه فيه'][i]||'',K:'لايوجد',useFrameCase:i===1||i===2}
}
const fields={
 B:['كود الفتحة','Tag'],C:['الوحدة / المكان','Location'],E:['العدد','Qty'],F:['العرض','Width'],G:['الارتفاع','Height'],H:['الضلف','Leaves'],
 I:['حالة الحلق','Frame'],K:['التقسيم','Division'],M:['البار','Bar'],N:['مرجع الارتفاع','Height basis'],O:['الارتفاع المحدد','Height input'],P:['قياس إضافي','Extra input'],
 fixedJointCm:['وصلة الثابت','Fixed joint'],kind:['نوع الفتحة','Type'],shape:['التكوين','Shape'],hinge:['المفصلة / الدراع','Hinge / arm'],sashType:['نوع الضلفة','Leaf type'],fixedHeight:['ارتفاع الثابت','Fixed height'],sashHeight:['ارتفاع الضلفة','Leaf height'],glassDescription:['الزجاج','Glass'],purchaseGlassDescription:['زجاج الشراء','Purchase glass'],
 openingCode:['كود الفتحة','Tag'],location:['المكان','Location'],name:['الوصف','Description'],quantity:['العدد','Qty'],width:['العرض','Width'],height:['الارتفاع','Height']
}
function value(row,key){
  if(key==='width'||key==='height')return row.dimensions?.[key]?String(Number(row.dimensions[key])/10):''
  return hdText(row[key])
}
function assign(row,key,v){
  if(key==='width'||key==='height')return {...row,dimensions:{...row.dimensions,[key]:v?String(Math.round(Number(v)*1e8)/1e7):''}}
  return {...row,[key]:key==='quantity'&&typeof row.quantity==='number'?Number(v):v}
}
const qty=(v)=>v!=null&&String(v).trim()!==''&&Number.isFinite(+v)?Number(Number(v).toFixed(4)):'—'
export function cm(v){
  if(v==null||v==='')return '—'
  const [a,b=1]=String(v).split('/')
  return qty(Number(a)/Number(b)/10)
}
const resultTitles=[['الحلق','Frame'],['الضلفة','Leaf'],['الثابت','Fixed'],['زجاج الضلفة','Leaf glass'],['زجاج الثابت','Fixed glass'],['السلك','Screen']]
function resultPairs(result,glass=[]){
  const r=result?.results||{}
  const get=(a,b)=>qty((r[a]??r[b])?.value)
  const pane=glass.find(g=>/:fixed/i.test(g.part)||/ثابت/.test(g.partLabel))
  const sash=glass.find(g=>/:sash/i.test(g.part))
  return [[get('frameW','F'),get('frameH','G')],[get('sashW','I'),get('sashH','K')],[get('fixedW',r.frameW?'':'AD'),get('fixedH',r.frameW?'':'AE')],
    sash?[cm(sash.widthMm),cm(sash.heightMm)]:[get('glassW','M'),get('glassH','O')],
    pane?[cm(pane.widthMm),cm(pane.heightMm)]:[get('fixedGlassW','AG'),get('fixedGlassH','AH')],[get('screenW'),get('screenH')]]
}
const Line=memo(function Line({i,first,last,row,keys,choices,locked,readonly,t,onEdit,onDelete,outputs,result,glass}){
  return <tr data-index={i}><th scope="row">{i+1}</th><td className="hd-shape">{[row.kind||row.I,row.H&&row.H+' '+t('ض','leaves')].filter(Boolean).join(' · ')||row.name||'—'}</td>{keys.map((key,j)=>{
    const list=choices[key],v=value(row,key)
    const props={'aria-label':t(...fields[key])+' '+(i+1),value:v,disabled:readonly||locked&&['B','C','E','F','G'].includes(key),
      onChange:e=>onEdit(i,key,e.target.value),'data-cell':i+'-'+j}
    return <td key={key} tabIndex={-1} data-sr={i} data-sc={j} aria-selected={first!=null&&j>=first&&j<=last}>{!props.disabled&&fillCorner}{list?.length?<select {...props}><option value="">—</option>{v&&!list.includes(v)&&<option>{v}</option>}{list.filter(Boolean).map(s=><option key={s}>{s}</option>)}</select>:<input {...props} dir="auto" autoComplete="off" />}</td>
  })}{outputs&&resultPairs(result,glass).flat().map((v,j)=><td className="hd-value" key={j}>{v}</td>)}
  {!readonly&&<td><button type="button" disabled={locked} onClick={()=>onDelete(i)} aria-label={t('حذف الصف','Delete row')+' '+(i+1)}>×</button></td>}</tr>
},(a,b)=>a.row===b.row&&a.i===b.i&&a.first===b.first&&a.last===b.last&&a.readonly===b.readonly&&a.locked===b.locked&&a.outputs===b.outputs&&a.result===b.result&&a.glass===b.glass&&a.keys===b.keys&&a.choices===b.choices&&a.t===b.t&&a.onEdit===b.onEdit)
export function Drawing({row,t}){
  const w=+row.F||(+row.dimensions?.width/10),h=+row.G||(+row.dimensions?.height/10)
  if(!(w>0&&h>0))return null
  const n=Math.min(Math.max(1,parseInt(row.H)||1),16)
  const width=184*w/Math.max(w,h),height=184*h/Math.max(w,h)
  const fixed=Number(row.fixedHeight)||(row.useFrameCase&&row.O?h-Number(row.O):0)
  const dy=Math.min(height,Math.max(0,fixed/h*height))
  const lower=/سفل/.test((row.shape||'')+(row.I||''))
  return <aside className="hd-diagram"><b>{t('رسمة مجموعة التوصيف','Opening sketch')}</b>
    <svg viewBox="0 0 204 204" aria-label={t('رسم تقريبي','Schematic')}>
    <g transform={'translate('+(102-width/2)+' '+(102-height/2)+')'} fill="#98d2e8" stroke="#3b5164">
      <rect width={width} height={height} strokeWidth="5"/>
      {Array.from({length:n},(_,i)=><rect key={i} x={width*i/n} y={lower?0:dy} width={width/n} height={height-dy} strokeWidth="2"/>)}
    </g></svg>
    <span>{row.B||row.openingCode} · <bdi dir="ltr">{w} × {h}</bdi> {t('سم','cm')}</span>
    <small>{t('رسم تقريبي','Schematic')}</small></aside>
}
export function Worksheet({doc,t,readonly,update,fresh}){
  const x=doc.excelOrder,rows=x?.rows||doc.items||[],pack=x?.rules
  const [mode,setMode]=useState('all'),[focus,setFocus]=useState(0)
  const refs=React.useRef({})
  const hinged=!!pack?.inputChoices?.kind||x?.systemId?.startsWith('hinged')
  const keys=React.useMemo(()=>!x?['openingCode','location','name','quantity','width','height']:['B','C','E','F','G','H',...mode==='results'?[]:
    [...hinged?['kind','sashType','hinge','shape','M','fixedHeight','sashHeight']:['I','K','M','N','O','P','fixedJointCm'],'glassDescription','purchaseGlassDescription']],[mode,!!x,hinged])
  const choices=React.useMemo(()=>({...pack?.inputChoices,M:pack?.inputChoices?.M||pack?.barCases}),[pack])
  const outputs=!!x&&mode!=='entry'
  const ecSource=doc.metadata.ecSource
  const protectedRows=React.useMemo(()=>new Set((ecSource?.rows||[]).map(r=>'ec-'+ecSource.projectId+'-'+ecSource.orderId+'-'+r.rowId)),[ecSource])
  const glass=React.useMemo(()=>{
    const byId=new Map()
    if(fresh)for(const g of doc.serverSchedule?.glass||[]){
      if(!byId.has(g.itemId))byId.set(g.itemId,[])
      byId.get(g.itemId).push(g)
    }
    return byId
  },[fresh,doc.serverSchedule])
  const grid=React.useRef(null)
  const [viewport,setViewport]=useState({top:0,size:24})
  const [selection,select]=useState(null),[finding,setFinding]=useState(false)
  const past=React.useRef([]),future=React.useRef([]),mouse=React.useRef(null),expected=React.useRef(rows)
  const range=selection&&box(selection.a,selection.b)
  const valid=range&&range.r1<rows.length&&range.c1<keys.length
  const selected=valid?range:null
  React.useLayoutEffect(()=>{
    if(expected.current!==rows){
      past.current=[];future.current=[];select(null);beforeEdit.current=null;expected.current=rows
    }
  },[rows])
  const allowed=({r,c})=>!readonly&&!!rows[r]&&!!keys[c]&&!(protectedRows.has(rows[r].id)&&['B','C','E','F','G'].includes(keys[c]))
  const lookup=p=>grid.current?.querySelector('[data-cell="'+p.r+'-'+p.c+'"]')
  const mark=(a,b)=>{select({a,b});setFocus(b.r)}
  function go(p,extend=false){
    if(!rows[p.r])return
    mark(extend&&selected?selection.a:p,p)
    if(!lookup(p))grid.current.scrollTop=p.r*40
    requestAnimationFrame(()=>{const node=lookup(p);node?.scrollIntoView({block:'nearest',inline:'nearest'});grid.current?.focus({preventScroll:true})})
  }
  function searchFor(text){
    if(!text)return
    for(let i=0;i<rows.length;i++){
      const r=(i+focus+1)%rows.length,c=keys.findIndex(k=>String(value(rows[r],k)).toLowerCase().includes(text.toLowerCase()))
      if(c>=0){go({r,c});break}
    }
  }
  React.useLayoutEffect(()=>{
    const el=grid.current
    function measure(){
      if(!el.clientHeight)return
      const top=Math.floor(el.scrollTop/40),size=Math.ceil(el.clientHeight/40)
      setViewport(old=>old.top===top&&old.size===size?old:{top,size})
    }
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll',measure,{passive:true})
    return ()=>{observer.disconnect();el.removeEventListener('scroll',measure)}
  },[])
  // Keep the focused editor keyed and mounted even if it scrolls out of view.
  const start=Math.max(0,Math.min(viewport.top-10,rows.length-viewport.size-20))
  const end=Math.min(rows.length,start+viewport.size+22)
  const columns=2+keys.length+(outputs?12:0)+(readonly?0:1)
  function body(){
    const result=[]
    const spacer=(a,b)=>{if(b>a)result.push(<tr key={'gap:'+a} className="hd-gap" aria-hidden="true"><td colSpan={columns} style={{height:(b-a)*40}}/></tr>)}
    const line=i=>{
      const row=rows[i]
      result.push(<Line key={'row:'+row.id} {...{row,i,keys,choices,t,readonly,outputs}} locked={protectedRows.has(row.id)}
        first={selected&&i>=selected.r0&&i<=selected.r1?selected.c0:null} last={selected&&i>=selected.r0&&i<=selected.r1?selected.c1:null}
        onEdit={onEdit} onDelete={onDelete} result={fresh?x?.serverCalculatedRows?.[i]:null} glass={glass.get(row.id)}/>)
    }
    if(focus<start){spacer(0,focus);line(focus);spacer(focus+1,start)}
    else spacer(0,start)
    for(let i=start;i<end;i++)line(i)
    if(focus>=end&&focus<rows.length){spacer(end,focus);line(focus);spacer(focus+1,rows.length)}
    else spacer(end,rows.length)
    return result
  }
  function change(data,remember=true){
    if(readonly)return
    if(remember){past.current=[...past.current.slice(-39),rows];future.current=[]}
    expected.current=data
    update(x?{...doc,excelOrder:{...x,rows:data}}:{...doc,items:data})
  }
  function moveHistory(from,to){
    if(readonly||!from.current.length)return
    beforeEdit.current=null
    to.current.push(rows)
    const next=from.current.pop()
    setFocus(i=>Math.max(0,Math.min(i,next.length-1)))
    change(next,false)
  }
  function write(cells,replace){
    const data=rows.slice();let changed=false
    for(const p of cells){
      if(!allowed(p))continue
      const row=data[p.r],key=keys[p.c],v=String(p.value??'')
      if(String(value(row,key))===v)continue
      if(v&&choices[key]?.length&&!choices[key].includes(v))return false
      if(v&&['width','height','quantity','E','F','G'].includes(key)&&!Number.isFinite(Number(v)))return false
      data[p.r]=assign(row,key,v);changed=true
    }
    if(!changed)return 'unchanged'
    beforeEdit.current=null
    change(data,!replace)
  }
  function copyText(){
    if(!selected)return ''
    return rows.slice(selected.r0,selected.r1+1).map(row=>keys.slice(selected.c0,selected.c1+1).map(key=>value(row,key)).join('\t')).join('\n')
  }
  function clear(){
    if(selected)write(rows.slice(selected.r0,selected.r1+1).flatMap((row,i)=>keys.slice(selected.c0,selected.c1+1).map((key,j)=>({r:i+selected.r0,c:j+selected.c0,value:''}))))
  }
  // Keep the original raw value while the drawing follows edits in real time.
  const beforeEdit=React.useRef(null)
  function edit(i,key,v){
    const data=rows.slice(),row=data[i]
    const first=beforeEdit.current?.id!==row.id||beforeEdit.current?.key!==key
    if(first)beforeEdit.current={id:row.id,key,row}
    data[i]=assign(row,key,v)
    change(data,first)
  }
  const afterRemoval=React.useRef(null)
  React.useLayoutEffect(()=>{
    const index=afterRemoval.current
    afterRemoval.current=null
    if(index==null||!grid.current?.getClientRects().length)return
    grid.current.querySelector('tr[data-index="'+index+'"] [data-cell]:enabled')?.focus({preventScroll:true})
  },[rows.length])
  function remove(i){
    if(!window.confirm(t('حذف الصف؟','Remove this row?')))return
    const next=Math.max(0,Math.min(i,rows.length-2))
    afterRemoval.current=next
    setFocus(next)
    change(rows.filter((_,j)=>i!==j))
  }
  refs.current={edit,remove}
  const onEdit=React.useCallback((...args)=>refs.current.edit(...args),[])
  const onDelete=React.useCallback(i=>refs.current.remove(i),[])
  function paste(e){
    if(readonly||!e.target.dataset.cell)return
    const input=e.clipboardData.getData('text/plain').replace(/\r/g,'').replace(/\n$/,'')
    if(!e.fromStrip&&!/[\n\t]/.test(input)&&e.target.tagName!=='SELECT')return
    e.preventDefault()
    const [i,j]=e.target.dataset.cell.split('-').map(Number),data=rows.slice()
    for(const [offset,line] of input.split('\n').entries()){
      const index=i+offset
      const values=line.split('\t')
      if(index>=1000||(!x&&!data[index])||j+values.length>keys.length)return window.alert(t('النطاق أكبر من الجدول','Range exceeds the worksheet'))
      let row=data[index]||newRow(x)
      for(const [c,v] of values.entries()){
        const key=keys[j+c]
        if((protectedRows.has(row.id)&&['B','C','E','F','G'].includes(key))||(v&&choices[key]?.length&&!choices[key].includes(v)))return window.alert(t('قيمة غير متاحة أو خلية محمية','Invalid choice or protected cell')+' · '+(index+1))
        row=assign(row,key,v)
      }
      data[index]=row
    }
    change(data)
  }
  function navigate(e){
    if((e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing){
      const code=e.code
      if(['KeyY','KeyZ'].includes(code)){e.preventDefault();e.stopPropagation();return code==='KeyY'||e.shiftKey?moveHistory(future,past):moveHistory(past,future)}
      if(code==='KeyF'){e.preventDefault();e.stopPropagation();setFinding(true);return}
      if(code==='KeyD'&&selected){e.preventDefault();grid.current.closest(".hd-workspace")?.previousElementSibling?.querySelector('[data-tool='+(e.shiftKey?'up':'down')+']')?.click();return}
      if(selected&&code.startsWith('Arrow')){e.preventDefault();go({r:code==='ArrowUp'?0:code==='ArrowDown'?rows.length-1:selection.b.r,c:selection.b.c},e.shiftKey);return}
    }
    if(!e.target.dataset.cell||e.nativeEvent.isComposing||e.keyCode===229)return
    const [i,j]=e.target.dataset.cell.split('-').map(Number)
    if(e.key==='Escape'&&beforeEdit.current){
      e.preventDefault();e.stopPropagation()
      const origin=beforeEdit.current, row=rows[i], key=keys[j]
      beforeEdit.current=null
      if(!row||origin.id!==row.id||origin.key!==key||readonly||e.target.disabled)return
      const dimension=key==='width'||key==='height'
      const source=dimension?origin.row.dimensions:origin.row
      const restored={...(dimension?row.dimensions:row)}
      if(Object.hasOwn(source||{},key))restored[key]=source[key]
      else delete restored[key]
      const data=rows.slice()
      data[i]=dimension?{...row,dimensions:restored}:restored
      past.current.pop()
      change(data,false)
      e.target.select?.()
      return
    }
    const step=e.shiftKey?-1:1
    if(e.key==='Enter'||e.key==='Tab'){
      let y=i+(e.key==='Enter'?step:0),k=j+(e.key==='Tab'?step:0)
      if(k===keys.length){y++;k=0}else if(k<0){y--;k=keys.length-1}
      const dest=e.currentTarget.querySelector('[data-cell="'+y+'-'+k+'"]:enabled')
      if(dest){e.preventDefault();dest.focus();dest.select?.()}
      else if(rows[y]&&!e.currentTarget.querySelector('tr[data-index="'+y+'"]')){
        e.preventDefault()
        const prior=e.target
        grid.current.scrollTop=y*40
        setViewport(v=>({...v,top:y}))
        requestAnimationFrame(()=>{
          if(document.activeElement!==prior)return
          const next=grid.current?.querySelector('[data-cell="'+y+'-'+k+'"]:enabled')
          next?.focus();next?.select?.()
        })
      }
    }
  }
  return <>
    <div className="hd-tools"><strong>{t('الفتحات','Openings')} · {rows.length} · {t('سم','cm')}</strong>
      {x&&<select aria-label={t('العرض','View')} value={mode} onChange={e=>{select(null);setMode(e.target.value)}}>
        <option value="all">{t('المدخلات والنتائج','Inputs & results')}</option><option value="entry">{t('إدخال','Entry')}</option><option value="results">{t('المقاسات المحسوبة','Calculated sizes')}</option>
      </select>}
      {x&&!readonly&&<button disabled={rows.length>=1000} onClick={()=>change([...rows,newRow(x)])}>+ {t('فتحة','Opening')}</button>}
      {x&&!readonly&&<button disabled={rows.length>990} onClick={()=>change([...rows,...Array.from({length:10},()=>newRow(x))])}>+ 10 {t('صفوف','rows')}</button>}
    </div>
    {finding&&<input type="search" autoFocus placeholder={t('بحث في الجدول','Find in table')} onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();searchFor(e.target.value)}
      if(e.key==='Escape'){e.stopPropagation();setFinding(false)}
    }}/>}
    <SheetStrip host={grid} t={t} range={selected} focus={selected&&selection.b}
      disabled={readonly} editing={!!beforeEdit.current} pickers
      canUndo={!!past.current.length} canRedo={!!future.current.length}
      rowCount={rows.length} colCount={keys.length}
      read={({r,c})=>value(rows[r],keys[c])} allowed={allowed} write={write}
      identity={({r,c})=>rows[r]?.id+":"+keys[c]} serializable={({c})=>!choices[keys[c]]?.length}
      select={mark} actions={{undo:()=>moveHistory(past,future),redo:()=>moveHistory(future,past),find:()=>setFinding(true),
        clear,cut:clear,text:copyText,
        pasteText:text=>paste({fromStrip:true,target:lookup({r:selected.r0,c:selected.c0})||{dataset:{cell:selected.r0+'-'+selected.c0}},
          clipboardData:{getData:()=>text},preventDefault(){}}),
        edit:()=>lookup(selection.b)?.focus(),
        list:selected&&choices[keys[selection.b.c]]?.length?()=>{const el=lookup(selection.b);if(el&&!el.disabled){el.focus();el.showPicker?.()}}:false,
        accept:()=>{const el=lookup(selection.b);el?.blur();go({r:Math.min(rows.length-1,selection.b.r+1),c:selection.b.c})},
        jumpUp:()=>go({r:0,c:selection.b.c}),jumpDown:()=>go({r:rows.length-1,c:selection.b.c}),
        extendUp:()=>go({r:0,c:selection.b.c},true),extendDown:()=>go({r:rows.length-1,c:selection.b.c},true)}}/>
    <div className="hd-workspace">
    <div className="hd-grid hd-windowed" tabIndex={-1} ref={grid} onFocus={e=>{
      const cell=e.target.closest('td[data-sr]');if(!cell)return
      const p={r:+cell.dataset.sr,c:+cell.dataset.sc};mark(p,p)
    }} onBlur={()=>{if(beforeEdit.current){beforeEdit.current=null;select(old=>old&&{...old})}}} onPaste={paste} onKeyDown={navigate}
      onPointerDown={e=>{const cell=e.target.closest('td[data-sr]');mouse.current=cell&&e.pointerType==='mouse'?{r:+cell.dataset.sr,c:+cell.dataset.sc}:null}}
      onPointerOver={e=>{const cell=e.target.closest('td[data-sr]');if(mouse.current&&e.buttons===1&&cell)mark(mouse.current,{r:+cell.dataset.sr,c:+cell.dataset.sc})}}
      onCopy={e=>{if(selected&&(selected.r0!==selected.r1||selected.c0!==selected.c1)){e.preventDefault();e.clipboardData.setData('text/plain',copyText())}}}>
    <table><thead><tr><th rowSpan="2">#</th><th rowSpan="2">{t("شكل الفتحة وتفاصيلها","Opening details")}</th>{keys.map(k=><th key={k} rowSpan="2" className={'hd-c-'+k}>{t(...fields[k])}</th>)}
    {outputs&&resultTitles.map(label=><th colSpan="2" key={label[1]}>{t(...label)}</th>)}{!readonly&&<th rowSpan="2"/>}</tr>
    <tr>{outputs&&resultTitles.flatMap((_,i)=>[<th key={'w'+i}>{t('عرض','Width')}</th>,<th key={'h'+i}>{t('ارتفاع','Height')}</th>])}</tr></thead>
    <tbody>{body()}</tbody></table></div>
    {rows[focus]&&<Drawing row={rows[focus]} t={t}/>}</div>
  </>
}
