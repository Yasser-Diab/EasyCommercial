const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// A numeric date, reference or amount may have no strong LTR character.
const bdi=s=>(/^[+\-\d][\d.,%+\-/:\s]*$/.test(String(s))?'<bdi dir="ltr">':'<bdi>')+esc(s)+'</bdi>';
function display(v,kind,precision,unit){
 if(typeof v!=='number')return bdi(v);
 const digits=kind==='money'?2:kind==='percent'?precision:6;
 // A deduction with no previous payments can be negative zero. Keep real deductions signed.
 const text=(v===0?0:v).toLocaleString('en-US',{minimumFractionDigits:kind==='money'?2:0,maximumFractionDigits:digits});
 return '<bdi dir="ltr" class="numeric">'+text+(kind==='percent'?'%':kind==='area'?' m²':unit?' '+esc(unit):'')+'</bdi>';
}
function html(model){
 const report=model.paymentReport,{sections,logos,meta,pageSetup,heading,issueDate,identity,reference,company,subtitle}=report;
 const c=report.options.studio,f=c.flags,{width,height,margins:m}=pageSetup;
 const value=(v,k,unit)=>display(v,k,model.percentagePrecision,unit);
 const brand=logos.length?'<div class="marks">'+logos.map(uri=>'<img alt="" src="'+esc(uri)+'">').join('')+'</div>':'';
 const qr=f.qr&&model.qr?'<img class="qr" alt="" src="'+esc(model.qr)+'">':'';
 const header=`<header class="${qr?'coded':''}">${brand}<div class="brand">${company?'<b>'+bdi(company)+'</b>':''}${subtitle?'<small>'+bdi(subtitle)+'</small>':''}</div>
 <div class="number"><b>${bdi(heading)}</b><small>${[issueDate,model.currency,model.watermark].filter(Boolean).map(bdi).join(' · ')}</small></div>${qr}</header>`;
 const grid=require('./header-grid.cjs').headerGrid(meta,pageSetup,c.size);
 const metadata=grid.rows.map(row=>'<div class="field-row">'+row.map(({field,start,span})=>
   `<div data-key="${esc(field.key)}" style="text-align:${field.align};grid-column:${start+1}/span ${span}"><small>${bdi(field.label)}</small><b>${bdi(field.value)}</b></div>`).join('')+'</div>').join('');
 const footer=[f.website&&model.issuer.website,reference,f.software&&model.appVersion&&'EasyCommercial '+model.appVersion,
   f.prepared&&[model.preparedBy&&'By '+model.preparedBy,model.preparedAt].filter(Boolean).join(' · ')].filter(Boolean).map(bdi).join('');
 const page= `<article>${header}<div class="fields">${metadata}</div><div class="identity">${bdi(identity)}</div><main></main>
   <footer>${footer}${f.pages?'<b dir="ltr" class="pages"></b>':''}</footer></article>`;
 function table({cols,rows,headerRows,stagePeriod}){
   const headerText=s=>model.paymentReport.options.language==='both'?String(s).split(' / ').map(bdi).join('<br>'):bdi(s);
   const levels=headerRows||[cols.map((k,start)=>({...k,start}))];
   const head=levels.map(level=>'<tr>'+level.map(k=>
     `<th colspan="${k.span||1}" rowspan="${k.depth||1}" style="text-align:${k.align||'center'}">${headerText(k.label)}</th>`
   ).join('')+'</tr>').join('');
   const tracks=cols.map(k=>`<col data-weight="${k.weight}" data-width="${k.width||0}" data-label="${esc(k.label)}">`).join('');
   const body=rows.map(({style='',values={},caption,context})=>{
     const start=`<tr class="${style}" data-context="${esc(context)}">`;
     if(style==='group')return start+'<td colspan="'+cols.length+'">'+bdi(caption)+'</td></tr>';
     let label=caption;
     const lead=caption?cols.findIndex(k=>values[k.key]!=null):0;
     const cells=cols.map((k,index)=>{
       if(lead>1&&index<lead){
         label='';
         return index?'':'<td colspan="'+lead+'">'+bdi(caption)+'</td>';
       }
       let v=values[k.key],content=value(v,k.kind,k.inlineUnit&&values.stageUnit);
       if(k.subKey&&values[k.subKey])content+='<small>'+bdi(values[k.subKey])+'</small>';
       if(label&&(!v&&v!==0)){content=bdi(label);label='';}
       return `<td data-index="${index}" style="text-align:${k.align}">${content}</td>`;
     });
     if(label)cells[0]=cells[0].replace('>', '><small>'+bdi(label)+'</small> ');
     return start+cells.join('')+'</tr>';
   }).join('');
   const period=stagePeriod?'<div class="stage-period">'+bdi(stagePeriod)+'</div>':'';
   return `${period}<table class="${headerRows?'staged':''}"><colgroup>${tracks}</colgroup><thead>${head}</thead><tbody>${body}</tbody></table>`;
 }
 function content(block){
   if(block.letterAmounts)return '<div class="letter-amounts">'+
     (block.previous?'<div class="letter-previous">'+block.previous.map(bdi).join('')+'</div>':'')+table(block)+'</div>';
   if(block.cols)return table(block);
   if(block.metrics)return '<div class="metrics">'+block.metrics.map(([k,v,type,b])=>
    `<div class="${b?'due':''}"><small>${bdi(k)}</small><strong>${value(v,type)}</strong></div>`).join('')+'</div>';
   if(block.people)return (block.company?'<div class="letter-company">'+bdi(block.company)+'</div>':'')+`<div class="sign"><div class="signatories">${block.people.map(p=>`<div><bdi>${esc(p.name||p.title)}</bdi>${p.name&&p.title?'<small>'+bdi(p.title)+'</small>':''}</div>`).join('')}</div>${block.stamp?'<div class="stamp">'+bdi(block.stamp)+'</div>':''}</div>`;
   return '<div class="note">'+bdi(block.note)+'</div>';
 }
 const source=sections.map(s=>s.blocks.map((block,i)=>
   `<section data-id="${s.kind}" ${block.dir?'dir="'+block.dir+'"':''} data-break="${!!block.newPage}" class="${block.correspondence?'salutation ':''}${block.ending?'closing ':''}${block.letterSign?'letter-sign':''}">${block.correspondence?
     (block.letterDate?'<bdi dir="ltr" class="letter-date">'+esc(block.letterDate)+'</bdi>':'')+(block.subject?'<h2>'+bdi(block.subject)+'</h2>':'')
     :!i||block.title?'<h2>'+bdi(block.title||s.title)+'</h2>':''}${content(block)}</section>`).join('')).join('');
 return `<!doctype html><html dir="${model.direction}" lang="${model.locale}"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
 <style>
 @page{size:${width}mm ${height}mm;margin:0}
 *{box-sizing:border-box}body{margin:0;background:white;color:${c.text};font:${c.size}pt/1.28 '${c.font}',Arial,sans-serif;print-color-adjust:exact;overflow-wrap:anywhere}
 b,strong,th,h2{font-weight:${c.weight}}small{display:block;color:#55585c;font-size:.88em}
 article{width:${width}mm;height:calc(${height}mm - .35mm);padding:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;display:flex;flex-direction:column;break-after:page}
 article:last-child{break-after:auto}main{flex:auto;min-height:0;display:flex;flex-direction:column}
 header,footer,.identity,.fields,section{flex:none}header,footer{display:flex;align-items:center;gap:3mm}footer{flex-wrap:wrap}
 header{position:relative;border-bottom:1.2pt solid ${c.accent};padding-bottom:2mm}
 .marks{display:flex;align-items:center;gap:2mm;max-width:40%;min-width:0;flex:0 1 auto}
 .marks img{max-width:${c.logoWidth}mm;height:${c.logoHeight}mm;object-fit:contain;min-width:0;display:block}
 header .qr{width:16mm;height:16mm;object-fit:contain;flex:none}
 .brand{min-width:0;flex:1;text-align:center}
 .brand b,.brand small{display:flex;justify-content:center;align-items:center}
 .brand b{color:${c.accent};font-size:1.2em}
 .brand bdi{display:block;flex:none;width:max-content;white-space:nowrap}
 .number{text-align:end;flex:none;max-width:34%}.number b{font-size:1.32em}header small{margin-top:.75mm}
 .front header{flex-direction:column;gap:1.8mm;padding-bottom:4mm}
 .front .marks{width:100%;max-width:none;flex:none;height:${height*.16}mm;gap:5mm;border-bottom:1.2pt solid ${c.accent};box-sizing:content-box;padding-bottom:3.5mm;margin-bottom:3.5mm}
 .front .marks img{flex:var(--ratio,1) 1 0;width:0;max-width:none;height:100%}
 .front .marks img:only-child,.letter-page .marks img:only-child{flex:1 1 100%;width:100%;object-position:center}
 .front .brand,.front .number{width:100%;max-width:none;flex:none;text-align:center}
 .front .brand:empty{display:none}.front .brand b{font-size:1.55em}.front .number b{font-size:1.8em}
 .front .number small{font-size:1em;margin-top:1.3mm}
 .front .coded :is(.brand,.number){padding-inline:19mm}
 .front .qr{position:absolute;inset-inline-end:0;bottom:4mm}
 .front header.coded .number:only-of-type,.front .brand:empty+.number{min-height:16mm}
 .fields{display:grid;gap:1.8mm;padding:2.4mm 0;border-bottom:1px solid ${c.line}}
 .field-row{display:grid;grid-template-columns:${grid.weights.map(n=>'minmax(0,'+n+'fr)').join(' ')};column-gap:3mm}
 .field-row>div{min-width:0;display:grid;grid-row:1/3;grid-template-rows:subgrid}
 .field-row small{align-self:end}.field-row b{font-size:1.04em;align-self:start}
 .front .fields{padding:4mm 0;gap:2.6mm;font-size:1.08em}
 .metrics{display:flex;flex-wrap:wrap;align-items:stretch}
 .identity{font-size:.95em;margin-top:1.5mm;font-weight:600}
 .metrics{gap:1px;background:${c.line};border:1px solid ${c.line}}.metrics>div{flex:1 1 auto;padding:1.8mm 2mm;min-width:min(28mm,100%);background:${c.row}}
 .metrics strong{font-size:1.08em;display:block;margin-top:.6mm}.metrics .due{background:${c.total}}.metrics .due strong{font-size:1.3em}
 h2{margin:1mm 0 1.6mm;color:${c.accent};font-size:1.16em}section{margin-top:2.2mm}
 section[data-id=cover] h2{margin:4mm 0;text-align:center;font-size:1.35em}
 section[data-id=cover] table{font-size:1.12em}
 section[data-id=cover] th{padding-block:${c.padding+1.6}mm}
 section[data-id=cover] td{padding-block:${c.padding+2.1}mm}
 section[data-id=cover] td small{margin-top:.6mm}
 section[data-id=cover] .total td{border-top:1pt solid ${c.accent}}
 .note{white-space:pre-line;padding-inline:1mm}
 section[data-id=letter] .note{font-size:${c.letter.size}pt;line-height:1.65;text-align:${c.letter.align};overflow-wrap:anywhere}
 section[data-id=letter] .sign{max-width:80mm;margin-block-start:4mm;margin-inline:${c.letter.signature==='end'?'auto 0':c.letter.signature==='start'?'0 auto':'auto'}}
 .letter-page header{position:relative;justify-content:center;padding-bottom:3mm}
 .letter-page header.coded{padding-inline:18mm;min-height:17mm}
 .letter-page .number,.letter-page .marks+.brand{display:none}
 .letter-page .marks{width:100%;max-width:none;height:${Math.min(39,height*.15)}mm;gap:6mm}
 .letter-page .marks img{flex:var(--ratio,1) 1 0;width:0;max-width:none;height:100%}
 .letter-page .qr{position:absolute;inset-inline-end:0;top:0;width:14mm;height:14mm}
 .letter-page main{padding-inline:4%}
 .letter-page .salutation{margin-top:5mm}
 .letter-date{float:inline-end;font-size:${c.letter.size}pt;color:#505050;margin-inline-start:4mm}
 .salutation .note:first-line{font-weight:${c.weight};font-size:1.08em}
 .letter-amounts{width:min(100%,158mm);margin:1mm auto 1.6mm}
 .letter-amounts table{font-size:${Math.min(12,c.letter.size)}pt}
 .letter-amounts col:first-child{width:65%}
 .letter-amounts td,.letter-amounts th{padding:${c.padding+.45}mm 2.8mm}
 .letter-previous{display:flex;justify-content:space-between;align-items:center;gap:2mm;font-size:1em;color:#51555a;margin:0 0 1.4mm}
 .letter-sign{max-width:88mm;min-width:min(69mm,100%);align-self:${c.letter.signature==='center'?'center':c.letter.signature==='start'?'self-start':'self-end'};text-align:center;margin-top:3mm}
 .letter-company{font-weight:${c.weight};line-height:1.35;margin-bottom:1mm}
 section.letter-sign .sign{margin:0 auto;justify-content:center}
 .letter-sign .signatories{justify-content:center}
 th bdi{white-space:pre-line}
 .stage-period{color:#51555a;font-size:.91em;text-align:end;margin-block-end:1mm}
 .staged thead th,.staged thead tr+tr th{padding-block:${Math.max(.65,c.padding*.76)}mm;line-height:1.14}
 section[data-id=cover] .staged thead th{padding-block:${Math.max(.85,c.padding)}mm}
 .staged thead tr+tr th{font-size:.92em;font-weight:500;background:${c.total}}
 .staged thead tr:last-child th{font-weight:${c.weight}}
 table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:.96em;font-variant-numeric:tabular-nums}
 tr{break-inside:avoid}th,td{vertical-align:middle;padding:${c.padding}mm 1.1mm;border:${c.border}mm solid ${c.line}}
 th{background:${c.head};line-height:1.22}td{background:${c.row}}.group td,.subtotal td,.total td{background:${c.total};font-weight:${c.weight}}.total td{background:${c.head}}
 .numeric{white-space:nowrap}section[data-id=approvals]{display:flex;align-items:center;gap:4mm}
 .sign{flex:1;min-width:0;display:flex;gap:5mm;align-items:center}.signatories{flex:1;display:flex;gap:5mm;row-gap:10mm}
 .signatories>div{border-top:1px solid #626262;text-align:center;padding-top:1.3mm;margin-top:9mm;font-weight:600}
 .stamp{border:1px solid ${c.line};border-radius:50%;width:21mm;height:21mm;display:grid;place-items:center;text-align:center;font-size:.8em}
 footer{margin-top:2.5mm;border-top:.65pt solid ${c.accent};padding-top:1.6mm;font-size:.8em;justify-content:space-between;color:#494949}
 footer:empty,.fields:empty,.signatories:empty{display:none}.pages{margin-inline-start:auto}section[data-id=detail] table{font-size:.89em}section[data-id=detail] :is(th,td){padding-inline:.75mm}
 </style></head><body data-continued="${esc(report.continued)}"><template id="paper">${page}</template><template id="source">${source}</template></body></html>`;
}

