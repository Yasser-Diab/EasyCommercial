// Only attach a workspace credential to the pinned EC application API.
export function installCloudTransport(origin,session){
  let workspace;
  const native=window.fetch.bind(window);
  window.fetch=async(request,options={})=>{
    const url=new URL(request instanceof Request?request.url:request,location.href);
    if(!workspace||url.origin!==origin||!url.pathname.startsWith('/api/'))return native(request,options);
    const current=workspace;
    const pending=session.renew();
    if(pending)await pending; // Never replay a submitted business operation.
    if(current!==workspace)throw new DOMException('Company changed','AbortError');
    const headers=new Headers(options.headers??request.headers);
    if(!headers.has('Authorization'))headers.set('Authorization','Bearer '+current);
    const response=await native(request,{...options,headers,redirect:'error',credentials:'omit'});
    if(response.status===401&&current===workspace&&
       ['/api/bootstrap','/api/subscription/status','/api/lookups'].includes(url.pathname)){
      window.dispatchEvent(new Event('ec-workspace-ended'));
    }
    return response;
  };
  return value=>{workspace=value};
}
