import policy from '../server/document-permissions.cjs';
const {can,commercial,allCommercial,privileged,within}=policy;
const reports=new Map([
  ['offer','offer'],['invoice','invoice'],['taxInvoice','invoice'],['nonTaxInvoice','invoice'],
  ['contractor','contractor'],['runningCertificate','contractor'],['contractorStatement','contractor'],['contractorBoq','contractor'],
  ['statement','statement'],['taxStatement','statement'],['nonTaxStatement','statement']
]);
function commercialReport(user,type) {
  const key=reports.get(type.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()));
  if(key==='statement')return can(user,key)&&can(user,'payments')&&can(user,'invoice')&&can(user,'contractor');
  if(key)return can(user,key);
  return allCommercial(user)&&can(user,'analytics');
}
export function permittedDocument(db,path,method,user,body,query) {
  if(privileged(user))return true;
  const [, ,group,kind='']=path.replace(/\/+$/,'').split('/');
  const read=method==='GET';
  const right=(key,action)=>can(user,key,action);
  const reportAllowed=key=>{
    const exported=/\/(?:pdf|xlsx?|xml|xlm|csv)\/?$/i.test(path);
    const customized=query.page_setup||query.show_logos!=null;
    return right(key)&&(!exported||right(key,'create'))&&(!customized||right(key,'edit'));
  };
  if(group==='payments'||group==='payment-customers'){
    if(read)return right('payments');
    return right('payments','create')&&!Number(body.document_id)&&within(db,user,body);
  }
  if(group==='documents'&&read){
    if(kind&&reports.get(kind.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()))==='statement'&&!reportAllowed('statement'))return false;
    if(kind)return commercialReport(user,kind);
    return !query.type||right(commercial[query.type]);
  }
  if(group==='next-document-no')return !query.type||right(commercial[query.type]);
  if(group==='next-certificate-no')return right('contractor');
  if(group==='report-studio'||group==='report-logos'||group==='report-signers'){
    const doc=db.get('SELECT * FROM documents WHERE id=? AND deleted_at IS NULL',[Number((read?query:body).document_id)||0]);
    return !!doc&&right(commercial[doc.document_type],read||group==='report-studio'?'view':'edit');
  }
  if(group==='customer-overview')return allCommercial(user)&&right('statement');
  if(group==='dashboard')return allCommercial(user)&&right('analytics')&&(query.range!=='custom'||right('analytics','edit'));
  if(group==='productive-quantities')return reportAllowed('quantities')&&right('invoice')&&right('contractor');
  if(group==='certificates'){
    if(['','reports','payment-stage-presets'].includes(kind.toLowerCase())||/^[+0-9.-]/.test(kind)||/\/(revisions|certificates|sources|from-operations|carry-forward|operational-quantities|entry-suggestions)(\/|$)/i.test(path.slice('/api/certificates'.length)))
      return right('progress-certificates');
    if(kind==='retentions'||path.includes('/collections'))return right('payments');
  }
  if(group==='project-operations'){
    const route=path.toLowerCase();
    const action=method==='DELETE'?'delete':'view';
    if((body?.kind==='loading'||/\/loading-(settings|transport)(\/|$)/.test(route))&&!right('loading'))return false;
    if((body?.kind==='delivery'||/\/orders\/\d+\/loading$/.test(route))&&!right('delivery'))return false;
    if((route.includes('/inspections')||/\/orders\/\d+\/qc(\/|$)/.test(route))&&!right('inspections',action))return false;
    if(/\/(shipment-preparation|shipment)$/.test(route)&&!right('loading'))return false;
    if(route.includes('/fabrication')&&!right('fabrication',action))return false;
    if(/\/(loading-orders|loading-options|loading-work-options|loading)(\/|$)/.test(route)&&!right('loading',action))return false;
    if(/\/(delivery-notes|delivery-summary|shipments?|shipment-preparation)(\/|$)/.test(route)&&!right('delivery',action))return false;
    if(/\/(reports\/progress|reports\/quantities)(\/|$)/.test(route)&&!right('work'))return false;
    if(/\/orders(\/|$)/.test(route)&&!right('work',/\/orders\/\d+\/?$/.test(route)?action:'view'))return false;
  }
  return true;
}
