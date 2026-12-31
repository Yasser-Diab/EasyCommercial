const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Readable,Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function checksum(file,algo,encoding){
  const h=crypto.createHash(algo);
  for await(const data of fs.createReadStream(file))h.update(data);
  return h.digest(encoding);
}
async function transfer({url,alternate,file,sha512,sha256,size,onProgress,attempts=4,delay=750}){
  const algo=sha512?'sha512':'sha256', expected=sha512||sha256,encoding=sha512?'base64':'hex';
  if(!expected||!Number.isSafeInteger(size)||size<=0)throw Error('Missing update identity');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const valid=async f=>fs.existsSync(f)&&fs.statSync(f).size===size&&(await checksum(f,algo,encoding))===expected;
  if(await valid(file))return file;
  const partial=file+'.'+crypto.createHash('sha256').update(expected).digest('hex').slice(0,16)+'.part';
  for(let i=0;i<attempts;i++){
    try{
      if(await valid(partial)){await fs.promises.rename(partial,file);return file}
      let pos=fs.existsSync(partial)?fs.statSync(partial).size:0;
      if(pos>=size)pos=0;
      const usingCache=i===0&&alternate;
      const abort=new AbortController();
      let timer;
      const tick=()=>{clearTimeout(timer);timer=setTimeout(()=>abort.abort(),usingCache?25000:60000);timer.unref?.()};
      tick();
      try{
        const r=await fetch(usingCache||url,{redirect:'error',signal:abort.signal,headers:pos?{Range:'bytes='+pos+'-'}:{}});
        if(r.status===200)pos=0;
        else if(r.status!==206||r.headers.get('content-range')!=='bytes '+pos+'-'+(size-1)+'/'+size)throw Error('Invalid update response '+r.status);
        if(r.headers.has('content-length')&&Number(r.headers.get('content-length'))!==size-pos)throw Error('Update size changed');
        let prev=Date.now(),last=pos;
        const meter=new Transform({transform(chunk,enc,done){
          tick();pos+=chunk.length;
          if(pos>size)return done(Error('Update too large'));
          const elapsed=Date.now()-prev;
          if(elapsed>350||pos===size){
            const bytesPerSecond=Math.round((pos-last)*1000/Math.max(1,elapsed));
            onProgress?.({percent:pos*100/size,transferred:pos,total:size,bytesPerSecond,attempt:i+1});
            last=pos;prev=Date.now();
          }
          done(null,chunk);
        }});
        await pipeline(Readable.fromWeb(r.body),meter,fs.createWriteStream(partial,{flags:pos?'a':'w'}));
      }finally{clearTimeout(timer);abort.abort()}
      if(!await valid(partial)){
        if(fs.statSync(partial).size>=size)fs.unlinkSync(partial);
        throw Error('Update checksum mismatch');
      }
      await fs.promises.rename(partial,file);return file;
    }catch(e){
      if(i===attempts-1)throw e;
      await sleep(delay*2**i);
    }
  }
}
module.exports={transfer,checksum};
