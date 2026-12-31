// Local integration tests only. Never expose fixture credentials on a network route.
import importer,{Company as Importer} from './import.mjs';
import gateway from './gateway.mjs';
export {Identity} from './gateway.mjs';
import {Company as Runtime} from './business.mjs';
import finalizer,{finishRequest} from './finalize.mjs';
export class Company extends Runtime{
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
  return stub.business(req,Number(req.headers.get('x-test-user')),env.EXPECTED);
}};
