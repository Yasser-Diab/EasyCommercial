// Generates a disabled bundle for Wrangler validation. No account writes, secrets,
// test harness or upload capability here. EC_LIVE is intentionally off.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const build=require('./cloud-bundle.cjs');
const base=require('../cloud/company.json'),platform=require('../cloud/wrangler.json');
assert.equal(base.name,'ec-company-store');
assert.equal(base.account_id,platform.account_id);
const binding=platform.d1_databases.find(x=>x.binding==='PLATFORM');
assert.equal(binding.database_name,'ec-platform-prod');
const dir=path.resolve('tmp/cloud-worker');
fs.mkdirSync(dir,{recursive:true});
const source=build('cloud/gateway.mjs');
assert(!source.includes('x-test-user')&&!source.includes('test-reconcile')&&!source.includes('OWNER_ACTIVATION_DIGEST='));
const config={
  ...base,main:'index.mjs',no_bundle:true,
  browser:{binding:'BROWSER'},d1_databases:[binding],
  r2_buckets:[{binding:'FILES',bucket_name:'ec-private-files-prod'}],
  durable_objects:{bindings:[...base.durable_objects.bindings,{name:'IDENTITY',class_name:'Identity'}]},
  ratelimits:[{name:'AUTH_LIMIT',namespace_id:'35701',simple:{limit:12,period:60}}],
  migrations:[...base.migrations,{tag:'v2',new_sqlite_classes:['Identity']}],
  vars:{...base.vars,EC_LIVE:'no',HD_SYNC:'no',EC_HOST:'ec-company-store.yasserdyabhgad1.workers.dev',EC_CLIENT_ORIGINS:'https://localhost'}
};
fs.writeFileSync(path.join(dir,'index.mjs'),source);
fs.writeFileSync(path.join(dir,'disabled.json'),JSON.stringify(config,null,2)+'\n');
