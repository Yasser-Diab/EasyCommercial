const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

async function start(entry,callback,opts={}){
 const {createServer}=await import(require('node:url').pathToFileURL(path.resolve("node_modules/vite/dist/node/index.js")));
 fs.mkdirSync('tmp',{recursive:true});
 const check='tmp/grid-check-'+process.pid+'.jsx';
 fs.writeFileSync(check,"import React from 'react';import {createRoot} from 'react-dom/client';"+entry,{flag:'wx'});
 const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},appType:'custom',logLevel:'error'});
 server.middlewares.use(async(req,res,next)=>{
 if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
 if(req.url.split('?')[0]!=='/grid-test')return next();
 res.setHeader('Content-Type','text/html');res.end('<!doctype html><html dir="rtl" data-theme="gold"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="/'+check+'"></script></body></html>')});
 await server.listen();
 const port=server.httpServer.address().port;
 const browser=await chromium.launch({channel:process.env.EC_TEST_BROWSER||'chrome',headless:true}),page=await browser.newPage({viewport:{width:1160,height:920},...opts});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.message.slice(0,165))});page.on('console',msg=>{if(msg.type()==='error')console.log('console',msg.text().slice(0,132))});
 page.on('response',r=>{if(r.status()>=400)console.log(r.url().slice(0,125),r.status())});page.setDefaultTimeout(7500);
 try{
 await page.goto('http://127.0.0.1:'+port+'/grid-test');await callback(page,browser);assert.equal(errors.length,0)
 }finally{await browser.close();await server.close();fs.unlinkSync(check)}
}
module.exports={start};
