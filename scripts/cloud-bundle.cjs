const path=require('node:path'),fs=require('node:fs'),esbuild=require('esbuild'),zlib=require('node:zlib');
function build(entry='cloud/gateway.mjs',test=false){
  const resolve=name=>path.resolve(name);
  const output=esbuild.buildSync({
    entryPoints:[entry],bundle:true,format:'esm',platform:'node',target:'es2022',minify:!test,
    write:false,logLevel:'silent',external:['cloudflare:*'],
    banner:{js:'import {createRequire as ecRequire} from "node:module";const require=ecRequire(import.meta.url);'},
    alias:{electron:resolve('cloud/no-desktop.cjs'),'sql.js':resolve('cloud/no-desktop.cjs'),express:resolve('cloud/router.cjs'),cors:resolve('cloud/no-cors.cjs'),exceljs:require.resolve('exceljs/dist/exceljs.min.js')},
    define:{__dirname:'"/bundle/server"',__filename:'"/bundle/server/index.cjs"','process.env.AM_BUILD_VERSION':JSON.stringify(require('../package.json').version)}
  });
  const text=output.outputFiles[0].text;
  const compressed=zlib.gzipSync(text).length;
  console.log('Runtime gzip bytes',compressed);
  if(!test&&compressed>3000000)throw Error('Worker exceeds free deployment target');
  return text;
}
if(require.main===module){
  fs.mkdirSync('tmp/cloud-worker',{recursive:true});
  fs.writeFileSync('tmp/cloud-worker/index.mjs',build(process.argv[2]));
}
module.exports=build;
