const rounded = x => Number(x.toFixed(5));
const point=(x,y)=>[rounded(x),rounded(y)];
const arSides={left:'يسار',right:'يمين'};
const words = {
  en:{inside:'Viewed from inside',outside:'Viewed from outside',exterior:'Exterior',interior:'Interior',fixed:'Fixed',leaf:'Leaf',window:'Elevation',plan:'Operation plan',scale:'Print at actual size / 100%',show:'Drawing review required'},
  ar:{inside:'منظر من الداخل',outside:'منظر من الخارج',exterior:'خارج',interior:'داخل',fixed:'ثابت',leaf:'ضلفة',window:'الواجهة',plan:'مسقط الفتح',scale:'الطباعة بالحجم الفعلي 100٪',show:'الرسم يتطلب مراجعة'},
};
export const escape = input => String(input??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n.toFixed(2)).toString();

export function archGeometry(chord,rise,offset=0) {
  if (!(chord>0 && rise>0 && rise<=chord/2)) throw new Error('A circular head requires a rise up to half the chord');
  const radius=chord**2/(8*rise)+rise/2;
  const theta=2*Math.asin(Math.min(1,chord/(2*radius)));
  if (!(radius+offset>0)) throw new Error('Arch face crosses the centre');
  const span=Math.sqrt(Math.max(0,(radius+offset)**2-(radius-rise)**2))*2;
  return {radius:radius+offset,center:radius,radians:theta,length:(radius+offset)*theta,span,endAngle:90-theta*90/Math.PI,legacySawAngle:45-theta*45/Math.PI};
}

export const nonFrameBasis=recipe=>Boolean(recipe?.configuration?.requiresActualFrame || /rough|inside frame|inside.*driver|inside.to.inside|clear opening/i.test(recipe?.basis||''));

