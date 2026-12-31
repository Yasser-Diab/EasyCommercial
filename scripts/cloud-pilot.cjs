// Local, throwaway D1 and a Worker. No Wrangler account, production secrets or business DB.
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {readFileSync}=require('node:fs');
const {randomUUID,randomBytes,scryptSync}=require('node:crypto');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>readFileSync(path.join(root,p),'utf8');
async function pilot(password){
  const owner=randomUUID(),salt=randomBytes(16).toString('hex');
  const credential=salt+':'+scryptSync(password,salt,32,{N:16384,r:8,p:5,maxmem:32*1024*1024}).toString('hex');
  const mf=new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1',port:0,compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat'],
    d1Databases:['PLATFORM'],d1Persist:false,modules:true,script:require('esbuild').buildSync({entryPoints:[path.join(root,'cloud/platform.mjs')],bundle:true,format:'esm',platform:'node',write:false}).outputFiles[0].text,
    bindings:{EC_LOCAL_PILOT:'yes',OWNER_ID:owner}
  }));
  try {
    const db=await mf.getD1Database('PLATFORM');
    await db.batch(read('cloud/platform.sql').split(';').filter(sql=>sql.trim()).map(sql=>db.prepare(sql)));
    await db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').bind(owner,'yasserdyabhgad@gmail.com',credential,Date.now(),Date.now()).run();
    return {mf,db};
  } catch(e){await mf.dispose();throw e}
}
async function listen(password,port=0) {
  const page=read('cloud/index.html'),style=read('cloud/platform.css');
  const js=require('esbuild').buildSync({entryPoints:[path.join(root,'src/cloud/Pilot.jsx')],bundle:true,write:false,minify:true,jsx:'automatic'}).outputFiles[0].contents;
  const {mf,db}=await pilot(password);
  const server=require('node:http').createServer(async(req,res)=>{
    try {
      const host='127.0.0.1:'+server.address().port;
      if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)) {res.writeHead(403);return res.end()}
      res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      res.setHeader('Cache-Control','no-store');
      if(req.url==='/' || req.url==='/ui.js'||req.url==='/ui.css') {
        const [type,body]=req.url==='/'?['text/html',page]:req.url==='/ui.js'?['application/javascript',js]:['text/css',style];
        res.setHeader('Content-Type',type+'; charset=UTF-8');return res.end(body);
      }
      if(!/^\/api\/[a-z/]+$/.test(req.url)){res.writeHead(404);return res.end()}
      let size=0,parts=[];
      for await(const part of req){size+=part.length;if(size>32768){res.writeHead(413);return res.end()}parts.push(part)}
      const reply=await mf.dispatchFetch('http://localhost'+req.url.slice(4),{method:req.method,body:size?Buffer.concat(parts):undefined,
        headers:{'content-type':req.headers['content-type']||'',authorization:req.headers.authorization||''}});
      res.writeHead(reply.status,{'Content-Type':'application/json'});res.end(await reply.text());
    } catch {res.writeHead(500);res.end()}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve)).catch(async e=>{await mf.dispose();throw e});
  return {url:'http://127.0.0.1:'+server.address().port,db,close:async()=>{server.close();server.closeAllConnections();await mf.dispose()}};
}
module.exports={pilot,listen};
if(require.main===module) {
  const password=process.env.EC_PREVIEW_PASSWORD;
  delete process.env.EC_PREVIEW_PASSWORD;
  if(!password||password.length<15)throw Error('Start from npm.cmd run cloud:preview');
  listen(password,5198).then(({url,close})=>{
    console.log('Temporary local pilot:',url,'\nOwner: yasserdyabhgad@gmail.com\nUse sample data only. Ctrl+C discards the pilot.');
    process.once('SIGINT',close);
  }).catch(e=>{console.error(e.message);process.exitCode=1});
}
