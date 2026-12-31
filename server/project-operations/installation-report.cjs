const {parse,encode,str,fail}=require('../certificate-access.cjs');
function initialize(db){db.exec("CREATE TABLE IF NOT EXISTS ops_installation_reports(order_id INTEGER PRIMARY KEY REFERENCES ops_orders(id) ON DELETE CASCADE,data TEXT NOT NULL DEFAULT '{}',version INTEGER NOT NULL DEFAULT 1)");}
function settings(db,order){
 const row=db.get('SELECT * FROM ops_installation_reports WHERE order_id=?',[order.id]),data=parse(row?.data,{});
 const project=parse(db.get('SELECT details FROM ops_projects WHERE project_id=?',[order.project_id])?.details,{}),profile=require('../certificate-projects.cjs').getProfile(db,order.project_id);
 return {version:row?.version||0,general_notes:data.general_notes||'',installation_date:data.installation_date||'',signatures:data.signatures??project.report_signatures?.installation??profile.settings.signatures??require('../signature-directory.cjs').defaults(db,'installation')};
}
function saveSettings(db,order,body){
 const old=settings(db,order);if(body.version!==undefined&&Number(body.version)!==old.version)fail(409,'Installation progress changed. Reload before saving');
 const data={general_notes:body.general_notes===undefined?old.general_notes:str(body.general_notes,5000),installation_date:body.installation_date||old.installation_date,signatures:body.signatures===undefined?old.signatures:require('./shipment-signatures.cjs').clean(db,body.signatures)};
 db.run('INSERT INTO ops_installation_reports(order_id,data) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET data=excluded.data,version=version+1',[order.id,encode(data)]);
}
function model(db,order,locale,unit){
 const {title,size}=require('./lengths.cjs').lengths(unit,locale);
 const t=(ar,en)=>locale==='ar'?ar:en,progress=require('./lifecycle.cjs').installation(db,order),project=require('../certificate-projects.cjs').getProject(db,order.project_id),customer=require('../certificate-projects.cjs').getCustomer(db,project.customer_id);
 const columns=[['tag','Tag',12],['location',t('الموقع','Location'),24],['description',t('الفتحة / البند','Opening / item'),52],['width_mm',title(t('العرض مم','Width mm')),14],['height_mm',title(t('الارتفاع مم','Height mm')),14],['quantity',t('عدد الأمر','Order quantity'),14],['loaded',t('المسلّم','Delivered'),14],['installed',t('المركّب','Installed'),14],['remaining',t('المتبقي للتركيب','Remaining'),14],['notes',t('ملاحظات','Notes'),42]];
 return {t,progress,project,customer,columns,percentagePrecision:require('../certificate-projects.cjs').getProfile(db,order.project_id).settings.percentage_precision??2,rows:progress.items.map(item=>({...item,width_mm:size(item.width_mm),height_mm:size(item.height_mm),remaining:Math.max(0,item.loaded-item.installed)}))};
}
function html(db,order,locale,branding,unit){
 const {t,progress,project,customer,columns,rows,percentagePrecision}=model(db,order,locale,unit),{wrap,grid,row,escape}=require('./reports.cjs');
 const signoffs=progress.signatures.length?'<div class="signoffs"><div class="signatures">'+progress.signatures.map(person=>'<div><bdi>'+escape(person.name||person.title)+'</bdi>'+(person.name&&person.title?'<br><bdi>'+escape(person.title)+'</bdi>':'')+'</div>').join('')+'</div></div>':'';
 return wrap({locale,branding,title:t('متابعة التركيب','Installation progress')+' · '+order.reference,color:'#aac3cd',body:'<section>'+grid([[t('المشروع','Project'),project.name],[t('العميل','Customer'),customer.display_name],[t('أمر التشغيل','Work order'),order.reference],[t('تاريخ التركيب','Installation date'),progress.installation_date]])+'</section><section class="loading"><table><thead>'+row(columns.map(c=>c[1]),'th')+'</thead><tbody>'+rows.map(item=>row(columns.map(c=>item[c[0]]??''))).join('')+'</tbody></table></section><section>'+grid([[t('إجمالي العدد','Total quantity'),progress.total],[t('إجمالي المركّب','Total installed'),progress.installed],[t('النسبة','Percentage'),progress.percent.toFixed(percentagePrecision)+'%']])+'</section>'+(progress.general_notes?'<section><h2>'+t('الحالة العامة والملاحظات','General status and notes')+'</h2><p style="white-space:pre-wrap">'+escape(progress.general_notes)+'</p></section>':'')+signoffs}).replace('@page{size:A4','@page{size:A4 landscape');
}
async function xlsx(db,order,locale,branding,unit){
 const {t,progress,project,customer,columns,rows}=model(db,order,locale,unit),ExcelJS=require('exceljs'),book=new ExcelJS.Workbook(),sheet=book.addWorksheet(t('متابعة التركيب','Installation progress'),{views:[{rightToLeft:locale==='ar'}],pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0}});
 sheet.columns=columns.map(c=>({key:c[0],width:c[2]}));sheet.addRow([t('متابعة التركيب','Installation progress')+' · '+order.reference]);sheet.mergeCells(1,1,1,columns.length);sheet.getRow(1).font={name:'Arial',size:16,bold:true};sheet.addRow([project.name,customer.display_name,progress.installation_date]);sheet.addRow(columns.map(c=>c[1]));sheet.getRow(3).font={name:'Arial',size:10,bold:true,color:{argb:'FF183148'}};sheet.getRow(3).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE5EEF1'}};sheet.pageSetup.printTitlesRow='1:3';
 for(const item of rows){const r=sheet.addRow(columns.map(c=>item[c[0]]??''));r.font={name:'Arial',size:10};r.alignment={vertical:'middle',wrapText:true};r.height=32;}
 sheet.addRow([t('إجمالي المركّب','Total installed'),progress.installed]);if(progress.general_notes){const r=sheet.addRow([t('الحالة العامة والملاحظات','General status and notes'),progress.general_notes]);sheet.mergeCells(r.number,2,r.number,columns.length);r.height=50;r.alignment={wrapText:true,vertical:'top'};}for(const person of progress.signatures)sheet.addRow([person.name,person.title]);
 return Buffer.from(await book.xlsx.writeBuffer());
}
module.exports={initialize,settings,saveSettings,html,xlsx};
