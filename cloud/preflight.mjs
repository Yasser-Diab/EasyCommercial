// Closed cutover check. No login, registration, import or data API is routed here.
import {Company,Identity} from './gateway.mjs';
import {scryptSync,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {render} from './render.mjs';
export {Company,Identity};
export default {async fetch(req,env){
  const u=new URL(req.url);
  if(req.method!=='POST'||u.pathname!=='/ready'||u.hostname!==env.EC_HOST||
     !env.INGEST_KEY||!timingSafeEqual(createHash('sha256').update(req.headers.get('authorization')||'').digest(),
       createHash('sha256').update('Bearer '+env.INGEST_KEY).digest()))return new Response(null,{status:404});
  const checks={};
  try{
    checks.platform=!!await env.PLATFORM.prepare("SELECT 1 yes FROM company_imports WHERE lookup='hgad' AND status='verified'").first();
    const obj=env.COMPANIES.get(env.COMPANIES.idFromName('initial:HGAD:'+env.SNAPSHOT_SHA));
    checks.snapshot=(await obj.migrationOwner(env.IMPORT_VERIFIED_HEAD))?.toLowerCase()==='yasser';
    checks.signin=scryptSync(randomBytes(24),randomBytes(16),32,{N:16384,r:8,p:5,maxmem:32*1024*1024}).length===32;
    if(checks.snapshot){
      const result=await obj.business(new Request(new URL('/api/cloud/session',u)),11,env.IMPORT_VERIFIED_HEAD);
      checks.manager=result.status===200&&(await result.json()).user.id===11;
      const data=await obj.business(new Request(new URL('/api/bootstrap',u)),11,env.IMPORT_VERIFIED_HEAD);
      checks.workspace=data.ok&&(await data.json()).summary.rows>0;
    }
    const r=await render(env.BROWSER,'<html><body>EasyCommercial · اختبار</body></html>',{legacy:true,inspection:false,footer:'<div></div>'});
    checks.pdf=r.buffer.subarray(0,4).toString()==='%PDF';
  }catch(e){checks.failure=String(e.message).slice(0,160)}
  return Response.json(checks,{headers:{'Cache-Control':'no-store'}});
}};
