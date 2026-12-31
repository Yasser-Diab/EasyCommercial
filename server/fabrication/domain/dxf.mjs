const unitFactors={1:25.4,2:304.8,4:1,5:10,6:1000,9:.0254,10:914.4,13:.001,14:100};
const scaleUnits={mm:1,cm:10,m:1000,in:25.4,ft:304.8};
const trim=(n)=>Number(n.toFixed(5));

export function importSectionDxf(raw, meta) {
  if (typeof raw!=='string'||raw.length>3e6||raw.includes('\0'))throw new Error('Upload a text DXF under 3 MB');
  const flat=raw.trim().split(/\r?\n/);
  if(flat.length%2)throw new Error('Invalid DXF group pairs');
  const pairs=[];
  for(let i=0;i<flat.length;i+=2)pairs.push([Number(flat[i].trim()),flat[i+1].trim()]);
  const sectionIndex=pairs.findIndex((p,i)=>p[0]===0&&p[1]==='SECTION'&&pairs[i+1]?.[1]==='ENTITIES');
  const end=pairs.findIndex((p,i)=>i>sectionIndex&&p[0]===0&&p[1]==='ENDSEC');
  if(sectionIndex<0||end<0)throw new Error('DXF has no model-space ENTITIES section');
  const unitIndex=pairs.findIndex(p=>p[0]===9&&p[1]==='$INSUNITS');
  const factor=meta.units?scaleUnits[meta.units]:(unitIndex<0?null:unitFactors[Number(pairs[unitIndex+1]?.[1])]);
  if(!factor)throw new Error('Choose the DXF drawing units');
  const shapes=[]; let current;
  for(const p of pairs.slice(sectionIndex+2,end)) {
    if(p[0]===0){current={type:p[1],pairs:[]};shapes.push(current);}else if(current)current.pairs.push(p);
  }
  const selected=shapes.filter(s=>!meta.layer||s.pairs.some(p=>p[0]===8&&p[1]===meta.layer));
  if(!selected.length||selected.length>5000)throw new Error('Choose a nonempty section layer with at most 5,000 curves');
  const num=(p,key,def=0)=>Number(p.find(t=>t[0]===key)?.[1]??def);
  const vertices=[];
  const items=[];
  const record=(x,y)=>{if(!Number.isFinite(x)||!Number.isFinite(y))throw new Error('Non-numeric DXF coordinate');const q=[x*factor,y*factor];vertices.push(q);return q;};
  const fromAngle=(x,y,r,a)=>record(x+r*Math.cos(a),y+r*Math.sin(a));
  const radians=deg=>deg*Math.PI/180;
  const turn=(a,b)=>((b-a)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
  const arcBounds=(x,y,r,a,b)=>{
    for(const q of [0,Math.PI*.5,Math.PI,Math.PI*1.5])if(turn(a,q)<=turn(a,b))fromAngle(x,y,r,q);
  };
  for(const {type,pairs:p} of selected) {
    if(num(p,67)===1)throw new Error('Choose model-space geometry');
    if(num(p,210)!==0||num(p,220)!==0||num(p,230,1)!==1)throw new Error('Flatten the DXF to the XY plane');
    if(type==='LINE'){
      items.push([['M',record(num(p,10),num(p,20))],['L',record(num(p,11),num(p,21))]]);
    }else if(type==='CIRCLE'||type==='ARC'){
      const x=num(p,10),y=num(p,20),r=num(p,40);
      if(!(r>0))throw new Error('Invalid radius');
      const a=type==='CIRCLE'?0:radians(num(p,50)), b=type==='CIRCLE'?Math.PI:radians(num(p,51));
      arcBounds(x,y,r,a,b);
      const first=fromAngle(x,y,r,a), last=fromAngle(x,y,r,b);
      const ar=[['M',first],['A',last,r*factor,turn(a,b)>Math.PI?1:0,0]];
      if(type==='CIRCLE'){arcBounds(x,y,r,b,0);ar.push(['A',first,r*factor,0,0],['Z']);}
      items.push(ar);
    }else if(type==='LWPOLYLINE'){
      const ps=[];
      for(const [k,v] of p){
        if(k===10)ps.push({x:Number(v),y:0,bulge:0});
        else if(k===20&&ps.length)ps.at(-1).y=Number(v);
        else if(k===42&&ps.length)ps.at(-1).bulge=Number(v);
      }
      if(ps.length<2)throw new Error('DXF polyline has fewer than 2 vertices');
      const closed=(num(p,70)&1)!==0;
      const entries=[['M',record(ps[0].x,ps[0].y)]];
      for(let i=1;i<ps.length+(closed?1:0);i++){
        const a=ps[i-1],b=ps[i%ps.length],target=record(b.x,b.y);
        if(!a.bulge){entries.push(['L',target]);continue;}
        const d=Math.hypot(b.x-a.x,b.y-a.y),r=d*(1+a.bulge*a.bulge)/(4*Math.abs(a.bulge));
        if(!(r>0))throw new Error('Invalid bulge arc');
        const offset=(1-a.bulge*a.bulge)/(4*a.bulge);
        const cx=(a.x+b.x)/2-(b.y-a.y)*offset,cy=(a.y+b.y)/2+(b.x-a.x)*offset;
        const angles=[Math.atan2(a.y-cy,a.x-cx),Math.atan2(b.y-cy,b.x-cx)];
        arcBounds(cx,cy,r,...(a.bulge<0?angles.reverse():angles));
        entries.push(['A',target,r*factor,Math.abs(a.bulge)>1?1:0,a.bulge>0?0:1]);
      }
      if(closed)entries.push(['Z']);
      items.push(entries);
    }else throw new Error('Unsupported entity '+type+' · export a clean layer with LINE, ARC, CIRCLE and LWPOLYLINE');
  }
  const x0=Math.min(...vertices.map(p=>p[0])),x1=Math.max(...vertices.map(p=>p[0]));
  const y0=Math.min(...vertices.map(p=>p[1])),y1=Math.max(...vertices.map(p=>p[1]));
  const width=x1-x0,height=y1-y0;
  if(!(width>0&&height>0&&width<1500&&height<1500))throw new Error('Section size is outside the supported range');
  const code=String(meta.code||'').trim(),system=String(meta.system||'').trim(),source=String(meta.source||'').trim();
  const face=meta.face==null||meta.face===''?null:Number(meta.face);
  if(!code||!system||!source||face!==null&&(!(face>0)||face>Math.max(width,height)))throw new Error('Enter the exact code, system, source and valid exposed face');
  const paths=items.map(items=>({fill:'none',d:items.map(([op,p,r,big,sweep])=>{
    if(op==='Z')return 'Z';
    const pos=trim(p[0]-x0)+' '+trim(y1-p[1]);
    return op==='A'?`A ${trim(r)} ${trim(r)} 0 ${big} ${sweep} ${pos}`:op+' '+pos;
  }).join(' ')}));
  return {code,system,source,width:trim(width),height:trim(height),face,paths,status:'imported',locator:meta.layer||'DXF model space'};
}
