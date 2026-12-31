import {partGroup} from './locale.mjs';

const dim=(rows,pattern)=>[...new Set(rows.filter(p=>pattern.test(p.name)).map(p=>p.first))];

// Mitered sash rails/stiles are overall dimensions. Draw those measured
// assemblies and their track overlaps, rather than dividing the clear aperture
// into adjacent rectangles. Butt-jointed systems retain their own layout path.
export function manufacturingElevation(result,model,sections){
  const o=result.opening,c=o.composition,calc=result.calculated;
  if(!model.bounds||c.mechanism!=='sliding'||c.arch||!calc?.movingFrame)return model;
  const parts=result.lines.filter(p=>p.type==='Profile'&&!p.excluded&&partGroup(p)==='leaf');
  if(!parts.length||parts.some(p=>!/^\s*45°?\s*\/\s*45°?\s*$/.test(p.angle)))return model;
  const widths=dim(parts,/horizontal|width|\brail\b/i),heights=dim(parts,/vertical|height|\bstile\b/i);
  if(widths.length!==1||heights.length!==1||!widths[0]||!heights[0])return model;
  const W=model.width,H=model.height,mw=calc.movingFrame.width,mh=calc.movingFrame.height;
  const leafW=widths[0],leafH=heights[0],inset=(mh-leafH)/2,n=Number(c.leaves);
  if(!(mw>0&&mh>0&&leafW>0&&leafH>0&&inset>=0&&n>=2))return model;
  const fixed=calc.fixedPanels||{};
  const x0=fixed.left?.width||0,y0=fixed.top?.height||0;
  const outside=model.view==='outside',elems=[],members=[],leaves=[];
  const rect=(x,y,width,height,kind='metal',role='',assembly='')=>{
    if(!(width>0&&height>0))return;
    const element={type:'rect',x:outside?W-x-width:x,y,width,height,kind,role,assembly};
    elems.push(element);if(role)members.push(element);
  };
  const caption=(x,y,text)=>elems.push({type:'text',at:[outside?W-x:x,y],text,kind:'caption',size:Math.min(Math.max(Math.max(W,H)*.026,28),100)});
  const faces={head:Number(o.memberFaces.head||46),sill:Number(o.memberFaces.sill||46),jamb:Number(o.memberFaces.jamb||46),sash:Number(o.memberFaces.sash||67)};
  const barSides=o.selection?.sides||[],extension=Number(calc.barAllowance)/2;
  if(extension>0&&(o.selection?.bar||o.selection?.frame&&barSides.length)){
    for(const side of barSides){
      const left=barSides.includes('left')?extension:0,right=barSides.includes('right')?extension:0;
      const top=barSides.includes('top')?extension:0,bottom=barSides.includes('bottom')?extension:0;
      if(side==='top')rect(-left,-extension,W+left+right,extension,'metal','trim');
      if(side==='bottom')rect(-left,H,W+left+right,extension,'metal','trim');
      if(side==='left')rect(-extension,-top,extension,H+top+bottom,'metal','trim');
      if(side==='right')rect(W,-top,extension,H+top+bottom,'metal','trim');
    }
  }
  const frame=(x,y,w,h,f,assembly)=>{
    rect(x,y,w,f.head,'metal','head',assembly);rect(x,y+h-f.sill,w,f.sill,'metal','sill',assembly);
    rect(x,y+f.head,f.jamb,h-f.head-f.sill,'metal','jamb',assembly);
    rect(x+w-f.jamb,y+f.head,f.jamb,h-f.head-f.sill,'metal','jamb',assembly);
  };
  frame(x0,y0,mw,mh,faces,'moving');
  for(const [side,panel] of Object.entries(fixed)){
    const x=side==='right'?W-panel.width:side==='left'?0:0;
    const y=side==='bottom'?H-panel.height:side==='top'?0:y0;
    const spec=sections[panel.code],face=Number(spec?.height||o.memberFaces.mullion||39);
    frame(x,y,panel.width,panel.height,{head:face,sill:face,jamb:face},'fixed-'+side);
    rect(x+face,y+face,panel.width-2*face,panel.height-2*face,'glass');
    caption(x+panel.width/2,y+panel.height/2,model.title.includes('منظر')?'ثابت':'Fixed');
  }
  const meeting=result.lines.some(p=>p.type==='Profile'&&!p.excluded&&/meeting profile|center meeting|meeting stile/i.test(p.name));
  // Four/six-leaf centre-closing layouts are two banks even where the archive
  // did not list a separate meeting extrusion. A meeting member is optional
  // only for the catalogue's three-leaf variants.
  const groups=(n===4||n===6||meeting&&n===3)?[Math.floor(n/2),n-Math.floor(n/2)]:[n];
  const clear=mw-2*inset;
  let overlap;
  if(groups.length===1)overlap=(n*leafW-clear)/(n-1);
  else{
    const system=o.selection?.system;
    overlap=system==='TANGO'?64:system==='JUMBO'?76:system==='P.S. Big / 9600'?70:
      system==='P.S. Mini / 6600'?(o.selection.leaf==='PS6607'?64.8:65):null;
    if(overlap==null)return model;
  }
  if(!(overlap>=0&&overlap<faces.sash*2&&overlap<leafW))return model;
  const span=count=>count*leafW-(count-1)*overlap;
  const groupGap=groups.length>1?clear-groups.reduce((sum,count)=>sum+span(count),0):0;
  if(Math.abs(groupGap)>Math.min(40,faces.sash))return {...model,warnings:[...model.warnings,
    'The catalogue cut lengths do not close the leaf assembly; confirm the meeting detail']};
  let x=x0+inset,index=0;
  for(const count of groups){
    for(let j=0;j<count;j++){
      index++;
      const lx=x+j*(leafW-overlap),ly=y0+inset;
      rect(lx,ly,leafW,leafH,'metal','sash','leaf-'+index);
      rect(lx+faces.sash,ly+faces.sash,leafW-2*faces.sash,leafH-2*faces.sash,'glass');
      if(o.selection?.system==='TANGO'&&n===3&&o.selection.frame==='TG 6038'&&Number(o.inputs.H1)>0){
        const transom=y0+Number(o.inputs.H1);
        rect(lx,transom-33.5,leafW,67,'metal','middle','leaf-'+index);
      }
      const cy=ly+leafH*.49,a=lx+leafW*.36,b=lx+leafW*.64,d=Math.min(leafW*.09,38);
      const line=(u,v,uu,vv)=>elems.push({type:'line',from:[outside?W-u:u,v],to:[outside?W-uu:uu,vv],kind:'hand'});
      line(a,cy,b,cy);line(a,cy,a+d,cy-d*.8);line(a,cy,a+d,cy+d*.8);
      line(b,cy,b-d,cy-d*.8);line(b,cy,b-d,cy+d*.8);
      caption(lx+leafW/2,ly+leafH*.65,(model.title.includes('منظر')?'ضلفة ':'Leaf ')+index);
      leaves.push({index,width:leafW,height:leafH,x:outside?W-lx-leafW:lx,y:ly,overlap,active:false});
    }
    x+=span(count)+groupGap;
  }
  // Preserve dimension lines and section callouts in their original units.
  elems.push(...model.elements.filter(el=>el.kind==='dimension'));
  return {...model,elements:elems,members,leaves,assemblyBasis:'calculated-mitered-assemblies'};
}
