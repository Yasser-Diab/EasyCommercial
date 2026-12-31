// Native downloads and archived PDF responses pass through untouched.
export async function reportFetch(url,options){
  if(window.priceOfferDesktop?.renderCloudReport){
    const headers=new Headers(options?.headers ?? url?.headers);
    headers.set('X-Report-Native','1');
    options={...options,headers};
  }
  const response=await fetch(url,options);
  if(!response.ok||response.headers.get('Content-Type')!=='application/vnd.easycommercial.print+json')return response;
  if(!window.priceOfferDesktop?.renderCloudReport)throw Error('This report needs the EasyCommercial desktop renderer.');
  const job=await response.json();
  if(options?.signal?.aborted)throw new DOMException('Cancelled','AbortError');
  const {buffer,pageCount,detailPages,hasCover}=await window.priceOfferDesktop.renderCloudReport(job);
  if(options?.signal?.aborted)throw new DOMException('Cancelled','AbortError');
  const headers=new Headers(response.headers);
  headers.delete('Content-Length');headers.delete('Content-Encoding');
  headers.set('Content-Type',job.type==='html'?'text/html; charset=utf-8':'application/pdf');
  if(pageCount!=null)headers.set('X-Certificate-Page-Count',String(pageCount));
  if(detailPages!=null)headers.set('X-Certificate-Detail-Pages',String(detailPages));
  if(hasCover!=null)headers.set('X-Certificate-Has-Cover',hasCover?'1':'0');
  return new Response(buffer,{headers});
}
