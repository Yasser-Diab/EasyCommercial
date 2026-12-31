import React,{useContext,useState} from 'react'
import {ArrowDownWideNarrow,List,LayoutGrid,ListFilter,Network} from 'lucide-react'
import {CardServices} from './card-output.jsx'
import './card-view.css'

export function useCardView(screen,t,sorts=['newest','oldest','name']){
  const {desktopKey}=useContext(CardServices)
  const storage=desktopKey+':view:'+screen
  const [state,set]=useState(()=>{
    try{return {storage,...JSON.parse(localStorage.getItem(storage))}}catch{return {storage}}
  })
  const current=state.storage===storage?state:{}
  const sort=sorts.includes(current.sort)?current.sort:sorts[0]
  const layout=current.layout==='list'?'list':screen==='hd-estimates'&&current.layout==='tree'?'tree':'grid'
  const filter=current.filter||''
  function update(change,reset){
    const next={storage,sort,layout,filter,...change}
    set(next)
    if(desktopKey)try{localStorage.setItem(storage,JSON.stringify({sort:next.sort,layout:next.layout}))}catch{}
    reset?.()
  }
  function tools(filters=[],reset,all=t('كل الحالات','All statuses')){
    const labels={numberDesc:t('الرقم تنازليًا','Number ↓'),default:t('الترتيب المخصص','Custom order'),newest:t('الأحدث','Newest'),oldest:t('الأقدم','Oldest'),name:t('الاسم','Name'),project:t('المشروع','Project'),customer:t('العميل','Customer'),reference:t('الرقم','Number'),loading:t('نسبة التحميل','Loading progress'),installation:t('نسبة التركيب','Installation progress'),amount:t('المبلغ الأعلى','Highest amount'),due:t('أقرب موعد','Earliest due')}
    return <div className="ec-view-bar" data-localized data-card-screen={screen}>
      {filters.length>0&&<label><ListFilter size={17}/><select aria-label={t('تصفية','Filter')} value={filter} onChange={e=>update({filter:e.target.value},reset)}>
        <option value="">{all}</option>{filters.map(([value,title])=><option key={value} value={value}>{title}</option>)}
      </select></label>}
      <label><ArrowDownWideNarrow size={17}/><select aria-label={t('ترتيب حسب','Sort by')} value={sort} onChange={e=>update({sort:e.target.value},reset)}>
        {sorts.map(key=><option key={key} value={key}>{labels[key]}</option>)}
      </select></label>
      <div role="group" aria-label={t('طريقة العرض','View mode')}>
        {[['grid',LayoutGrid,t('بطاقات','Grid')],['list',List,t('قائمة','List')],...(screen==='hd-estimates'?[['tree',Network,t('شجرة','Tree')]]:[])].map(([key,Icon,title])=>
          <button key={key} type="button" title={title} aria-label={title} aria-pressed={layout===key} onClick={()=>update({layout:key})}><Icon size={18}/></button>)}
      </div>
    </div>
  }
  // Used for registers which already loaded their complete set of records.
  function arrange(items,{name,amount,date,status}={}){
    let list=(items||[]).filter(item=>!filter||status?.(item)===filter)
    if(sort==='name'&&name)list.sort((a,b)=>String(name(a)||'').localeCompare(String(name(b)||''),undefined,{numeric:true,sensitivity:'base'}))
    else if(sort==='amount'&&amount)list.sort((a,b)=>amount(b)-amount(a))
    else if((sort==='oldest'||sort==='newest')&&date){
      const byDate=(a,b)=>String(date(a)||'').localeCompare(String(date(b)||''),undefined,{numeric:true}) || Number(a.id)-Number(b.id)
      list.sort((a,b)=>sort==='oldest'?byDate(a,b):byDate(b,a))
    }
    return list
  }
  return {sort,layout,filter,tools,arrange,params:{card_sort:sort,card_filter:filter||undefined}}
}
