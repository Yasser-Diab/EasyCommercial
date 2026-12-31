// Only the HTTP primitives used by EC. No listening TCP socket or static files.
function router(){
 const layers=[];
 const api={layers,locals:{},use(path,fn){if(typeof path!=='string'){fn=path;path=''}layers.push({path,fn})}};
 for(const method of ['get','post','put','patch','delete']){
   api[method]=(path,...fns)=>{
     if(Array.isArray(path)){for(const p of path)api[method](p,...fns);return}
     if(typeof path!=='string')throw Error('Unsupported route '+String(path).slice(0,120));
     const keys=[];
     const pattern=new RegExp('^'+path.split('/').map(p=>{
       if(p.startsWith(':')){keys.push(p.slice(1));return '([^/]+)'}
       return p.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')
     }).join('/')+'$');
     for(const fn of fns)layers.push({method:method.toUpperCase(),keys,pattern,fn});
   };
 }
 api.route=path=>{
   const chain={};
   for(const verb of ['get','post','put','patch','delete'])chain[verb]=(...fns)=>{api[verb](path,...fns);return chain};
   return chain;
 };
 api.handle=async(req,res,done)=>{
   let index=0;
   async function go(error){
     while(index<layers.length){
       const {path,fn,method,pattern,keys}=layers[index++];
       if(res.headersSent)return;
       if((fn.length===4)!==!!error)continue;
       let nextTask;
       try{
         if(method){
           if(req.method!==method)continue;
           const m=req.path.match(pattern);
           if(!m)continue;
           req.params=Object.fromEntries(keys.map((key,i)=>[key,decodeURIComponent(m[i+1])]));
         }else if(path&&req.path!==path&&!req.path.startsWith(path+'/'))continue;
         if(fn.layers){
           const saved=req.path;
           req.path=req.path.slice(path.length)||'/';
           await fn.handle(req,res,e=>{req.path=saved;return go(e)});
           req.path=saved;return;
         }
         const next=e=>(nextTask=go(e));
         await (error?fn(error,req,res,next):fn(req,res,next));
         if(nextTask)await nextTask;
         return;
       }catch(e){error=e}
     }
     return done(error);
   }
   return go();
 };
 return api;
}
router.Router=router;
router.json=()=>((_req,_res,next)=>next());
module.exports=router;
