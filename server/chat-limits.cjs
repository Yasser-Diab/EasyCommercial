const MAX_ATTACHMENT_BYTES=1_500_000_000;
function declaredSize(entries){
  if(entries.some(entry=>!Number.isSafeInteger(entry.size_bytes)||entry.size_bytes<0))return {error:'Attachment file sizes must be non-negative whole bytes',status:400};
  const total=entries.reduce((sum,entry)=>sum+entry.size_bytes,0);
  if(!Number.isSafeInteger(total)||total>MAX_ATTACHMENT_BYTES)return {error:'Attachments are limited to 1.5 GB per send (before compression)',status:413};
  return {total};
}
module.exports={MAX_ATTACHMENT_BYTES,declaredSize};