export function buildDrawing(opening, sections={}, options={}) {
  const outside=options.view==='outside';
  const lang=options.lang==='ar'?'ar':'en', w=words[lang];
  const c=opening.composition||{};
  const W=opening.frame?.width||opening.width, H=opening.frame?.height||opening.height;
  const warnings=[];
  if (!(W>0&&H>0)||!c.mechanism) return {warnings:['Enter opening dimensions and composition'],elements:[],leaves:[],details:[]};
  if (options.requireFrame&&(!opening.frame?.width||!opening.frame?.height)) warnings.push('Recipe uses a non-frame datum. Enter the measured overall frame width and height.');
  if (!opening.verifiedBasis) warnings.push('Confirm that displayed width and height are frame dimensions');
  if (opening.frame && (!opening.frame.width||!opening.frame.height)) warnings.push('Enter both actual frame dimensions');
  const names=opening.memberProfiles||{}, faces=opening.memberFaces||{};
  const details=[];
  const needRole = ['head','sill','jamb'];
  if(c.mechanism!=='fixed')needRole.push('sash');
  if(Object.keys(c.fixed||{}).length)needRole.push('mullion');
  const declared=(role,fallback)=>{
    const code=names[role], spec=sections[code];
    const face=Number(faces[role]||spec?.face);
    if(code&&spec) details.push({role,code,spec,mount:opening.sectionMounts?.[role]});
    if (!code||!spec||!(face>0)) warnings.push('Register the cross-section and projected face for '+role);
    else if (face>Math.max(spec.width,spec.height)+.01) warnings.push('Projected face exceeds the registered cross-section for '+role);
    if (spec?.status==='check-nominal') warnings.push('Catalogue outline and labelled dimensions need confirmation for '+code);

    return face>0?face:fallback;
  };
  const lengths=Object.fromEntries(needRole.map(role=>[role,declared(role,role==='sash'?34:role==='mullion'?46:38)]));
  const joints=[];
  for(const role of ['head','sill','jamb','mullion']){
    const join=opening.joints?.[role];
    if(!join?.enabled)continue;
    const components=[role,join.second||'sash'].map((key,i)=>{
      const part=details.find(item=>item.role===key);
      const u=i===0?join.base:join.insert;
      const x=Number(u?.x||0),y=Number(u?.y||0),turn=Number(u?.turn||0);
      if(!part||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1000||Math.abs(y)>1000||![0,90,180,270].includes(turn))return null;
      return {...part,x,y,turn,mirror:u?.mirror===true};
    });
    if(components.some(item=>!item)){
      warnings.push('Verify both 1:1 members and their anchors for the '+role+' section');
      continue;
    }
    if(components.some(item=>item.spec.status==='catalogue-scan')){
      warnings.push('Register DXF sections for the joint at '+role);
      continue;
    }
    const mark=String.fromCharCode(65+joints.length);
    joints.push({label:mark+'–'+mark,role,components});
  }
  const members=[],elems=[],leaves=[];
  const R=c.arch||0;
  const margin=Math.max(60,Math.min(225,W*.11));
  const marker=Math.min(Math.max(Math.max(W,H)*.026,28),100);
  const F=c.fixed||{};
  const frameX=lengths.jamb, head=lengths.head, sill=lengths.sill, mull=lengths.mullion||0, sash=lengths.sash||0;
  const center=R?archGeometry(W,R):null;
  const projectX=(x)=>outside?W-x:x;
  const position=(x,y)=>point(projectX(x),y);
  const rect=(x,y,width,height,kind='metal',role='')=>{
    if (width<=0||height<=0) return;
    const element={type:'rect', x:rounded(outside?W-x-width:x),y:rounded(y),width:rounded(width),height:rounded(height),kind,role};
    elems.push(element);
    if(role)members.push(element);
  };
  const line=(x,y,xx,yy,kind='stroke')=>elems.push({type:'line',from:position(x,y),to:position(xx,yy),kind});
  const text=(x,y,value,kind='caption',rotation=0)=>elems.push({type:'text',at:position(x,y),text:value,kind,size:marker,rotation});
  const path=(d,kind='stroke')=>elems.push({type:'path',d,kind,mirror:outside});
  const inner=(panel)=>{
    if(panel.w <= sash*2||panel.h <= sash*2) throw new Error('The selected section faces exceed the leaf area');
    rect(panel.x,panel.y,panel.w,panel.h,'metal','sash');
    rect(panel.x+sash,panel.y+sash,panel.w-2*sash,panel.h-2*sash,'glass');
  };
  if(W<frameX*2 || H<R+head+sill) throw new Error('Frame or arch is too small for the section faces');
  if (center) {
    if (head>=center.radius) throw new Error('Head face exceeds the bend radius');
    const inset=archGeometry(W,R,-head);
    const a=(W-inset.span)/2,b=W-a;
    if(b<=a) throw new Error('Head face exceeds the arch opening');
    path(`M 0 ${R} A ${center.radius} ${center.radius} 0 0 1 ${W} ${R} L ${b} ${R} A ${inset.radius} ${inset.radius} 0 0 0 ${a} ${R} Z`,'metal');
    path(`M ${a} ${R} A ${inset.radius} ${inset.radius} 0 0 1 ${b} ${R} Z`,'glass');
    text(W/2,R*.64,w.fixed);
  } else rect(0,0,W,head,'metal','head');
  const y0=center?R:head;
  rect(0,y0,frameX,H-y0-sill,'metal','jamb');
  rect(W-frameX,y0,frameX,H-y0-sill,'metal','jamb');
  rect(0,H-sill,W,sill,'metal','sill');
  let current={x:frameX,y:y0,w:W-2*frameX,h:H-y0-sill};
  const fixedPanel=(x,y,width,height) => {
    if (width<=0||height<=0) throw new Error('Fixed panel dimensions exceed the opening');
    rect(x,y,width,height,'glass');
    text(x+width/2,y+height/2,w.fixed);
  };
  // Top and bottom panels run the available width. Side panels occupy the intervening band.
  for (const side of ['top','bottom','left','right']) {
    const size=F[side]; if(!size)continue;
    const {x,y,w:width,h:height}=current;
    if(side==='top'||side==='bottom'){
      if(size+mull>=height)throw new Error('Fixed transom heights exceed frame height');
      fixedPanel(x,side==='top'?y:y+height-size,width,size);
      rect(x,side==='top'?y+size:y+height-size-mull,width,mull,'metal','mullion');
      current={x,y:side==='top'?y+size+mull:y,w:width,h:height-size-mull};
    } else {
      if(size+mull>=width)throw new Error('Fixed sidelight widths exceed frame width');
      fixedPanel(side==='left'?x:x+width-size,y,size,height);
      rect(side==='left'?x+size:x+width-size-mull,y,mull,height,'metal','mullion');
      current={x:side==='left'?x+size+mull:x,y,w:width-size-mull,h:height};
    }
  }
  if(c.mechanism==='fixed') fixedPanel(current.x,current.y,current.w,current.h);
  else {
    const count=c.leaves||1;
    const splits=c.splits?.length ? [...c.splits,current.w-c.splits.reduce((a,b)=>a+b,0)] : Array(count).fill(current.w/count);
    if(splits.length!==count||splits.some(n=>n<=0))throw new Error('Leaf splits exceed the available width');
    let x=current.x;
    for (const [i,width] of splits.entries()) {
      const {y,h}=current;
      inner({x,y,w:width,h});
      const custom=c.handing?.[i];
      const side=custom?.side||(count===1?c.hinge:i%2===0?'left':'right');
      const hingeX=c.mechanism==='pivot'?x+width*.5:side==='left'?x:x+width;
      const latchX=side==='left'?x+width:x;
      const viewedSide=outside?(side==='left'?'right':'left'):side;
      const moving=c.mechanism==='hinged'||c.mechanism==='pivot';
      if(moving) {
        if(c.mechanism==='pivot') line(hingeX,y+sash,hingeX,y+h-sash,'hand');
        else {
          line(hingeX+(side==='left'?sash:-sash),y+sash,latchX+(side==='left'?-sash:sash),y+h/2,'hand');
          line(hingeX+(side==='left'?sash:-sash),y+h-sash,latchX+(side==='left'?-sash:sash),y+h/2,'hand');
        }
      }
      if(c.mechanism==='sliding'||c.mechanism==='folding'){
        const a=x+width*.36,b=x+width*.64,k=y+h*.49,delta=Math.min(width*.09,38);
        const both=c.mechanism==='sliding';
        const left=both||(c.slide==='split'?i<count/2:c.slide==='left');
        const right=both||!left;
        line(a,k,b,k,'hand');
        if(left){line(a,k,a+delta,k-delta*.8,'hand');line(a,k,a+delta,k+delta*.8,'hand');}
        if(right){line(b,k,b-delta,k-delta*.8,'hand');line(b,k,b-delta,k+delta*.8,'hand');}
      }
      if(c.mechanism==='shutter')for(let dy=140;dy<h-sash;dy+=140)line(x+sash,y+dy,x+width-sash,y+dy,'light');
      const active=custom?custom.active:count===1||(i===0?c.active==='left':i===count-1&&c.active==='right');
      const label=w.leaf+' '+(i+1)+(moving&&count===2&&active?(lang==='ar'?' · فعالة':' · active'):'');
      text(x+width/2,y+h*.65,label);
      leaves.push({index:i+1, width, x:Math.min(projectX(x),projectX(x+width)), hingeX:projectX(hingeX),
        latchX:projectX(latchX), hinge:viewedSide, direction:custom?.direction||c.swing, active});
      x+=width;
    }
  }
  for(const join of joints){
    const anchors={head:[W*.5,center?R*.24:head*.45],sill:[W*.5,H-sill*.45],jamb:[frameX*.5,H*.52],mullion:[W*.3,H*.37]};
    const [x,y]=anchors[join.role];
    text(x,y,join.label,'dimension');
  }
  line(0,H+margin*.48,W,H+margin*.48,'dimension');
  line(0,H+margin*.32,0,H+margin*.62,'dimension');line(W,H+margin*.32,W,H+margin*.62,'dimension');
  text(W/2,H+margin*.81,fmt(W)+(lang==='ar'?' مم':' mm'),'dimension');
  line(-margin*.5,0,-margin*.5,H,'dimension');
  line(-margin*.65,0,-margin*.35,0,'dimension');line(-margin*.65,H,-margin*.35,H,'dimension');
  text(-margin*.64,H*.5,fmt(H)+(lang==='ar'?' مم':' mm'),'dimension',-90);
  const planStart=H+margin*1.85+marker*.8;
  let planHeight=0;
  if(c.mechanism==='hinged'||c.mechanism==='pivot'){
    const lengthScale=c.mechanism==='pivot'?.5:1;
    const outward=Math.max(0,...leaves.filter(x=>x.direction==='outward').map(x=>x.width*lengthScale));
    const inward=Math.max(0,...leaves.filter(x=>x.direction==='inward').map(x=>x.width*lengthScale));
    const pivotDepth=c.mechanism==='pivot'?Math.max(outward,inward):0;
    const planBase=planStart+Math.max(outward,pivotDepth)+marker*.65;
    planHeight=Math.max(outward,pivotDepth)+Math.max(inward,pivotDepth)+marker*2.45;
    text(W*.5,planStart-marker,w.plan);
    elems.push({type:'line',from:[0,planBase],to:[W,planBase],kind:'dimension'});
    for(const leaf of leaves){
      const dx=leaf.latchX>leaf.hingeX?1:-1;
      const dy=leaf.direction==='outward'?-1:1;
      const rr=c.mechanism==='pivot'?leaf.width*.5:leaf.width;
      const sweep=dx*dy>0?1:0;
      elems.push({type:'path',kind:'hand',d:`M ${leaf.hingeX+dx*rr} ${planBase} A ${rr} ${rr} 0 0 ${sweep} ${leaf.hingeX} ${planBase+dy*rr}`});
      elems.push({type:'line',kind:'accent',from:[leaf.hingeX,planBase],to:[leaf.hingeX,planBase+dy*rr]});
      if(c.mechanism==='pivot')elems.push({type:'line',kind:'accent',from:[leaf.hingeX,planBase],to:[leaf.hingeX,planBase-dy*rr]});
      text(outside?W-leaf.hingeX:leaf.hingeX,planBase+(dy<0?marker*1.35:-marker*.7),lang==='ar'?arSides[leaf.hinge]:leaf.hinge.toUpperCase());
    }
    text(W*.5,planBase-marker*.32,w.exterior,'caption');
    text(W*.5,planBase+marker*1.7,w.interior,'caption');
  }
  return {width:W,height:H,elements:elems,leaves,members,details,warnings,view:outside?'outside':'inside',handing:c.swing,
    title:w[outside?'outside':'inside'],joints,arch:center, bounds:[-margin*1.85,-margin*.85,W+margin*3.7,(planHeight?planStart+planHeight:H+margin*1.08)+margin*.85]};
}

