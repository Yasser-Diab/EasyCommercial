const schema=require('./schema.json');
const {fail,audit}=require('../certificate-access.cjs');
const paper=require('../report-page-setup.cjs');
const text=(s,n=100)=>typeof s==='string'?s.trim().slice(0,n):'';
const valid=(x,values,fallback)=>values.includes(x)?x:fallback;
const keys=(x,allowed)=>Array.isArray(x)?[...new Set(x.filter(k=>allowed.includes(k)))]:[];
const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
const list=x=>Array.isArray(x)?x.slice(0,60):[];
// Old templates persisted a fully expanded default. Upgrade only the unchanged
// cover settings in memory. Customized layouts and issued files stay intact.
function upgradeCover(raw){
  if(!raw||raw.coverVersion||!raw.columns?.cover)return raw;
  const previous=['quantity','rate','current_progress','stage','work_type','work_item','building_unit','floor_apartment','cumulative_progress','count','current'];
  if(JSON.stringify(raw.order?.cover)!==JSON.stringify(previous)||
     JSON.stringify(raw.coverGroups)!==JSON.stringify(['unit','rate','current_progress','stage'])||
     !previous.every(k=>{
       const col=raw.columns.cover[k];
       return col&&!col.label&&!col.width&&!col.align&&col.hidden===['count','current'].includes(k);
     }))return raw;
  return {...raw,order:{...raw.order,cover:schema.sets.cover},columns:{...raw.columns,cover:{}},coverGroups:schema.defaults.coverGroups};
}
function normalize(raw={}){
  raw=upgradeCover(raw);
  const d=schema.defaults;
  const out={order:{},columns:{},flags:{},coverVersion:2,stageBelow:raw?.stageBelow!==false};
  if(!raw||typeof raw!=='object')fail(400,'Invalid certificate layout');
  for(const [section,names] of Object.entries(schema.sets)){
    out.order[section]=[...new Set([...keys(raw.order?.[section],names),...names])];
    out.columns[section]={};
    for(const key of names){
      const v=raw.columns?.[section]?.[key]||{};
      const required=section==='header'&&['project','customer'].includes(key);
      const hidden=!required&&(typeof v.hidden==='boolean'?v.hidden:schema.hidden[section]?.includes(key)===true);
      out.columns[section][key]={hidden,label:text(v.label),align:valid(v.align,['start','center','end'],''),
        newPage:section==='sections'&&v.newPage===true,width:v.width?clamp(v.width,1,100,null):null};
    }
  }
  if(['detail','finance','cover','summary','letter'].every(key=>out.columns.sections[key].hidden))fail(400,'Enable at least one certificate section');
  for(const key of schema.flags)out.flags[key]=typeof raw.flags?.[key]==='boolean'?raw.flags[key]:d.flags[key]!==false;
  for(const key of ['coverGroups','summaryGroups'])out[key]=keys(raw[key]??d[key],schema.groups);
  for(const key of ['accent','text','head','row','line','total'])out[key]=/^#[0-9a-f]{6}$/i.test(raw[key])?String(raw[key]):d[key];
  for(const [k,lo,hi] of [['size',8,13],['padding',.5,3],['border',0,.6],['logoHeight',8,28],['logoWidth',15,60]])
    out[k]=clamp(raw[k],lo,hi,d[k]);
  out.font=valid(raw.font,['Arial','Tahoma','Segoe UI','Calibri','Times New Roman'],d.font);
  out.weight=valid(Number(raw.weight),[400,500,600,700],d.weight);
  out.company=text(raw.company,180);
  out.subtitle=text(raw.subtitle,200);
  out.advance=text(raw.advance,160);
  out.consolidate=raw.consolidate!==false;
  out.hideZeros=raw.hideZeros!==false;
  out.signatories=list(raw.signatories).map(p=>({name:text(p?.name),title:text(p?.title)})).filter(p=>p.name||p.title).slice(0,12);
  out.stages=list(raw.stages).filter(r=>r&&r.percent!==''&&r.percent!=null&&Number(r.percent)>=0&&Number(r.percent)<=100&&text(r.name))
    .map(r=>({percent:Number(r.percent),name:text(r.name,160)}));
  out.transactions=list(raw.transactions).map(r=>({match:text(r?.match),label:text(r?.label,160),condition:valid(r?.condition,['always','nonzero','current','hide'],'nonzero')})).filter(r=>r.match);
  out.showStageCount=raw.showStageCount!==false;
  for(const k of ['stageDisplay','coverStageDisplay','detailStageDisplay'])
    out[k]=valid(raw[k],Object.keys(schema.stageModes),d[k]);
  const header=raw.stageHeader||{};
  out.stageHeader=Object.fromEntries(Object.entries(d.stageHeader).map(([k,v])=>[k,typeof header[k]==='boolean'?header[k]:v]));
  for(const k of ['countText','qtyText','rateText','valueText'])out.stageHeader[k]=text(header[k],40);
  out.stagePeriod=valid(raw.stagePeriod,['previous','current','cumulative'],d.stagePeriod);
  for(const key of ['showStageNotes','zeroStages','stageHistory','stageHistoryCount'])out[key]=typeof raw[key]==='boolean'?raw[key]:d[key];
  const seen=new Set();
  out.stageColumns=[];
  for(const s of Array.isArray(raw.stageColumns)?raw.stageColumns:[]){
    const id=text(s?.id);
    if(!id||seen.has(id))continue;
    seen.add(id);
    out.stageColumns.push({id,hidden:s.hidden===true,display:valid(s.display,Object.keys(schema.stageModes),'')});
  }
  const letter=raw.letter||{},base=d.letter;
  out.letter={language:valid(letter.language,['report','ar','en','both'],base.language),size:clamp(letter.size,8,16,base.size),
    signature:valid(letter.signature,['start','center','end','none'],base.signature),align:valid(letter.align,['start','center','justify'],base.align),
    name:text(letter.name),position:text(letter.position),stamp:letter.stamp===true,
    recipient:text(letter.recipient,200),amounts:letter.amounts!==false,
    bodyEn:text(letter.bodyEn,6000)||base.bodyEn,bodyAr:text(letter.bodyAr,6000)||base.bodyAr};
  out.support=text(raw.support,1200);
  out.fileIds=[...new Set(list(raw.fileIds).map(v=>text(v,60)).filter(Boolean))];
  return out;
}
function clean(options={},template=false){
  const result={studio:normalize(options.studio)};
  for(const [k,allowed] of Object.entries({language:['en','ar','both'],schedule:['full','current','cumulative'],areas:['both','area'],
    layout:['studio','auto','detail','cover','multi'],...Object.fromEntries(['last_period','remaining_work','watermark','group_work_types',
    'show_building_subtotals','show_unit_subtotals','show_work_type_subtotals','show_summary_building','show_summary_work_type','show_summary_quantities',
    'show_detail_quantities','show_summary_rate','show_summary_progress'].map(k=>[k,['0','1']]))}))
    if(allowed.includes(options[k]))result[k]=options[k];
  if(options.page_setup)result.page_setup=JSON.stringify(paper.normalize(options.page_setup));
  if(template){result.studio.fileIds=[];result.studio.support='';}
  return result;
}
function initialize(db){
 db.exec('CREATE TABLE IF NOT EXISTS cert_stage_presets(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, plan TEXT NOT NULL, PRIMARY KEY(user_id,name))');
 db.exec('CREATE TABLE IF NOT EXISTS cert_report_layouts(certificate_id INTEGER PRIMARY KEY REFERENCES cert_revisions(id) ON DELETE CASCADE, revision INTEGER NOT NULL, options TEXT NOT NULL);'+
  'CREATE TABLE IF NOT EXISTS cert_report_templates(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, options TEXT NOT NULL, UNIQUE(user_id,name))');
}
function decoded(value){
 const options=JSON.parse(value);
 return options.studio?{...options,studio:normalize(options.studio)}:options;
}
function saved(db,id){
 const row=db.get('SELECT revision,options FROM cert_report_layouts WHERE certificate_id=?',[id]);
 return row?{revision:row.revision,options:decoded(row.options)}:{revision:0,options:{}};
}
function register(router,db,revision){
 const templates=user=>db.all('SELECT id,name,options FROM cert_report_templates WHERE user_id=? ORDER BY name COLLATE NOCASE',[user.id]).map(x=>({...x,options:decoded(x.options)}));
 const canSave=(row,access)=>!['issued','void','historical'].includes(row.status)&&!row.legacy&&
   (access.capabilities.includes('issue')||access.capabilities.includes('manage_settings')||(['draft','unapproved'].includes(row.status)&&access.capabilities.includes('edit_draft')));
 router.get('/:id/report-settings',(req,res)=>{
  const {row,access}=revision(req,'export');
  const files=db.all('SELECT id,name FROM cert_ipc_attachments WHERE certificate_id=? ORDER BY created_at,id',[row.id]);
  res.json({...saved(db,row.id),templates:templates(access.user),canSave:canSave(row,access),files});
 });
 router.put('/:id/report-settings',(req,res)=>{
  const {row,access}=revision(req,'export');
  if(!canSave(row,access))fail(403,'You cannot change the layout of this certificate');
  const options=clean(req.body.options),last=saved(db,row.id).revision;
  if(last!==req.body.revision||row.version!==Number(req.body.version))fail(409,'Certificate changed. Reopen the preview before saving.');
  db.transaction(()=>{
    db.run('INSERT INTO cert_report_layouts(certificate_id,revision,options) VALUES(?,?,?) ON CONFLICT(certificate_id) DO UPDATE SET revision=excluded.revision,options=excluded.options',[row.id,last+1,JSON.stringify(options)]);
    audit(db,access.user,'certificate_layout_saved',{projectId:row.project_id,revisionId:row.id,details:{layout_revision:last+1}});
  });
  res.json({revision:last+1});
 });
 router.post('/:id/report-templates',(req,res)=>{
  const {access}=revision(req,'export'),name=text(req.body.name,80),user=access.user;
  if(!name)fail(400,'Enter a template name');
  const options=JSON.stringify(clean(req.body.options,true)),id=Number(req.body.templateId)||null;
  if(db.get('SELECT id FROM cert_report_templates WHERE user_id=? AND name=? AND id<>?',[user.id,name,id||0]))fail(409,'Template name already used');
  if(id){
    if(!db.run('UPDATE cert_report_templates SET name=?,options=? WHERE id=? AND user_id=?',[name,options,id,user.id]).modified)fail(404,'Template not found');
  }else db.run('INSERT INTO cert_report_templates(user_id,name,options) VALUES(?,?,?)',[user.id,name,options]);
  res.json({templates:templates(user),name});
 });
}
function decorate(db,input,options){
 const logos={...require('../report-logos.cjs').inherited(db,input.customer?.id||input.project.customer_id,input.project_id,input.project.name).logos,
  ...input.rule_settings?.iso_ipc?.logos,...require('../iso-ipc-project.cjs').get(db,input.project_id).data.logos};
 const studio=options.studio;
 const files=[];
 if(!studio.columns.sections.support.hidden){
   let bytes=0;
   for(const id of studio.fileIds){
     const f=db.get('SELECT name,content FROM cert_ipc_attachments WHERE certificate_id=? AND id=?',[input.id,id]);
     if(!f)fail(404,'Supporting PDF is unavailable for this certificate');
     bytes+=f.content.length;
     if(bytes>40*1024*1024)fail(400,'The total size of supporting PDFs must be at most 40 MB');
     files.push({name:f.name,pdf:Buffer.from(f.content).toString('base64')});
   }
 }
 return {...input,studioOptions:options,reportLogos:logos,reportFiles:files};
}
module.exports={normalize,clean,initialize,register,saved,decorate};
