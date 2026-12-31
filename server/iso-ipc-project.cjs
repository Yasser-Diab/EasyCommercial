const {str,parse,encode,fail}=require('./certificate-access.cjs');
const partyKeys=['contractor','consultant','owner','client','main_contractor'];
const roles=['technical_office','construction_manager','project_manager'];
const approvalKeys=['contractor','consultant','owner','finance','payment_authority','approval'];
const sectionKeys=['cover','summary','payments','letter','invoice_summary','details','work_types','settlement'];
const labels={contractor:['المقاول','Contractor'],consultant:['الاستشاري','Consultant'],owner:['المالك','Owner'],client:['العميل','Client'],main_contractor:['المقاول الرئيسي','Main contractor'],technical_office:['المكتب الفني','Technical office'],construction_manager:['مدير التنفيذ','Construction manager'],project_manager:['مدير المشروع','Project manager'],finance:['الإدارة المالية','Finance'],payment_authority:['إذن الدفع','Payment authorization'],approval:['الاعتماد','Approval']};
const person=p=>({name:str(p?.name,120),title:str(p?.title,100)});
function initialize(db){db.exec("CREATE TABLE IF NOT EXISTS cert_ipc_project_settings(project_id INTEGER PRIMARY KEY REFERENCES cert_projects(id) ON DELETE CASCADE,version INTEGER NOT NULL DEFAULT 1,data TEXT NOT NULL,updated_by INTEGER,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");}
function letterLogos(mode='contractor'){
 if(!['contractor','all'].includes(mode))fail(400,'Choose contractor only or all logos for the certification letter');
 return mode;
}
function logoRoles(iso,kind){
 const contractorOnly=kind==='letter'&&iso.presentation.letter_logos!=='all';
 return ['customer','project','consultant','contractor'].filter(role=>(!contractorOnly||role==='contractor')&&iso.logos[role]?.data_uri);
}
function clean(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Enter valid project document settings');
 const result={letter_logos:letterLogos(value.letter_logos),letter_intro:str(value.letter_intro,2000),cover_notes:str(value.cover_notes,5000),logos:{},recipient:{},copies:[],parties:{},approvals:{},sections:sectionKeys.slice(),sign_cover:value.sign_cover===true,sign_payments:value.sign_payments===true};
 for(const key of ['organization','department','attention','address'])result.recipient[key]=str(value.recipient?.[key],key==='address'?1000:250);
 if(!Array.isArray(value.copies??[]))fail(400,'Enter a list of copy recipients');if((value.copies||[]).length>30)fail(400,'Enter up to 30 copy recipients');
 result.copies=(value.copies||[]).map(p=>({department:str(p.department,250),recipient:str(p.recipient,250),kind:p.kind==='original'?'original':'copy'})).filter(p=>p.department||p.recipient);
 const validLogos=require('./iso-ipc-settings.cjs').clean({logos:value.logos}).logos;
 for(const key of ['customer','project','consultant','contractor']){if(value.logos?.[key]===null)result.logos[key]=null;else if(validLogos[key])result.logos[key]=validLogos[key];}
 for(const key of partyKeys){const source=value.parties?.[key]||{};result.parties[key]={enabled:source.enabled!==false,company:str(source.company,250)};for(const role of roles)result.parties[key][role]=person(source[role]);}
 // Three core parties always have reserved spaces; optional parties can be hidden.
 for(const key of ['contractor','consultant','owner'])result.parties[key].enabled=true;
 for(const key of approvalKeys)result.approvals[key]=person(value.approvals?.[key]);
 if(value.sections!==undefined){if(!Array.isArray(value.sections)||value.sections.some(key=>!sectionKeys.includes(key)))fail(400,'Choose valid document sections');result.sections=[...new Set(value.sections)];}
 return result;
}
function get(db,projectId){
 const saved=db.get('SELECT * FROM cert_ipc_project_settings WHERE project_id=?',[projectId]);if(saved)return {version:saved.version,data:clean(parse(saved.data,{})),saved:true};
 // Import only this project's explicitly entered presentation fields. Never import signer defaults.
 const row=db.get('SELECT settings_json FROM cert_rule_versions WHERE project_id=? ORDER BY version DESC LIMIT 1',[projectId]),legacy=parse(row?.settings_json,{}).iso_ipc||{};
 const parties={};for(const key of partyKeys)parties[key]={company:legacy[key+'_name']||''};
 return {version:0,saved:false,data:clean({letter_intro:legacy.letter_intro,cover_notes:legacy.cover_notes,logos:legacy.logos||{},recipient:{organization:legacy.letter_recipient||''},copies:String(legacy.distribution||'').split('\n').filter(Boolean).map(department=>({department})),parties})};
}
function save(db,projectId,body,user){
 const current=get(db,projectId);if(Number(body.version)!==current.version)fail(409,'Project document settings changed. Reload before saving');const data=clean(body.data);
 db.run('INSERT INTO cert_ipc_project_settings(project_id,data,updated_by) VALUES(?,?,?) ON CONFLICT(project_id) DO UPDATE SET data=excluded.data,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP,version=version+1',[projectId,encode(data),user.id]);return get(db,projectId);
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label=(key,locale)=>labels[key]?.[locale==='ar'?0:1]||key;
function partyList(data,locale){return partyKeys.filter(key=>data.parties[key].enabled).map(key=>({key,label:label(key,locale),...data.parties[key]}));}
function recipient(data,locale){const t=(ar,en)=>locale==='ar'?ar:en,lines=[data.recipient.organization,data.recipient.department,data.recipient.attention? t('عناية: ','Attention: ')+data.recipient.attention:'',data.recipient.address].filter(Boolean);return lines.length?'<aside class="ipc-recipient"><b>'+t('مرسل إلى','Submitted to')+'</b><div>'+lines.map(line=>'<bdi>'+esc(line)+'</bdi>').join('<br>')+'</div></aside>':'';}
function copies(data,locale){const t=(ar,en)=>locale==='ar'?ar:en;return data.copies.length?'<aside class="ipc-copies"><b>'+t('النسخ المرسلة إلى','Distribution / copies')+'</b><ol>'+data.copies.map(p=>'<li><bdi>'+esc([p.department,p.recipient].filter(Boolean).join(' — '))+'</bdi> <small>('+t(p.kind==='original'?'الأصل':'نسخة',p.kind==='original'?'Original':'Copy')+')</small></li>').join('')+'</ol></aside>':'';}
function mode(section,data){if(['summary','settlement'].includes(section.kind))return 'approval';if(['letter','invoice_summary','details'].includes(section.kind)||section.kind==='cover'&&data.sign_cover||section.kind==='payments'&&data.sign_payments)return 'matrix';return '';}
function html(data,locale,kind){
 const t=(ar,en)=>locale==='ar'?ar:en;
 if(kind==='approval')return '<section class="ipc-signoff" data-approval-block="approval"><table class="ipc-approval-table"><thead><tr>'+approvalKeys.map((key,i)=>'<th>'+t(i<4?'مراجعة':key==='payment_authority'?'إذن الدفع':'الاعتماد',i<4?'Review':key==='payment_authority'?'Payment authorization':'Approval')+'</th>').join('')+'</tr></thead><tbody><tr>'+approvalKeys.map(key=>{const p=data.approvals[key];return '<td><div class="approval-name"><bdi>'+esc(p.name)+'</bdi><small>'+esc(p.title)+'</small></div><div class="signature-ink"></div></td>';}).join('')+'</tr><tr>'+approvalKeys.map(key=>{const company=key==='payment_authority'?data.parties.main_contractor.company: data.parties[key]?.company;return '<th>'+esc(key==='owner'?t('ممثل المالك','Owner representative'):key==='payment_authority'?label('main_contractor',locale):label(key,locale))+(company?'<small>'+esc(company)+'</small>':'')+'</th>';}).join('')+'</tr></tbody></table></section>';
 const parties=partyList(data,locale);
 return '<section class="ipc-signoff" data-approval-block="matrix"><table class="ipc-signature-table"><thead><tr>'+parties.map(p=>'<th>'+esc(p.label)+(p.company?'<small>'+esc(p.company)+'</small>':'')+'</th>').join('')+'</tr></thead><tbody>'+roles.map(role=>'<tr>'+parties.map(p=>'<td><div class="signature-cell"><span>'+esc(label(role,locale))+'</span><strong><bdi>'+esc(p[role].name)+'</bdi></strong>'+(p[role].title?'<small>'+esc(p[role].title)+'</small>':'')+'<div class="signature-ink"></div></div></td>').join('')+'</tr>').join('')+'</tbody></table></section>';
}
const css=`.ipc-signoff{flex:none;margin-top:3mm;break-inside:avoid}.ipc-signoff table{margin:0;table-layout:fixed;font-size:9.5pt}.ipc-signoff th,.ipc-signoff td{border:1px solid #a7bdc7;padding:1.2mm 1.5mm;text-align:center;overflow-wrap:anywhere;background:white}.ipc-signoff th{background:#edf3f5}.ipc-signoff small{display:block;font-size:8.5pt;font-weight:normal;line-height:1.2}.signature-cell{min-height:13mm;display:flex;flex-direction:column;align-items:stretch}.signature-cell>span{font-size:9pt;color:#40576b}.signature-cell strong{font-size:10pt;min-height:4mm;line-height:1.2}.signature-ink{border-bottom:1px solid #a7b7c1;min-height:4mm;margin-top:auto}.approval-name{min-height:9mm;font-size:10pt}.ipc-recipient{border-inline-start:3px solid #9ebac2;padding:2mm 3mm;margin:3mm 0;font-size:10pt;display:flex;gap:5mm}.ipc-copies{font-size:9.5pt;flex:none;margin-top:3mm}.ipc-copies ol{display:grid;grid-template-columns:1fr 1fr;gap:1mm 6mm;margin:1mm 0 0;padding-inline-start:5mm}.ipc-copies li{break-inside:avoid}.ipc-copies small{font-size:8.5pt}`;
module.exports={initialize,get,save,clean,letterLogos,logoRoles,partyKeys,roles,approvalKeys,sectionKeys,labels,label,partyList,recipient,copies,mode,html,css};
