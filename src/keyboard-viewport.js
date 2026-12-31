// Android resizes the WebView for the IME. Reveal the focused editor inside
// its own nested scrollers after the resize, without stealing focus or selection.
export function installKeyboardViewport(){
  if(!(/Android/i.test(navigator.userAgent)||window.Capacitor?.getPlatform?.()==='android'))return;
  const vv=window.visualViewport,root=document.documentElement;
  let frame,timer;
  function reveal(){
    const el=document.activeElement;
    if(!el?.matches('textarea,input:not([type=checkbox],[type=radio],[type=button],[type=hidden]),[contenteditable=true],[contenteditable=plaintext-only]')||el.readOnly)return;
    const top=vv?.offsetTop||0,bottom=top+(vv?.height||innerHeight);
    let lo=top,hi=bottom;
    // Include scroll containers, clipped dialogs, and fixed table headings.
    for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){
      if(!/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowY))continue;
      const rect=p.getBoundingClientRect();
      const heading=p.matches('.smart-table-scroll,.pc-grid-scroll,.ops-spec-scroll,.data-grid-scroll,.hd-grid')?
        p.querySelector('thead')?.getBoundingClientRect().height||0:0;
      lo=Math.max(lo,rect.top+heading);
      hi=Math.min(hi,rect.bottom);
    }
    const box=el.getBoundingClientRect();
    if(box.top<lo+4||box.bottom>hi-6){
      el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
      const b=el.getBoundingClientRect();
      if(b.bottom>bottom&&b.height<bottom-top)window.scrollBy(0,b.bottom-bottom+10);
    }
  }
  function schedule(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      const size=Math.round(Math.min(vv?.height||innerHeight,innerHeight));
      const overlay=vv?.scale===1&&innerHeight-size>72;
      root.toggleAttribute('data-ec-ime',overlay);
      if(overlay)root.style.setProperty('--ec-screen-height',size+'px');
      else root.style.removeProperty('--ec-screen-height');
      reveal();
    });
    clearTimeout(timer);
    timer=setTimeout(reveal,220);
  }
  window.addEventListener('resize',schedule);
  vv?.addEventListener('resize',schedule);
  document.addEventListener('focusin',schedule);
  // Android may pan the visual viewport after the resize event finishes.
  vv?.addEventListener('scroll',()=>{
    if(root.hasAttribute('data-ec-ime')){clearTimeout(timer);timer=setTimeout(reveal,120)}
  },{passive:true});
  window.addEventListener('pageshow',schedule);
  schedule();
}
