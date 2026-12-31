// Generate a restricted preflight build or a production Worker (no migration endpoints).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const mode=process.argv[2];
assert(['preflight','live'].includes(mode));
require('./verify-cloud-build.cjs');
const dir='tmp/cloud-worker';
const config=JSON.parse(fs.readFileSync(dir+'/disabled.json'));
const target=require('../electron/cloud-target.json');
assert.equal('https://'+config.vars.EC_HOST,target.origin);
// Pinned at cutover. A routine code update needs no private customer files.
const verified='d2f87c4022a835a91f170707429d144cb32a72efc3e88dc715b9a8e76b3f30ad';
const sourceAt='2026-12-28T13:50:51.733944+00:00';
if(mode==='preflight'||process.argv[3]){
  const head=fs.readFileSync(path.join(process.argv[3],'manifest.json'));
  assert.equal(sha(head),verified);
  assert.equal(JSON.parse(head).sourceAt,sourceAt);
}
if(mode==='live')assert.equal(target.enabled,true);
delete config.vars.IMPORT_WINDOW;
Object.assign(config.vars,{IMPORT_VERIFIED_HEAD:verified,IMPORT_SNAPSHOT_AT:sourceAt,
  EC_CLIENT_ORIGINS:'null,file://,https://localhost,http://localhost,capacitor://localhost'});
if(mode==='live'){
  config.vars.EC_LIVE='yes';config.vars.HD_SYNC='yes';
}else{
  config.main='preflight.mjs';
  fs.writeFileSync(dir+'/'+config.main,require('./cloud-bundle.cjs')('cloud/preflight.mjs'));
}
fs.writeFileSync(dir+'/'+mode+'.json',JSON.stringify(config,null,2));