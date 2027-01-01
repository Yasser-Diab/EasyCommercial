// The screen and exports apply the same filters and sum integer piastres.
export function customerTable(records,query){
  const matches=(choice,n)=>!choice||choice==='all'||(choice==='yes')===(n>0);
  const entries=records.filter(c=>matches(query.approved,c.approved)&&matches(query.open,c.open)&&
    matches(query.has_projects,c.projects)&&matches(query.openings,c.openings)&&(!query.balance||query.balance==='all'||
    (c.balance>0?'due':c.balance<0?'credit':'settled')===query.balance));
  const ar=query.locale!=='en',t=(a,b)=>ar?a:b;
  const names={payment:t('دفعة','Payment'),price_offer:t('عرض سعر','Offer'),invoice:t('فاتورة','Invoice'),
    work:t('أمر تشغيل','Work order'),progress_certificate:t('مستخلص','Certificate'),loading:t('أمر تحميل','Loading order'),delivery:t('إذن تسليم','Delivery')};
  const money=n=>(n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const sum=k=>entries.reduce((n,c)=>n+c[k],0);
  const compact=query.compact==='1';
  return {title:t('تقرير العملاء','Customer report'),columns:[t('الكود','Code'),t('العميل','Customer'),t('آخر حركة','Last activity'),t('نوع الحركة','Activity'),
    t('المشروعات','Projects'),...compact?[]:[t('فواتير معتمدة','Approved invoices'),t('أوامر مفتوحة','Open orders'),t('بنود التشغيل','Work items')],t('الرصيد (ج.م.)','Balance (EGP)')],
    rows:entries.map(c=>[c.code,c.name,c.last||'—',c.activity.split(',').map(k=>names[k]||'—').join(' / '),c.projects,
      ...compact?[]:[c.approved,c.open,c.openings],money(c.balance)]),
    totals:[t('الإجمالي','Total'),entries.length,'','',sum('projects'),...compact?[]:[sum('approved'),sum('open'),sum('openings')],money(sum('balance'))]};
}
