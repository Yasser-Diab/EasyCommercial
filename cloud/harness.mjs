// Local integration tests only. Never expose fixture credentials on a network route.
import importer,{Company as Importer} from './import.mjs';
import gateway from './gateway.mjs';
export {Identity} from './gateway.mjs';
import {Company as Runtime} from './business.mjs';
import finalizer,{finishRequest} from './finalize.mjs';
export class Company extends Runtime{
  // Miniflare has no Browser Rendering binding. Capture the template and
  // print flags for the local Chromium runner, only for these isolated routes.
  async business(req,...args){
    if(this.env.EC_LOCAL_TEST!=='yes'||!['/api/project-operations/delivery-summary/pdf','/api/certificates/customer-report/pdf'].includes(new URL(req.url).pathname))
      return super.business(req,...args);
    await this.runtime();
    const previous=this.db.cloudPrint;
    this.db.cloudPrint=async(html,flags)=>({buffer:new TextEncoder().encode(JSON.stringify({html,flags}))});
    try{return await super.business(req,...args)}
    finally{this.db.cloudPrint=previous}
  }
  async fetch(req){return req.headers.has('x-ec-final')?finishRequest(this,req):Importer.prototype.fetch.call(this,req)}
}
export default {async fetch(req,env){
  if(env.EC_LOCAL_TEST!=='yes'||new URL(req.url).hostname!=='localhost')return new Response(null,{status:404});
  const url=new URL(req.url);
  if(url.pathname.startsWith('/verify/')){
    url.pathname=url.pathname.slice(7);
    return finalizer.fetch(new Request(url,req),env);
  }
  if(url.pathname.startsWith('/trial/')){
    url.pathname=url.pathname.slice(6);
    return gateway.fetch(new Request(url,req),env);
  }
  if(!new URL(req.url).pathname.startsWith('/api/'))return importer.fetch(req,env);
  const stub=env.COMPANIES.get(env.COMPANIES.idFromName('initial:HGAD:'+env.SNAPSHOT_SHA));
  const actor=Number(req.headers.get('x-test-user'));
  return stub.business(req,actor,env.EXPECTED,null,null,actor===11&&req.headers.get('x-test-company-admin')==='yes');
}};
