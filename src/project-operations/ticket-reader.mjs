// A keyboard wedge can inherit the operator's Arabic input layout.
export function normalizeTicket(value){
 return String(value??'').trim().toUpperCase().replace(/^ثؤ/, 'EC')
   .replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
}
// USB scanners in keyboard mode terminate with Enter. Never intercept a text editor.
export function listenForTicket(onCode,dialog){
 let code='',last=0;
 function key(e){
  if(e.target.closest?.('input,textarea,select,[contenteditable=true]')||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
  const current=e.target.closest?.('dialog,[role=dialog]')||null;
  if((dialog||null)!==current)return;
  if(Date.now()-last>110)code='';
  last=Date.now();
  if(e.key.length===1){
    const character=/^Key[EC]$/.test(e.code)?e.code.slice(-1):e.code==='Minus'?'-':e.key;
    code=normalizeTicket((code+character).slice(-24));
  }
  else if(e.key==='Enter'&&/^EC1-\d{20}$/.test(code)){e.preventDefault();e.stopPropagation();onCode(code);code='';}
  else code='';
 }
 window.addEventListener('keydown',key,true);
 return ()=>window.removeEventListener('keydown',key,true);
}
