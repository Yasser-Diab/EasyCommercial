import {useEffect,useState} from 'react';
const roles={frame:['الحلق','Frame'],leaf:['الضلفة','Leaf'],fixed:['قطاع الثابت','Fixed section'],screen:['السلك','Screen'],glass:['الزجاج','Glass'],accessory:['إكسسوار','Accessory']};
const label=r=>[r.code,r.name,r.system].filter(Boolean).join(' · ');
export function Picker({path,request,t,role,onChange,value,report,frame,family,system}){
 const [editing,toggle]=useState(false),[term,search]=useState(''),[options,setOptions]=useState(null);
 useEffect(()=>{
   if(!editing)return;
   const c=new AbortController();
   setOptions(null);
   const timer=setTimeout(()=>{
     const params=new URLSearchParams({q:term,kind:['accessory','glass'].includes(role)?role:'profile'});
     if(['frame','leaf','screen'].includes(role))params.set('role',role);
     if(system&&family&&['accessory','glass'].includes(role)){params.set('family',family);params.set('shared','1')}
      if(family&&['frame','leaf'].includes(role))params.set('family',family);
     if(system&&!['accessory','glass'].includes(role))params.set('system',system);
     if(role==='leaf'&&frame)params.set('system',frame.system);
     if(role==='fixed')params.set('role','fixed');
     request(path+'/hendasa/materials?'+params,{signal:c.signal}).then(data=>{
       if(!c.signal.aborted)setOptions(system?data.filter(r=>!r.spec?.family||r.spec.family==='shared'||r.spec.family===family):data);
     }).catch(err=>{if(!c.signal.aborted){setOptions([]);report(err);}});
   },180);
   return()=>{clearTimeout(timer);c.abort();};
 },[term,role,editing,path,request,frame,family,system]);
 const name=t(...roles[role]);
 return <div style={{minWidth:0}}>
   <small>{name}</small>
   {!editing?<button type="button" style={{display:'block',width:'100%',height:'auto',whiteSpace:'normal',overflowWrap:'anywhere'}} onClick={()=>toggle(true)}>{value?label(value):t('اختر من هندسة','Choose from HD')}</button>:
   <div className="pc-stack">
     <input autoFocus aria-label={name} placeholder={t('كود أو اسم القطاع أو النظام','Search code, name or system')} value={term}
      onChange={e=>search(e.target.value)} onKeyDown={e=>{
        if(e.key==='Escape'){e.stopPropagation();toggle(false);}
        if(e.key==='ArrowDown'){e.preventDefault();e.currentTarget.nextElementSibling?.focus();}
        if(e.key==='Enter'){e.preventDefault();if(options?.length===1){onChange(options[0]);toggle(false);}}
      }}/>
     {options?.length?<select size={Math.min(6,Math.max(2,options.length))} aria-label={name+' HD'} onClick={e=>{
       const r=options.find(v=>v.id===e.currentTarget.value);if(r){onChange(r);toggle(false);}
     }} onKeyDown={e=>{
       if(e.key==='Enter'){e.preventDefault();const r=options.find(v=>v.id===e.currentTarget.value);if(r){onChange(r);toggle(false);}}
     }} style={{height:'auto',maxWidth:'100%'}}>{options.map(r=><option value={r.id} key={r.id}>{label(r)}</option>)}</select>
      :<small>{options?t('لا توجد نتائج','No matches'):'…'}</small>}
     <button type="button" onClick={()=>toggle(false)}>{t('إلغاء','Cancel')}</button>
   </div>}
 </div>;
}
export default function HendasaMaterials({data,path,request,t,can,send,url,busy,dirty,change,report}){
 const [draft,setDraft]=useState(null);
 if(!data.groups.length||!data.connected||!data.complete)return null;
 const editable=can('edit')&&!data.issues.includes('started');
 const update=(g,key,r)=>{
   const selected={...(draft?.[g.key]||g.selected)};
   if(r)selected[key]=r;else delete selected[key];
   if(key==='frame'&&selected.leaf?.system!==r?.system)delete selected.leaf;
   change(true);setDraft({...draft,[g.key]:selected});
 };
 async function save(){
   const groups=data.groups.map(g=>({key:g.key,selected:Object.fromEntries(Object.entries(draft?.[g.key]||g.selected).map(([k,r])=>[k,{id:r.id,revision:r.revision}]))}));
   if(await send(url+'/materials',{groups,digest:data.digest},t('تم حفظ اختيارات هندسة','HD materials saved'))){change(false);setDraft(null);}
 }
 return <div className="pc-stack">
   <small>{t('اختر مرة واحدة لكل مجموعة متطابقة. تصل المقاسات والخامات للمراجعة في ملاحظات مسودة هندسة.','Choose once per matching group. HD receives the measurements and materials in the draft notes for review.')}</small>
   {data.groups.map((g,index)=>{
     const selected=draft?.[g.key]||g.selected;
     const extras=Object.keys(selected).filter(k=>k.startsWith('accessory'));
     const next=Array.from({length:10},(_,i)=>'accessory'+i).find(k=>!selected[k]);
     return <details className="pc-panel" key={g.key} open={index===0&&editable&&data.groups.length===1}>
       <summary><b>{[g.profile,g.glass,g.locks].filter(Boolean).join(' · ')}</b> · {g.count} {g.valid&&!dirty?'✓':''}</summary>
       {g.pinned&&<small>{t('خامات مثبتة بمواصفات أمر التشغيل','Materials linked in work order specifications')} · {g.worksheet}</small>}
        {editable&&!g.pinned?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(210px,100%),1fr))',gap:10}}>
        {[...g.slots,...extras,...(next?[next]:[])].map(k=><div key={k}>
          <Picker {...{path,request,t,report}} frame={selected.frame} family={g.family} value={selected[k]} role={k.startsWith('accessory')?'accessory':k} onChange={r=>update(g,k,r)}/>
          {extras.includes(k)&&<button type="button" onClick={()=>update(g,k,null)}>{t('إزالة','Remove')}</button>}
        </div>)}
       </div>:Object.values(selected).map(r=><p key={r.id}>{label(r)}</p>)}
     </details>;
   })}
   {dirty&&<div className="pc-toolbar"><button type="button" disabled={busy} onClick={save}>{t('حفظ ربط الخامات','Save material selections')}</button>
     <button type="button" disabled={busy} onClick={()=>{change(false);setDraft(null);}}>{t('تجاهل تغيير الخامات','Discard material changes')}</button></div>}
 </div>;
}
