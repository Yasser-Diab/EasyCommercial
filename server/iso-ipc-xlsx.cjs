const ExcelJS=require('exceljs');
const setup=require('./iso-ipc-project.cjs');
const present=value=>value!==undefined&&value!==null&&value!=='';
async function excelPng(data){
 const fs=require('node:fs/promises'),path=require('node:path'),electron=require('electron');
 const dir=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'ipc-logo-'));
 try{
  const html=path.join(dir,'logo.html'),png=path.join(dir,'logo.png'),options=path.join(dir,'options.json');
  if(!/^data:image\/(?:webp|jpeg|svg\+xml);base64,[a-z\d+/]+=*$/i.test(data))throw Error('Invalid worksheet image');
  await fs.writeFile(html,'<!doctype html><img src="'+data+'">',{mode:0o600});
  if(electron.BrowserWindow){
   return (await require('../electron/certificate-print.cjs').printCertificate(html,{logoPng:true})).buffer;
  }
  await fs.writeFile(options,JSON.stringify({logoPng:true}));
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  const run=require('node:util').promisify(require('node:child_process').execFile);
  await run(electron,[path.join(__dirname,'../electron/certificate-print.cjs'),html,png,options],{windowsHide:true,timeout:30000,env});
  return await fs.readFile(png);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
}
async function write(model){
 const {iso}=model,config=iso.config,source=iso.source,totals=iso.totals,t=(ar,en)=>model.locale==='ar'?ar:en;
 const book=new ExcelJS.Workbook();book.creator=model.issuer.name;book.title='ISO-IPC '+model.officialNumber;
 const sum=(rows,key)=>rows.reduce((n,r)=>n+Math.round(Number(r[key]||0)*100),0)/100;
 const presentation=iso.presentation;
 const imageIds=new Map();
 async function logoId(data){
  if(!imageIds.has(data)){
   const extension=data.match(/^data:image\/(png|jpeg|webp);/i)[1].toLowerCase();
   const image=extension==='webp'?{buffer:await excelPng(data),extension:'png'}:{base64:data,extension};
   imageIds.set(data,book.addImage(image));
  }
  return imageIds.get(data);
 }
 const title=c=>(present(c.rate)?Number(c.rate).toFixed(model.percentagePrecision)+'% ':'')+(c.label||model.labels[c.category]||t('تسوية','Adjustment'));
 const financialHeaders=[t('البيان','Description'),t('السابق','Previous'),t('الحالي','Current'),t('التراكمي','Cumulative')];
 const summary=()=>[...iso.categories.filter(r=>r.previous||r.current||r.cumulative).map(r=>[r.label,r.previous,r.current,r.cumulative]),[t('إجمالي الأعمال','Total work'),totals.previous,totals.current,totals.cumulative],...iso.financial.filter(r=>r.previous||r.current||r.cumulative).map(r=>[title(r),r.previous,r.current,r.cumulative]),[t('الإجمالي بعد التسوية','Total after settlement'),totals.previous_earned,totals.current_earned,totals.cumulative_earned],...(totals.ordinary_collections?[[t('إجمالي ما سبق صرفه','Payments received'),totals.previous_collections,totals.current_collections,totals.ordinary_collections]]:[]),[t('المستحق للصرف','Net payable'),null,totals.current_payable,totals.cumulative_payable]];
 const basic=[[t('العميل','Client'),model.identities.customer],[t('المشروع','Project'),model.identities.project],[t('العقد','Contract / PO'),source.header.contract_ref||source.project.contract_ref],[t('تاريخ الإصدار','Issue date'),(source.issued_at||source.header.issue_date||source.header.work_to||'').slice(0,10)],[t('نهاية الأعمال','Work cutoff'),source.header.work_to],[t('الاستشاري','Consultant'),config.consultant_name],[t('المالك','Owner'),config.owner_name],[t('المقاول','Contractor'),config.contractor_name]].filter(([,v])=>present(v));
 const contract=present(config.contract_value)?Number(config.contract_value)+Number(config.vo_total||0)+Number(config.additional_vo_total||0):null;
 const contractRows=[[t('قيمة العقد','Contract value'),config.contract_value],[t('قيمة الأوامر التغييرية','VO value'),config.vo_total],[t('الأوامر التغييرية الإضافية','Additional VO value'),config.additional_vo_total],[t('العقد بعد الأوامر التغييرية','Contract including VOs'),contract],[t('قيمة العقد المعدلة','Revised contract value'),config.revised_contract_value],[t('الأعمال المستحدثة SWI','SWI value'),config.swi_value],[t('توقيع العقد','Contract date'),source.project.contract_date],[t('بدء التنفيذ','Start date'),config.start_date],[t('مدة التنفيذ','Contract duration'),config.contract_duration],[t('الانتهاء التعاقدي','Contract completion'),config.contract_end],[t('المدة الإضافية','Extension duration'),config.extension_duration],[t('الانتهاء المعدل','Revised completion'),config.revised_end]].filter(([,v])=>present(v)).map(([label,value])=>[label,/^[0-9.]+$/.test(String(value))?Number(value):value]);
 const schedules=iso.sections.length?iso.sections:[{title:t('المستندات الداعمة','Supporting documents'),kind:'supporting'}];
 for(const section of schedules){
  const wide=section.kind==='details',columns=wide?15:6;
  const sheet=book.addWorksheet(section.title.replace(/[\[\]*?:/\\]/g,' ').slice(0,27)+' '+(book.worksheets.length+1),{views:[{rightToLeft:model.locale==='ar'}],pageSetup:{paperSize:wide&&iso.detailPaper!=='A4'?8:9,orientation:wide?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.3,right:.3,top:.3,bottom:.3,header:.1,footer:.1}}});
  const merged=(text,bold=false)=>{const row=sheet.addRow([text]);sheet.mergeCells(row.number,1,row.number,columns);row.alignment={vertical:'middle',wrapText:true};row.font={name:'Arial',size:bold?12:10,bold};row.height=Math.max(22,Math.ceil(String(text||'').length/(wide?150:80))*15);return row;};
  sheet.getRow(1).height=52;
  const logos=setup.logoRoles(iso,section.kind);
  for(let i=0;i<logos.length;i++){const id=await logoId(iso.logos[logos[i]].data_uri);sheet.addImage(id,{tl:{col:i*columns/Math.max(1,logos.length),row:0},ext:{width:110,height:48}});}
  merged(section.title,true);merged(t('مستخلص رقم ','Certificate no. ')+model.officialNumber+' · '+model.currency);
  if(model.watermark)merged(model.approved?model.watermark:t('غير معتمد — للمراجعة والاعتماد','Unapproved — for review and approval'));
  for(const values of basic){const row=sheet.addRow(values);sheet.mergeCells(row.number,2,row.number,columns);row.alignment={wrapText:true,vertical:'middle'};row.height=24;}
  const widths=wide?[11,19,30,8,8,7,10,6,12,10,10,10,15,15,15]:Array(columns).fill(16);
  function tableSpans(count) {
   if(count===4&&columns===6)return [3,1,1,1];
   if(count===5&&columns===6)return [2,1,1,1,1];
   return Array.from({length:count},(_,i)=>Math.floor(columns/count)+(i<columns%count?1:0));
  }
  const addTable=(headers,rows,signing=false)=>{
   sheet.addRow([]);
   const spans=tableSpans(headers.length);
   const append=(values,heading=false)=>{
    const row=sheet.addRow([]);
    let col=1,lines=1;
    values.forEach((value,index)=>{
     const span=spans[index]||1,cell=row.getCell(col);
     cell.value=value??null;
     if(span>1)sheet.mergeCells(row.number,col,row.number,col+span-1);
     cell.font={name:'Arial',size:10,bold:heading};
     cell.alignment=signing?{vertical:heading?'middle':'bottom',horizontal:'center',wrapText:true}:{vertical:'middle',wrapText:true};
     cell.border={bottom:{style:'hair',color:{argb:'FFBFD2D7'}}};
     if(heading)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE5EEF1'}};
     if(typeof value==='number')cell.numFmt=wide&&[9,10,11].includes(index)?(model.percentagePrecision?'0.'+'0'.repeat(model.percentagePrecision):'0'):'#,##0.00';
     const width=signing?widths.slice(col-1,col-1+span).reduce((sum,w)=>sum+w,0):wide?widths[index]:span*16;
     const parts=String(value??'').split('\n').map(v=>Math.max(1,Math.ceil(v.length/Math.max(1,width-2))));
     lines=Math.max(lines,signing?parts.reduce((sum,n)=>sum+n,0):Math.max(...parts));
     col+=span;
    });
    row.height=Math.max(heading?32:36,lines*14+8);
    return row;
   };
   const heading=append(headers,true);sheet.pageSetup.printTitlesRow=wide?heading.number+':'+heading.number:'2:3';for(const values of rows)append(values);
  };
  const recipient=()=>{const p=presentation.recipient;const lines=[p.organization,p.department,p.attention,p.address].filter(Boolean);if(lines.length)merged(t('مرسل إلى: ','Submitted to: ')+lines.join(' · '));};
  const copies=()=>{if(presentation.copies.length)addTable([t('النسخ المرسلة إلى','Distribution / copies'),t('المستلم','Recipient'),t('نوع النسخة','Copy type')],presentation.copies.map((p,i)=>[(i+1)+'. '+p.department,p.recipient,t(p.kind==='original'?'الأصل':'نسخة',p.kind==='original'?'Original':'Copy')]));};
  function signatureRule(count,signers){
   // Excel uses character units. At Arial 10pt, 18 underscores span about
   // 35 mm. Leave a gutter so the rule stays on one line in the narrowest cell.
   let offset=0;
   const capacity=Math.min(...tableSpans(count).map(span=>{
    const start=offset;
    offset+=span;
    return widths.slice(start,offset).reduce((sum,width)=>sum+width,0);
   }));
   const desired=Math.max(18,...signers.map(p=>Array.from(p.name||p.title||'').length+3));
   return '_'.repeat(Math.min(desired,Math.floor((capacity-2)*0.94)));
  }
  const signatureTables=()=>{
   const kind=setup.mode(section,presentation);
   if(!kind)return;
   if(kind==='approval'){
    const keys=setup.approvalKeys,people=keys.map(key=>presentation.approvals[key]);
    const rule=signatureRule(keys.length,people);
    addTable(keys.map((key,i)=>t(i<4?'مراجعة':key==='payment_authority'?'إذن الدفع':'الاعتماد',i<4?'Review':key==='payment_authority'?'Payment authorization':'Approval')),[
     people.map(p=>[p.name,p.title,'',rule].join('\n')),
     keys.map(key=>[setup.label(key==='payment_authority'?'main_contractor':key,model.locale),key==='payment_authority'?presentation.parties.main_contractor.company:presentation.parties[key]?.company].filter(Boolean).join('\n'))
    ],true);
   }else{
    const parties=setup.partyList(presentation,model.locale);
    const rule=signatureRule(parties.length,parties.flatMap(p=>setup.roles.map(role=>p[role])));
    addTable(parties.map(p=>[p.label,p.company].filter(Boolean).join('\n')),setup.roles.map(role=>
     parties.map(p=>[setup.label(role,model.locale),p[role].name,p[role].title,rule].filter(Boolean).join('\n'))
    ),true);
   }
  };
  if(['cover','letter'].includes(section.kind))recipient();
  if(wide){
   const headers=t(['الموقع','نوع العمل','الأعمال','العرض سم','الارتفاع سم','العدد','الكمية','الوحدة','السعر','النسبة السابقة %','النسبة الحالية %','النسبة التراكمية %','القيمة السابقة','القيمة الحالية','القيمة التراكمية'],['Location','Work type','Works','Width cm','Height cm','Count','Quantity','Unit','Rate','Previous %','Current %','Cumulative %','Previous value','Current value','Cumulative value']);
   addTable(headers,section.rows.map(r=>[[r.building_unit,r.floor_apartment].filter(Boolean).join(' / '),r.work_type,r.description+(r.stage?'\n'+(r.stage==='delivered'?t('أعمال موردة (تشوينات)','Materials on site'):t('مركّب','Installed')):''),r.width,r.height,r.count,r.billed_quantity,r.unit,r.rate,r.previous_progress,r.current_progress,r.cumulative_progress,r.previous,r.current,r.cumulative]));
   const total=sheet.addRow([t('الإجمالي','Total'),null,null,null,null,section.rows.reduce((n,r)=>n+Number(r.count||0),0),null,null,null,null,null,null,sum(section.rows,'previous'),sum(section.rows,'current'),sum(section.rows,'cumulative')]);total.font={name:'Arial',bold:true,size:10};for(const index of [13,14,15])total.getCell(index).numFmt='#,##0.00';
  }else if(section.kind==='cover'||section.kind==='supporting'){
   addTable([t('المحتويات','Contents'),t('المرجع','Reference')],[...iso.sections.filter(s=>s.kind!=='cover').map(s=>[s.title]),...iso.appendices.map(a=>[a.label,a.type])]);if(config.cover_notes)merged(config.cover_notes);copies();
  }else if(section.kind==='payments'){
   addTable([t('التاريخ','Date'),t('المرجع','Reference'),t('النوع','Type'),t('الحالة','Status'),t('القيمة','Amount')],model.receipts.map(r=>[(r.received_date||r.received_at||r.date||'').slice(0,10),r.reference,model.labels[r.kind||r.type]||r.kind||r.type,model.labels[r.status]||r.status,r.amount]));
  }else if(section.kind==='settlement'){
   addTable([t('البند','Item'),t('أساس الحساب','Calculation base'),...financialHeaders.slice(1)],[[t('قيمة الأعمال','Work value'),null,totals.previous,totals.current,totals.cumulative],...iso.financial.filter(c=>c.previous||c.current||c.cumulative).map(c=>[title(c),[present(c.base)?Number(c.base).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'',model.labels[c.basis==='work'?'gross':c.basis]||c.basis||''].filter(Boolean).join(' '),c.previous,c.current,c.cumulative]),...(totals.advance_receipts?[[t('دفعات مقدمة مستلمة','Advance payments received'),null,null,null,totals.advance_receipts]]:[]),...(totals.advance_remaining?[[t('المتبقي من الدفعة المقدمة','Advance balance'),null,null,null,totals.advance_remaining]]:[]),[t('الإجمالي بعد التسوية','Total after settlement'),null,totals.previous_earned,totals.current_earned,totals.cumulative_earned],...(totals.ordinary_collections?[[t('إجمالي المدفوعات','Payments received'),null,totals.previous_collections,totals.current_collections,totals.ordinary_collections]]:[]),[t('المستحق للصرف','Net payable'),null,null,totals.current_payable,totals.cumulative_payable]]);
  }else{
   if(section.kind==='summary')for(const row of contractRows)sheet.addRow(row);
   if(section.kind==='letter'){merged(t('تحية طيبة وبعد،','Dear Sir / Madam,'));merged(config.letter_intro||t('نرفق المستخلص للأعمال حتى تاريخ ','Please find the certificate for work through ')+source.header.work_to);}
   addTable(financialHeaders,summary());
  }
  if(!wide&&!['cover','supporting','payments'].includes(section.kind)){
   merged(iso.words,true);if(section.kind==='letter')merged(t('نرجو التكرم بالمراجعة واتخاذ اللازم. وتفضلوا بقبول وافر الاحترام.','Submitted for review and the necessary action. Yours faithfully.'));


  }
  signatureTables();if(section.kind==='summary')copies();
  sheet.columns.forEach((col,i)=>col.width=widths[i]);
  sheet.headerFooter.oddFooter='&L'+model.identities.project+'&C&P / &N&R'+model.currency;
  sheet.printArea='A1:'+String.fromCharCode(64+columns)+sheet.rowCount;
 }
 return Buffer.from(await book.xlsx.writeBuffer());
}
module.exports={write,excelPng};
