import {useState} from 'react';
import {ErrorMessage,useAction} from './shared.jsx';
import {newKey} from '../certificates/shared.jsx';
import {useUnsavedChanges} from '../unsaved-changes.js';
import DataEntryGrid from '../data-entry-grid.jsx';
import {openingDescription} from './terminology.js';

export default function LoadingExtras({order,endpoint,request,t,can,reload}){
  const [settings,setSettings]=useState(order.loading_settings||{enabled:false,rows:[]});
  const [saved,setSaved]=useState(false),[dirty,setDirty]=useState(false),[version,setVersion]=useState(order.loading_settings_version);
  useUnsavedChanges(dirty,{navigation:true});
  const action=useAction(request,result=>{setSaved(true);setDirty(false);setVersion(result.loading_settings_version);reload();});
  const change=next=>{setSettings(next);setSaved(false);setDirty(true);};
  const disabled=!can('edit')||action.busy;
  const createRows=count=>Array.from({length:count},()=>({id:newKey(),label:'',unit:'Pcs',quantity:'',order_item_id:null,per_opening:false,notes:''}));
  const noteRows=order.items.map(item=>{const tech=item.specification?.technical||{};return {id:item.id,label:openingDescription(item.specification),tag:tech.tag||'',location:tech.location||[tech.building,tech.floor,tech.room].filter(Boolean).join(' / '),notes:settings.item_notes?.[item.id]||''};});
  return <details className="ops-loading-extras"><summary>{t('بنود وملاحظات التحميل','Loading items and notes')}</summary>
    <form className="pc-stack" onSubmit={event=>{event.preventDefault();action.run(endpoint+'/loading-settings','PATCH',{...settings,version});}}>
      <fieldset disabled={disabled} className="pc-stack">
        <h4>{t('ملاحظات بنود أمر التشغيل — اختياري','Work-order item notes — optional')}</h4>
        <DataEntryGrid {...{t,disabled}} rows={noteRows} storageKey={'loading-item-notes-'+order.id} columns={[{key:'label',label:t('البيان','Description'),editable:false,width:320},{key:'tag',label:'Tag',editable:false,width:110},{key:'location',label:t('الموقع','Location'),editable:false,width:200},{key:'notes',label:t('ملاحظات (اختياري)','Notes (optional)'),width:340}]} canRemove={()=>false} onChange={next=>change({...settings,item_notes:Object.fromEntries(next.map(row=>[row.id,row.notes]))})}/>
        <h4>{t('بنود التحميل الإضافية','Additional loading items')}</h4>
        <label className="pc-check"><input type="checkbox" checked={settings.enabled} onChange={event=>change({...settings,enabled:event.target.checked})}/>{t('إظهار البنود الإضافية في أمر التحميل','Include additional items in the loading order')}</label>
        <DataEntryGrid {...{t,disabled,createRows}} rows={settings.rows} storageKey={'loading-extra-items-'+order.id} columns={[{key:'label',label:t('البيان','Description'),width:250},{key:'unit',label:t('الوحدة','Unit'),width:100},{key:'quantity',label:t('الكمية','Quantity'),type:'number',width:120},{key:'order_item_id',label:t('الفتحة المرتبطة','Related opening'),width:280,options:[{value:'',label:t('عام للأمر','General order item')},...order.items.map(item=>({value:item.id,label:openingDescription(item.specification)+' · '+(item.specification.technical.tag||'')}))]},{key:'per_opening',label:t('لكل فتحة','Per opening'),width:110,options:[{value:true,label:t('نعم','Yes')},{value:false,label:t('لا','No')}]},{key:'notes',label:t('ملاحظات (اختياري)','Notes (optional)'),width:260}]} onChange={rows=>change({...settings,rows})} onInsert={(before,count)=>{const rows=[...settings.rows],at=rows.findIndex(row=>row.id===before);rows.splice(at<0?rows.length:at,0,...createRows(count));change({...settings,rows});}}/>
        <button className="primary" type="submit" disabled={action.busy}>{t('حفظ بنود وملاحظات التحميل','Save loading items and notes')}</button>
      </fieldset>
      <ErrorMessage error={action.error}/>{saved&&<p role="status">{t('تم الحفظ لهذا الأمر.','Saved for this work order.')}</p>}
    </form>
  </details>;
}