// Serialized into the isolated print window. Measure actual text and the page
// after fonts and logos load, then move complete rows, never individual cells.
async function paginate(){
 await document.fonts.ready;
 const root=document.body,src=root.querySelector('#source').content;
 const pages=[],detail=new Set(),continued=root.dataset.continued;
 const canvas=document.createElement('canvas').getContext('2d');
 let main,lastKind;
 // Resolve intrinsic logo proportions once. Cloned headers then have stable
 // geometry before measuring available room for each page's table.
 const imageSizes=await Promise.all(Array.from(root.querySelector('#paper').content.querySelectorAll('.marks img'),async node=>{
   const img=new Image();
   img.src=node.src;
   await img.decode().catch(()=>{});
   return img.naturalHeight?img.naturalWidth/img.naturalHeight:0;
 }));
 function fitHeader(paper){
   const marks=paper.querySelector('.marks');
   if(marks){
     Array.from(marks.children).forEach((img,i)=>{
       const ratio=imageSizes[i];
       if(!ratio){img.remove();return;}
       img.style.setProperty('--ratio',String(Math.max(.35,Math.min(6,ratio))));
       if(!paper.matches('.front,.letter-page'))img.style.width=parseFloat(getComputedStyle(img).height)*ratio+'px';
     });
     if(!marks.childElementCount)marks.remove();
   }
   const brand=paper.querySelector('.brand');
   for(const text of brand.querySelectorAll('bdi')){
     const space=text.parentElement.getBoundingClientRect().width-1;
     const full=text.getBoundingClientRect().width;
     if(space>0&&full>space){
       text.style.fontSize=(Math.floor(990*space/full)/10)+'%';
       const scaled=text.getBoundingClientRect().width;
       if(scaled>space)text.style.transform='scaleX('+space/scaled+')';
     }
   }
 }
 function newPage(full=false,front=false,letter=lastKind==='letter'&&main?.parentElement.classList.contains('letter-page')){
   const paper=document.querySelector('#paper').content.firstElementChild.cloneNode(true);
   if(front)paper.classList.add('front');
   if(letter)paper.classList.add('letter-page');
   paper.querySelector(full?'.identity':'.fields').remove();
   if(letter)paper.querySelector('.fields,.identity')?.remove();
   const count=paper.querySelector('.pages');
   if(count)count.textContent='000 / 000';
   root.append(paper);
   fitHeader(paper);
   pages.push(paper);main=paper.querySelector('main');
 }
 function fits(){
   return main.lastElementChild.getBoundingClientRect().bottom<=main.getBoundingClientRect().bottom-.6;
 }
 // Allocate the remaining width by content after user widths and numeric minima.
 function measure(table,rows){
   const columns=Array.from(table.querySelectorAll('col'));
   const example=table.querySelector('th');
   const room=main.getBoundingClientRect().width-3;
   let px=parseFloat(getComputedStyle(table).fontSize);
   const padding=parseFloat(getComputedStyle(example).paddingLeft)*2+3;
   for(let attempt=0;attempt<12;attempt++){
     table.style.fontSize=px+'px';
     const widths=columns.map((col,i)=>{
       canvas.font=getComputedStyle(example).fontWeight+' '+px+'px '+getComputedStyle(col).fontFamily;
       const width=v=>canvas.measureText(v).width;
       const label=Math.max(...col.dataset.label.split(/\s+/).map(width));
       let min=0,max=0;
       for(const row of rows){
         const cell=row.querySelector('[data-index="'+i+'"]');
         if(!cell||cell.colSpan>1)continue;
         const n=cell.querySelector('.numeric');
         if(n)min=Math.max(min,width(n.textContent));
         if(max<160)max=Math.max(max,width(cell.textContent.slice(0,100)));
       }
       const custom=+col.dataset.width;
       return {min:Math.max(min+1,Math.min(125,label),px*1.6)+padding,pref:custom*room/100,
        weight:custom?0:(+col.dataset.weight>=30?col.dataset.weight*2:+col.dataset.weight)*Math.max(.6,Math.min(1.75,Math.max(max,label)/70))};
     });
     const used=widths.reduce((s,k)=>s+k.min,0);
     if(used>room&&px>9.25){px=Math.max(9.25,px-.6);continue;}
     const extra=widths.reduce((s,k)=>s+Math.max(0,k.pref-k.min),0);
     const spare=Math.max(0,room-used),sum=widths.reduce((s,k)=>s+k.weight,0);
     const sizes=widths.map(w=>w.min+(extra?Math.max(0,w.pref-w.min)*Math.min(1,spare/extra):0)+Math.max(0,spare-extra)*(sum?w.weight/sum:1/widths.length));
     const total=sizes.reduce((s,v)=>s+v,0);
     Array.from(table.querySelectorAll('col')).forEach((col,i)=>col.style.width=sizes[i]*100/total+'%');
     break;
   }
 }
 function shrinkNumbers(container){
   for(const n of container.querySelectorAll('td>.numeric')){
     const cell=n.parentNode,space=cell.clientWidth-2*parseFloat(getComputedStyle(cell).paddingLeft);
     const width=n.getBoundingClientRect().width;
     if(width>space&&space>0)n.style.fontSize=Math.floor(98*space/width)+'%';
   }
 }
 newPage(true,src.firstElementChild?.dataset.id==='cover',src.firstElementChild?.classList.contains('salutation'));
 await Promise.all([...document.images].map(img=>img.decode().catch(()=>{})));
 for(const section of Array.from(src.children)){
   const kind=section.dataset.id;
   if(lastKind&&(section.dataset.break==='true'||lastKind!==kind&&[lastKind,kind].some(k=>k==='cover'||k==='letter')))newPage([lastKind,kind].some(k=>k==='cover'||k==='letter'),kind==='cover',section.classList.contains('salutation'));
   if(kind==='letter'&&lastKind!==kind)main.parentElement.querySelector('.fields,.identity')?.remove();
   lastKind=kind;
   const table=section.querySelector(':scope > table');
   if(!table){
     main.append(section);
     window.fitReportSignatures?.(section);
     if(!fits()&&kind==='approvals'){
       const above=section.previousElementSibling,table=above?.querySelector('table');
       if(table){
         // If close to fitting, recover the necessary space from row padding.
         const old=Array.from(table.querySelectorAll('td'),td=>[td,parseFloat(getComputedStyle(td).paddingTop)]);
         for(const k of [.88,.75,.65]){
           for(const [td,pad] of old)td.style.paddingBlock=Math.max(1.5,pad*k)+'px';
           if(fits())break;
         }
         if(!fits()){
           for(const [td] of old)td.style.paddingBlock='';
           const lines=Array.from(table.tBodies[0].rows);
           let first=lines.length-1;
           while(first>0&&lines[first].matches('.total,.subtotal'))first--;
           while(first>0&&lines[first-1].classList.contains('group'))first--;
           if(first>0||above.previousElementSibling){
             const moved=above.cloneNode(true),target=moved.querySelector('tbody');
             target.replaceChildren(...lines.slice(first));
             if(!first)above.remove();
             else if(lines[first].dataset.context){
               const row=target.insertRow(0);row.className='group';
               const td=row.insertCell();td.colSpan=table.querySelectorAll('col').length;
               td.textContent=lines[first].dataset.context+' · '+continued;
             }
             newPage();main.append(moved,section);
             if(above.dataset.id==='detail')detail.add(main);
           }
         }
       }
     }
     if(!fits()&&main.children.length>1){
       const prev=section.previousElementSibling;
       const move=section.classList.contains('letter-sign')&&prev?.classList.contains('closing')&&prev.previousElementSibling;
       const old=main;
       newPage();
       if(move)main.append(prev);
       main.append(section);window.fitReportSignatures?.(section);
       if(move&&!fits())old.append(prev);
     }
     if(!fits())throw Error('Certificate block needs more page space. Increase the paper size or reduce margins.');
     if(kind==='approvals'&&section===main.lastChild&&!src.children.length)section.style.marginTop='auto';
     continue;
   }
   const rows=Array.from(table.tBodies[0].rows);
   table.tBodies[0].replaceChildren();
   main.append(section);
   measure(table,rows);
   const blank=section.cloneNode(true);
   let block=section,body=table.tBodies[0];
   function next(context){
     if(!body.children.length)block.remove();
     newPage();
     block=blank.cloneNode(true);main.append(block);
     body=block.querySelector('tbody');
     if(context){
       const line=body.insertRow();line.className='group';
       const cell=line.insertCell();cell.colSpan=table.querySelectorAll('col').length;
       cell.textContent=context+' · '+continued;
     }
   }
   for(let i=0;i<rows.length;){
     const start=i;
     while(rows[i]?.classList.contains('group'))i++;
     const row=rows[i++]||rows[start];
     while(rows[i]?.matches('.total,.subtotal'))i++;
     const batch=rows.slice(start,i);
     body.append(...batch);
     if(!fits()){
       batch.forEach(r=>r.remove());
       if(body.children.length||main.children.length>1)next(batch[0]===row?row.dataset.context:'');
       body.append(...batch);
       if(!fits()){
         for(let scale=.95;scale>=.65&&!fits();scale-=.05)batch.forEach(r=>r.style.fontSize=scale+'em');
         if(!fits())throw Error('A certificate row exceeds the printable area. Increase the paper size or reduce margins.');
       }
     }
     if(kind==='detail')detail.add(main);
   }
 }
 pages.forEach((page,i)=>{
   const el=page.querySelector('.pages');if(el)el.textContent=(i+1)+' / '+pages.length;
   shrinkNumbers(page);
 });
 return {pageCount:pages.length,detailPages:detail.size,hasCover:!!root.querySelector('[data-id=cover]')};
}
module.exports={html,paginate};
