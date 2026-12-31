// All operations records store millimetres. Conversions are for display only.
function lengths(request,locale){
 const unit=['mm','m'].includes(request)?request:'cm';
 const label=locale==='ar'?{mm:'مم',cm:'سم',m:'م'}[unit]:unit;
 const size=n=>n==null||n===''?'':Number.isFinite(Number(n))?Number((n/{mm:1,cm:10,m:1000}[unit]).toFixed(6)):n;
 const title=text=>String(text).replace(/\bmm\b|مم/g,label);
 return {unit,label,size,title};
}
module.exports={lengths};
