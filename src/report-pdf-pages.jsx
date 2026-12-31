import {useEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {initialPageSetup,paperSizes} from './report-page-setup.jsx';
GlobalWorkerOptions.workerSrc=worker;
function detect(width,height){const landscape=width>height,[w,h]=landscape?[height,width]:[width,height],paper=Object.keys(paperSizes).find(key=>Math.abs(paperSizes[key][0]-w)<1&&Math.abs(paperSizes[key][1]-h)<1)||'Custom';return {...initialPageSetup,paper,orientation:landscape?'landscape':'portrait',width,height,margins:{...initialPageSetup.margins}};}
function Page({pdf,index,t,setup,onSetupChange,onDetected,initialSize}){
  const canvas=useRef(null),root=useRef(null),[page,setPage]=useState(null),[visible,setVisible]=useState(index===1),[drag,setDrag]=useState(null),dragRef=useRef(null);
  useEffect(()=>{
    if(!window.IntersectionObserver){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{rootMargin:'800px'});
    observer.observe(root.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=canvas.current;
    if(!visible){el.width=el.height=0;return;}
    let active=true,task;
    pdf.getPage(index).then(p=>{
      if(!active)return;
      const v=p.getViewport({scale:1}),width=v.width*25.4/72,height=v.height*25.4/72;
      setPage({width,height});
      if(index===1)onDetected?.(detect(width,height));
      // PDF.js positions individual glyphs in page coordinates. Inherited RTL
      // shifts each one by a different width, including numbers and punctuation.
      const target=Math.max(1100,Math.min(1900,root.current.clientWidth*(window.devicePixelRatio||1.5)));
      const scale=Math.min(target/v.width,Math.sqrt(2500000/(v.width*v.height)));
      const viewport=p.getViewport({scale});
      el.width=Math.ceil(viewport.width);
      el.height=Math.ceil(viewport.height);
      const ctx=el.getContext('2d',{alpha:false});
      ctx.direction='ltr';
      task=p.render({canvasContext:ctx,viewport});
      return task.promise;
    }).catch(error=>{if(active&&error.name!=='RenderingCancelledException')console.error(error);});
    return ()=>{active=false;task?.cancel();};
  },[pdf,index,visible]);
  const value=drag||setup||(page?detect(page.width,page.height):initialPageSetup),m=value.margins;
  function move(event){if(!dragRef.current||!page)return;const {edge}=dragRef.current,rect=root.current.getBoundingClientRect(),horizontal=['left','right'].includes(edge),total=horizontal?page.width:page.height,position=horizontal?(event.clientX-rect.left)/rect.width:(event.clientY-rect.top)/rect.height;const max=total-Number(value.margins[({top:'bottom',bottom:'top',left:'right',right:'left'})[edge]])-40;const next=Math.max(0,Math.min(200,max,Math.round((['right','bottom'].includes(edge)?1-position:position)*total*2)/2));const result={...value,margins:{...m,[edge]:next}};dragRef.current.value=result;setDrag(result);}
  function end(event){if(!dragRef.current)return;const next=dragRef.current.value;dragRef.current=null;setDrag(null);event.currentTarget.releasePointerCapture?.(event.pointerId);if(next)onSetupChange?.(next);}
  return <figure className="report-paper" ref={root} style={{aspectRatio:`${(page||initialSize||initialPageSetup).width}/${(page||initialSize||initialPageSetup).height}`}}><canvas ref={canvas} dir="ltr" style={{direction:'ltr'}} aria-label={t('صفحة','Page')+' '+index}/>{!visible&&<span className="report-page-placeholder">{t('صفحة','Page')} {index}</span>}
    {page&&onSetupChange&&['top','right','bottom','left'].map(edge=><button type="button" key={edge} className={'report-margin-guide '+edge} aria-label={t('تحريك الهامش','Move margin')+' '+edge} title={m[edge]+' mm'} style={{[edge]:`${Number(m[edge])/(edge==='top'||edge==='bottom'?page.height:page.width)*100}%`}} onPointerDown={event=>{event.preventDefault();dragRef.current={edge};setDrag(value);event.currentTarget.setPointerCapture(event.pointerId);}} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={event=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const delta=['ArrowUp','ArrowLeft'].includes(event.key)?-.5:.5;onSetupChange({...value,margins:{...m,[edge]:Math.max(0,Math.min(200,Number(m[edge])+delta))}});}}><span>{Number(m[edge])} mm</span></button>)}
    <figcaption dir={t('rtl','ltr')}>{t('صفحة','Page')} <bdi dir="ltr">{index} / {pdf.numPages}</bdi>{page&&<> · <bdi dir="ltr">{page.width.toFixed(1)} × {page.height.toFixed(1)} mm</bdi></>}</figcaption></figure>;
}
export default function PdfPages({blob,url,t,setup,onSetupChange,onDetected}){
  const [pdf,setPdf]=useState(null),[initialSize,setInitialSize]=useState(null),[error,setError]=useState(null),[guides,setGuides]=useState(true);
  useEffect(()=>{let live=true,task;setPdf(null);setInitialSize(null);setError(null);(async()=>{const data=new Uint8Array(await (blob||await(await fetch(url)).blob()).arrayBuffer());if(!live)return;task=getDocument({data,isEvalSupported:false});const doc=await task.promise;if(!live){task.destroy();return;}const first=await doc.getPage(1),view=first.getViewport({scale:1});if(live){setInitialSize({width:view.width,height:view.height});setPdf(doc);}else task.destroy();})().catch(e=>{if(live)setError(e);});return()=>{live=false;task?.destroy();};},[blob,url]);
  return <section className="report-break-preview"><div className="report-page-toolbar"><strong>{t('معاينة فواصل الصفحات','Page-break preview')}</strong><label><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/>{t('إظهار أدلة الهوامش','Show margin guides')}</label>{pdf&&<bdi>{pdf.numPages} {t('صفحة','pages')}</bdi>}</div>{error?<><p role="alert">{error.message}</p><iframe title={t('معاينة PDF','PDF preview')} src={url}/></>:pdf?<div className="report-paper-stack" dir={t('rtl','ltr')}>{Array.from({length:pdf.numPages},(_,i)=><Page key={i} pdf={pdf} index={i+1} {...{t,setup,onDetected,initialSize}} onSetupChange={guides?onSetupChange:null}/>)}</div>:<p role="status">{t('جارٍ تحميل الصفحات…','Loading pages…')}</p>}</section>;
}
