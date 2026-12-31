const {toMinor}=require('../certificate-valuation.cjs');
module.exports=function letter({model,input,fields,c,fmt,date,other}){
  const {letter:v}=c,totals=input.totals||{},company=c.company||model.issuer.name;
  const person=c.signatories[0]||model.signatures[0]||{};
  const signer={name:v.name||person.name||'',title:v.position||(v.name&&v.name!==person.name?'':person.title)||''};
  const money=value=>fmt(value||0,2,2)+' '+model.currency;
  const additions=(totals.components||[]).reduce((n,x)=>n+Math.max(0,toMinor(x.amount)),0)/100;
  const collections=Number(totals.current_collections||0)-Number(totals.current_reversed_advance_recovery||0);
  const deductions=(totals.components||[]).reduce((n,x)=>n+Math.max(0,-toMinor(x.amount)),0)/100;
  const data={number:model.officialNumber,date:date(model.issueDate),client:model.identities.customer,
    project:model.identities.project,contract:fields.get('contract_ref')||input.header?.contract_ref,
    gross:money(totals.current),additions:money(additions),collections:money(collections),deductions:money(deductions),previous:money(totals.previous),
    net:money(totals.current_payable),outstanding:money(totals.cumulative_payable),company,
    signatory:signer.name,position:signer.title};
  const languages=v.language==='report'?other?'both':model.locale:v.language;
  const blocks=[];
  for(const lang of languages==='both'?['ar','en']:[languages]){
    const ar=lang==='ar',t=(a,b)=>ar?a:b,dir=ar?'rtl':'ltr';
    const tokens={...data,recipient:v.recipient||data.client||t('المعنيون','Sir or Madam'),
      contractClause:data.contract?t(' بموجب العقد رقم ',' under contract ')+data.contract:''};
    const expand=part=>part.replace(/\{([a-zA-Z]+)\}/g,(s,k)=>Object.hasOwn(tokens,k)?tokens[k]??'':s);
    // Split the template before substituting user-supplied names or contract text.
    const template=ar?v.bodyAr:v.bodyEn;
    let [opening,...tail]=template.split('{amounts}');
    let closing=tail.join('');
    if(!tail.length){
      // Preserve wording in existing templates without an explicit table marker.
      const paragraphs=opening.split(/\n\s*\n/);
      if(paragraphs.length>1){
        const end=paragraphs.findIndex((p,i)=>i>0&&/^(?:نرجو|وتفضلوا|please review|we kindly|yours|sincerely|regards)/i.test(p.trim()));
        closing=paragraphs.splice(end<0?paragraphs.length-1:end).join('\n\n');
        opening=paragraphs.join('\n\n');
      }
    }
    const start=blocks.length;
    const prose=(text,ending=false)=>{
      for(const paragraph of expand(text).trim().split(/\n\s*\n/).filter(Boolean)){
        for(const part of paragraph.match(/.{1,450}(?:\s+|$)|.{1,450}/gs)||[])
          blocks.push({note:part.trim(),dir,letter:true,ending});
      }
    };
    prose(opening);
    if(v.amounts!==false){
      const entries=[
        [t('قيمة أعمال الفترة','Current gross claim'),totals.current],
        ...(additions?[[t('الإضافات والضرائب','Additions and taxes'),additions]]:[]),
        ...(deductions?[[t('الاستقطاعات','Deductions'),-deductions]]:[]),
        ...(collections?[[t('صافي التحصيلات','Net collections'),-collections]]:[]),
        [t('صافي المستحق عن الفترة','Net requested this period'),totals.current_payable]
      ];
      const cols=[{key:'label',label:t('البيان','Description'),align:'start',weight:38,width:65},
        {key:'amount',label:t('القيمة','Amount')+' ('+model.currency+')',align:'center',weight:20,width:35,kind:'money'}];
      const rows=entries.map(([label,amount],i)=>({values:{label,amount:Number(amount||0)},style:i===entries.length-1?'total':''}));
      const previous=totals.previous?[t('قيمة الأعمال المعتمدة سابقًا','Previously certified work'),data.previous]:null;
      blocks.push({cols,rows,previous,letterAmounts:true,dir});
    }
    prose(closing,true);
    if(blocks.length===start)continue;
    Object.assign(blocks[start],{correspondence:true,newPage:start>0,letterDate:data.date,
      subject:c.columns.sections.letter.label||''});
    if(v.signature!=='none'){
      blocks.push({people:signer.name||signer.title?[signer]:[{title:t('المفوض بالتوقيع','Authorized signatory')}],
        stamp:v.stamp?t('الختم','Stamp'):'',signature:v.signature,dir,
        company:c.flags.company?company:'',letterSign:true});
    }
  }
  return blocks;
};
