// All offsets refer to the assembled file, including spans across asset boundaries.
export function rangeFor(header,size){
  if(!header)return [0,size-1];
  const m=/^bytes=(\d*)-(\d*)$/i.exec(header);
  if(!m||(!m[1]&&!m[2]))return null;
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  return start<=end&&start<size?[start,end]:null;
}
export async function serve(files,request,env,ctx){
  const url=new URL(request.url);
  const file=Object.hasOwn(files,url.pathname)&&files[url.pathname];
  if(!file)return new Response('Not found',{status:404});
  if(!['HEAD','GET'].includes(request.method))return new Response(null,{status:405});
  const etag='"'+file.sha256+'"';
  const match=request.headers.get('if-range');
  const range=match&&match!==etag?null:request.headers.get('range');
  const bounds=rangeFor(range,file.size);
  if(!bounds)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+file.size}});
  const [first,last]=bounds, length=last-first+1;
  const headers={'Content-Type':file.type,'Content-Length':String(length),'Accept-Ranges':'bytes',
    'Cache-Control':file.cache,'X-Content-Type-Options':'nosniff','ETag':etag};
  if(file.download)headers['Content-Disposition']='attachment; filename="'+file.download+'"';
  if(range)headers['Content-Range']='bytes '+first+'-'+last+'/'+file.size;
  const options={headers,status:range?206:200};
  if(request.method==='HEAD')return new Response(null,options);
  const direct=range && file.ranges?.[first+'-'+last];
  if(direct){
    const body=await env.ASSETS.fetch(new URL('/'+direct,url.origin).href);
    if(body.status===200 && body.body && (!body.headers.has('content-length')||Number(body.headers.get('content-length'))===length)){
      headers['X-EC-Range']='native';
      // ASSETS can omit Content-Length. Enforce the selected range length on
      // the outgoing stream without buffering an entire source asset.
      const directStream=new FixedLengthStream(length);
      ctx.waitUntil(body.body.pipeTo(directStream.writable).catch(()=>{}));
      return new Response(directStream.readable,options);
    }
    await body.body?.cancel();
  }
  const stream=new FixedLengthStream(length);
  async function pipe(){
    let offset=0;
    for(const part of file.parts){
      const begin=offset;offset+=part.size;
      if(offset<=first)continue;
      if(begin>last)break;
      const from=Math.max(first-begin,0),to=Math.min(last-begin,part.size-1);
      const partial=from>0||to<part.size-1;
      const res=await env.ASSETS.fetch(new URL('/'+part.name,url.origin).href,
        partial?{headers:{Range:'bytes='+from+'-'+to}}:undefined);
      if(!res.ok||!res.body)throw Error('Missing release part');
      if(res.status===206 && res.headers.get('content-range')!=='bytes '+from+'-'+to+'/'+part.size)
        throw Error('Incorrect release part range');
      // Keep full installer downloads inside the native stream pipeline.
      // Per-chunk JS copying is reserved for origins that ignore Range.
      if(!partial||res.status===206){
        await res.body.pipeTo(stream.writable,{preventClose:true});
        continue;
      }
      let position=begin;
      const writer=stream.writable.getWriter();
      try{
        for await(const bytes of res.body){
          const a=Math.max(0,first-position), b=Math.min(bytes.length,last-position+1);
          if(b>a)await writer.write(bytes.subarray(a,b));
          position+=bytes.length;
          if(position>last)break;
        }
      }finally{writer.releaseLock()}
    }
    await stream.writable.close();
  }
  ctx.waitUntil(pipe().catch(e=>stream.writable.abort(e)));
  return new Response(stream.readable,options);
}