const palette={
  metal:['#234a53','#294e58'],glass:['#dceeed','#57918c'],stroke:['none','#3d626a'],
  dimension:['none','#6d8185'],hand:['none','#0e8073'],caption:['none','#294e58'],
  accent:['none','#0a8070'],light:['none','#a7bdbc'],
};
export function drawSvg(model, options={}) {
  if (!model.bounds) return '';
  const [x,y,width,height]=model.bounds;
  const stroke=Math.max(1,options.scale?options.scale*.14:0,Math.min(5,model.width*.0018));
  const units=options.scale ? `width="${width/options.scale}mm" height="${height/options.scale}mm"` : 'width="100%" height="100%"';
  const body=model.elements.map(el=>{
    const [fill,color]=palette[el.kind]||palette.stroke;
    const style=`fill="${fill}" stroke="${color}" stroke-width="${stroke}" ${el.kind==='hand'?`stroke-dasharray="${stroke*4},${stroke*3}"`:''}`;
    if(el.type==='rect')return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" ${style}/>`;
    if(el.type==='line')return `<line x1="${el.from[0]}" y1="${el.from[1]}" x2="${el.to[0]}" y2="${el.to[1]}" ${style}/>`;
    if(el.type==='path')return `<path d="${el.d}" ${style} ${el.mirror?`transform="translate(${model.width} 0) scale(-1 1)"`:''}/>`;
    return `<text x="${el.at[0]}" y="${el.at[1]}" transform="rotate(${el.rotation||0} ${el.at[0]} ${el.at[1]})" direction="${/[\u0600-\u06ff]/.test(el.text)?'rtl':'ltr'}" unicode-bidi="plaintext" text-anchor="middle" paint-order="stroke" stroke="#fff" stroke-width="${stroke*.9}" fill="#26464e" font-family="Arial,sans-serif" font-size="${el.size}">${escape(el.text)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" preserveAspectRatio="xMidYMid meet" ${units} role="img" aria-label="${escape(model.title)}">${body}</svg>`;
}

export function sectionSvg(spec, options={}) {
  const pad=3, width=spec.width+2*pad,height=spec.height+2*pad, scale=options.scale||1;
  const transform=options.flip?`translate(${spec.width} 0) scale(-1 1)`:'';
  const art=spec.status==='catalogue-scan'&&/^[a-zA-Z\d+/]+=*$/.test(spec.scan||'')?
    `<image width="${spec.width}" height="${spec.height}" preserveAspectRatio="none" href="data:image/png;base64,${spec.scan}"/>`:
    spec.paths.map(p=>`<path d="${escape(p.d)}" fill="${escape(p.fill||'none')}" fill-rule="${p.fillRule==='evenodd'?'evenodd':'nonzero'}" stroke="${p.fill==='none'?'#27454e':'none'}" stroke-width=".22"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${width} ${height}" width="${width/scale}mm" height="${height/scale}mm" aria-label="${escape(spec.code)}"><g transform="${transform}">${art}</g></svg>`;
}
export function jointSvg(joint, scale=1) {
  const placed=joint.components.map(component=>{
    const {spec,x,y,turn,mirror}=component;
    const a=turn*Math.PI/180, f=mirror?-1:1;
    const matrix=[f*Math.cos(a), f*Math.sin(a), -Math.sin(a), Math.cos(a), x,y];
    const vertices=[[0,0],[spec.width,0],[0,spec.height],[spec.width,spec.height]]
      .map(([u,v])=>[matrix[0]*u+matrix[2]*v+x,matrix[1]*u+matrix[3]*v+y]);
    return {...component,matrix,vertices};
  });
  const pts=placed.flatMap(p=>p.vertices);
  const x=Math.min(...pts.map(p=>p[0]))-4, y=Math.min(...pts.map(p=>p[1]))-4;
  const width=Math.max(...pts.map(p=>p[0]))+4-x, height=Math.max(...pts.map(p=>p[1]))+4-y;
  const art=placed.map(({spec,matrix})=>'<g transform="matrix('+matrix.map(rounded).join(' ')+')">'+
    spec.paths.map(p=>'<path d="'+escape(p.d)+'" fill="'+escape(p.fill||'none')+'" fill-rule="'+(p.fillRule==='evenodd'?'evenodd':'nonzero')+
      '" stroke="'+(p.fill==='none'?'#27454e':'none')+'" stroke-width=".22"/>').join('')+'</g>').join('');
  return {width,height,svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x,y,width,height].join(' ')+'" width="'+width/scale+
    'mm" height="'+height/scale+'mm" aria-label="'+escape(joint.label)+'">'+art+'</svg>'};
}
export const paperSizes={A4:[297,210],A3:[420,297]};
export function chooseScale(model,paper='A4',requested) {
  const [w,h]=paperSizes[paper]||paperSizes.A4;
  const need=Math.max(model.bounds[2]/(w-24),model.bounds[3]/(h-62));
  if(requested) {
    if(!Number.isFinite(requested)||requested<need)throw new Error(`A 1:${requested} drawing does not fit ${paper}. Select a smaller scale or larger paper.`);
    return requested;
  }
  return [1,2,5,10,15,20,25,30,40,50,75,100,150,200,250,500,1000].find(v=>v>=need)||Math.ceil(need);
}
