const Excel=require('exceljs');
const color=s=>({argb:'FF'+s.slice(1)});
const fill=s=>({type:'pattern',pattern:'solid',fgColor:color(s)});
async function write(model){
 const r=model.paymentReport,c=r.options.studio,flags=c.flags;
 const book=new Excel.Workbook(),setup=r.pageSetup;
 const pages={A4:9,A3:8,Letter:1,A5:11,Legal:5};
 const font={name:c.font,size:c.size,color:color(c.text)};
 const border=c.border?Object.fromEntries(['top','bottom','left','right'].map(k=>[k,{style:'thin',color:color(c.line)}])):{};
 book.creator=r.company;
 // Prepare images once across sheets. Preserve aspect ratios, including non-square company marks.
 const images=[];
 for(const data of [...r.logos,...(flags.qr&&model.qr?[model.qr]:[])]){
   const buffer=/^data:image\/png;/i.test(data)?Buffer.from(data.split(',')[1],'base64'):await require('../iso-ipc-xlsx.cjs').excelPng(data);
   if(buffer.length<24||buffer.toString('ascii',1,4)!=='PNG')continue;
   const w=buffer.readUInt32BE(16),h=buffer.readUInt32BE(20);
   if(w&&h)images.push({id:book.addImage({buffer,extension:'png'}),w,h,qr:data===model.qr});
 }
 const info=[flags.website&&model.issuer.website,flags.software&&model.appVersion,flags.prepared&&model.preparedBy&&'By '+model.preparedBy,flags.prepared&&model.preparedAt];
 for(const [i,section] of r.sections.entries()){
   const letter=section.kind==='letter'&&section.blocks.some(b=>b.correspondence);
   const rtl=letter?section.blocks[0].dir==='rtl':model.direction==='rtl';
   const name=section.title.replace(/[\\/:?*\[\]']/g,' ').trim();
   const sheet=book.addWorksheet((i+1)+' '+name.slice(0,27),{views:[{rightToLeft:rtl,showGridLines:false}],
    pageSetup:{orientation:setup.orientation,paperSize:pages[setup.paper]||9,fitToPage:true,fitToWidth:1,fitToHeight:0,
      margins:{...Object.fromEntries(Object.entries(setup.margins).map(([k,v])=>[k,v/25.4])),header:0,footer:0}},
    headerFooter:{oddFooter:'&L'+info.filter(Boolean).join(' · ').replaceAll('&','&&').slice(0,105)+
      '&C'+r.reference.replaceAll('&','&&').slice(0,115)+(flags.pages?'&R&P / &N':'')}});
   const first=section.blocks.find(b=>b.cols);
   const n=Math.max(2,...section.blocks.map(b=>b.cols?.length||0));
   const widths=letter?[82,33]:Array.from({length:n},(_,j)=>Math.max(13,(first?.cols[j]?.width||0)*1.55||first?.cols[j]?.weight||18,105/n));
   sheet.columns=widths.map(width=>({width}));
   const start=rtl?'right':'left';
   const cell=(row,j,value,kind,style='',align=start,end=j)=>{
     if(end>j)sheet.mergeCells(row.number,j,row.number,end);
     const target=row.getCell(j);
     target.value=value??null;
     if(typeof value==='number'){
       if(kind==='percent'){target.value=value/100;target.numFmt='0'+(model.percentagePrecision?'.'+'0'.repeat(model.percentagePrecision):'')+'%';}
       else if(kind==='money')target.numFmt='#,##0.00;[Red](#,##0.00);0.00';
       else if(kind==='area')target.numFmt='0.00##" m²"';
       else target.numFmt='#,##0.######';
     }
     target.font={...font,bold:!!style&&c.weight>=500,...(style==='major'?{color:color(c.accent),size:c.size+2}:{})};
     target.alignment={horizontal:align,vertical:'middle',wrapText:true};
     target.fill=fill(style==='head'?c.head:style&&style!=='major'?c.total:c.row);
     target.border=border;
     const chars=Math.max(6,widths.slice(j-1,end).reduce((s,x)=>s+x,0)*.85);
     const lines=String(value??'').split('\n').reduce((s,t)=>s+Math.max(1,Math.ceil(t.length/chars)),0);
     row.height=Math.max(row.height||0,lines*c.size*1.6+c.padding*5);
   };
   const band=(value,style='')=>{const row=sheet.addRow([]);cell(row,1,value,null,style,start,n);return row;};
   const cover=section.kind==='cover';
   if(images.length){
     const px=widths.map(v=>v*7),room=px.reduce((a,b)=>a+b,0);
     const mm=Math.max(96/25.4,room/(setup.width-setup.margins.left-setup.margins.right));
     const large=(cover||letter)&&images.some(img=>!img.qr);
     // QR stays small. Allocate the remaining width by logo aspect so a
     // wide wordmark and a square emblem can share a common visual height.
     const available=room-(large&&images.some(img=>img.qr)?18*mm:0);
     const ratios=images.reduce((s,img)=>s+(img.qr?0:img.w/img.h),0);
     const row=sheet.addRow([]);
     let left=0;
     const sizes=images.map(img=>{
       const slot=large?(img.qr?18*mm:available*(img.w/img.h)/ratios):room/images.length;
       const scale=Math.min(Math.max(1,slot-8)/img.w,
         (img.qr?16*mm:large?setup.height*.16*mm:c.logoHeight*3.78)/img.h,
         large?Infinity:c.logoWidth*3.78/img.w);
       const pos={id:img.id,width:img.w*scale,height:img.h*scale,x:left+(slot-img.w*scale)/2};
       left+=slot;
       return pos;
     });
     const bandHeight=Math.max(large?setup.height*.16*mm:0,...sizes.map(s=>s.height))+6;
     row.height=Math.min(409,bandHeight*.75);
     for(const {id,x,width,height} of sizes){
       const ratio=Math.min(1,(row.height/.75-4)/height);
       let offset=x+width*(1-ratio)/2,col=0;
       while(col+1<n&&offset>=px[col])offset-=px[col++];
       const tl={nativeCol:col,nativeColOff:Math.round(offset*9525),nativeRow:row.number-1,
         nativeRowOff:Math.round((row.height/.75-height*ratio)*9525/2)};
       sheet.addImage(id,{tl,ext:{width:width*ratio,height:height*ratio}});
     }
   }
   if(letter&&images.length)sheet.pageSetup.printTitlesRow='1:1';
   const centered=(value,style)=>{
     const row=band(value,style);
     row.getCell(1).alignment={horizontal:'center',vertical:'middle',shrinkToFit:true,wrapText:false};
     row.height=(c.size+(style==='major'?2:0))*1.8+c.padding*5;
   };
   if(!letter){
   if(r.company)centered(r.company,'major');
   if(r.subtitle)centered(r.subtitle,'');
   centered([r.heading,r.issueDate,model.currency,model.watermark].filter(Boolean).join(' · '),'major');
   const grid=require('./header-grid.cjs').headerGrid(r.meta,setup,c.size,Math.min(5,n));
   for(const fields of grid.rows){
     const row=sheet.addRow([]);
     for(const {field:m,start:at,span} of fields){
       const j=1+Math.floor(at*n/grid.columns),end=Math.floor((at+span)*n/grid.columns);
       cell(row,j,m.label+'\n'+m.value,null,'',m.align==='center'?'center':m.align==='end'?(rtl?'left':'right'):start,end);
       row.getCell(j).alignment={...row.getCell(j).alignment,vertical:'top'};
     }
   }
   band(section.title,'major');
   }else if(r.company&&!r.logos.length)centered(r.company,'major');
   for(const b of section.blocks){
     if(b.correspondence){
       if(b.newPage&&b!==section.blocks[0])sheet.lastRow.addPageBreak();
       if(b.subject)band(b.subject,'major');
       if(!b.note&&b.letterDate)band(b.letterDate);
     }
     if(b.previous){
       const row=sheet.addRow([]);
       cell(row,1,b.previous[0],null,'',start);
       cell(row,2,b.previous[1],null,'','center');
     }
     if(b.letterIdentity)continue;
     if(b.title)band(b.title,'major');
     if(b.cols){
       const add=(values,style,caption)=>{
         const index=caption?b.cols.findIndex(col=>values[col.key]==null):-1;
         if(caption&&index===-1)band(caption,style);
         const row=sheet.addRow([]);
         b.cols.forEach((col,j)=>{
           let val=style==='head'?col.label:j===index?caption:values[col.key];
           const metric=style!=='head'&&['quantity','rate'].includes(col.key)?values[col.key+'Value']:null;
           if(metric!=null)val=metric;
           cell(row,j+1,val,col.kind,style,col.align==='start'?start:col.align==='end'?(rtl?'left':'right'):'center',j===b.cols.length-1?n:j+1);
           if(col.inlineUnit&&values.stageUnit&&typeof val==='number'){
             const unit=String(values.stageUnit).replace(/["\r\n]/g,'').slice(0,80);
             row.getCell(j+1).numFmt='#,##0.00####" '+unit+'"';
             row.getCell(j+1).alignment={...row.getCell(j+1).alignment,wrapText:false,shrinkToFit:true};
           }
           const sub=style!=='head'&&col.subKey&&values[col.subKey];
           if(sub){
             const target=row.getCell(j+1);
             // Preserve numeric percentages for formulas and sorting.
             if(typeof val==='number'){
               const stage=String(sub).replace(/["\r\n]/g,' ').slice(0,160);
               target.numFmt+='"\n'+stage+'"';
               target.note=String(sub);
             }else target.value=[val,sub].filter(Boolean).join('\n');
             row.height=Math.max(row.height,(1+Math.ceil(String(sub).length/Math.max(6,widths[j]*.8)))*c.size*1.6+c.padding*5);
           }
           if(metric!=null){
             const unit=String(values.unit||'').replace(/["\r\n]/g,'');
             row.getCell(j+1).numFmt=col.key==='rate'?'#,##0.00" '+model.currency+'/'+unit+'"':'#,##0.00####" '+unit+'"';
           }
         });
         return row;
       };
       if(b.stagePeriod)band(b.stagePeriod);
       const top=sheet.rowCount+1;
       if(b.headerRows){
         const levels=b.headerRows.map(()=>sheet.addRow([]));
         for(const [i,fields] of b.headerRows.entries())for(const field of fields){
           const row=levels[i],j=field.start+1;
           const end=j+field.span-1===b.cols.length?n:j+field.span-1;
           const bottom=row.number+(field.depth||1)-1;
           if(j!==end||bottom!==row.number)sheet.mergeCells(row.number,j,bottom,end);
           const align=field.align==='start'?start:field.align==='end'?(rtl?'left':'right'):'center';
           const oldHeight=row.height||0;
           cell(row,j,field.percent??field.label,field.percent!=null?'percent':null,'head',align);
           const target=row.getCell(j);
           if(field.percent!=null)target.numFmt=Number.isInteger(field.percent)?'0%':'0.00##########%';
           const width=widths.slice(j-1,end).reduce((a,b)=>a+b,0);
           row.height=Math.max(c.size*1.65+c.padding*3,Math.ceil(String(field.label).length/(width*.85))*c.size*1.55/(field.depth||1),oldHeight);
           for(let k=row.number;k<=bottom;k++)for(let x=j;x<=end;x++)sheet.getCell(k,x).border=border;
         }
       }else add({},'head');
       if(b===first&&!letter)sheet.pageSetup.printTitlesRow=top+':'+sheet.rowCount;
       for(const item of b.rows){
         if(item.style==='group')band(item.caption,'group');
         else add(item.values,item.style,item.caption);
       }
     }
     if(b.note){
       const split=b.correspondence&&b.letterDate&&b.note.length<100;
       const row=split?sheet.addRow([]):band(b.note);
       if(split){
         cell(row,1,b.note,null,'',start);
         cell(row,2,b.letterDate,null,'',rtl?'left':'right');
       }else if(b.correspondence&&b.letterDate)row.getCell(1).value=b.letterDate+'\n'+b.note;
       if(b.letter){
         const target=row.getCell(1);
         target.font={...target.font,size:c.letter.size,bold:!!b.correspondence};
         row.eachCell(cell=>{cell.border={};});
         target.alignment={...target.alignment,readingOrder:b.dir,horizontal:c.letter.align==='start'?b.dir==='rtl'?'right':'left':c.letter.align};
         row.height=Math.min(409,(row.height+(b.correspondence&&!split?c.letter.size*2:0))*c.letter.size/c.size*1.25);
       }
     }
     for(const [label,v,kind,final] of b.metrics||[]){
       const row=sheet.addRow([]),cut=Math.max(1,Math.floor(n*.6));
       cell(row,1,label,null,final?'total':'',start,cut);
       cell(row,cut+1,v,kind,final?'total':'','center',n);
     }
     if(b.company){
       const row=band(b.company);
       row.getCell(1).alignment={horizontal:b.signature==='center'?'center':b.signature==='end'?(rtl?'left':'right'):start,vertical:'middle'};
       row.eachCell(cell=>{cell.border={};});
     }
     for(const p of b.people||[]){
       const row=band([p.name,p.title].filter(Boolean).join(' · ')+'\n______________________');
       if(b.letterSign)row.eachCell(cell=>{cell.border={};});
       if(b.signature)row.getCell(1).alignment={...row.getCell(1).alignment,horizontal:b.signature==='center'?'center':b.signature==='end'?(rtl?'left':'right'):start};
     }
     if(b.stamp){
       const row=band(b.stamp+'\n\n');
       if(b.letterSign){
         row.eachCell(cell=>{cell.border={};});
         row.getCell(1).alignment={...row.getCell(1).alignment,horizontal:b.signature==='center'?'center':b.signature==='end'?(rtl?'left':'right'):start};
       }
     }
   }
 }
 return Buffer.from(await book.xlsx.writeBuffer());
}
module.exports={write};
