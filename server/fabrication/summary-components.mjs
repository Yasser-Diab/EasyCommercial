import {partGroup} from './domain/locale.mjs';

// Explicit dimensional words win over position: "Top fixed frame height" is vertical.
export function axis(part){
 const name=String(part.keyName||part.name||'').replace(/[_-]/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2');
 if(/ر[اأ]سي|ارتفاع|قائم|قوائم/.test(name))return 'height';
 if(/عرض|[أا]فقي|ر[أا]س|رؤوس/.test(name))return 'width';
 if(/\b(width|horizontal|rail)\b/i.test(name))return 'width';
 if(/\b(height|vertical|jamb|stile)\b/i.test(name))return 'height';
 if(/\b(top|bottom|head|sill)\b/i.test(name))return 'width';
 if(/\b(left|right)\b/i.test(name))return 'height';
 return null;
}
const codes=parts=>[...new Set(parts.map(p=>p.code).filter(Boolean))].join(' / ');
function buckets(parts,direction){
 const sizes=new Map();
 for(const part of parts.filter(p=>axis(p)===direction)){
  const entry=sizes.get(part.first)||{size:part.first,count:0,parts:[]};entry.count+=Number(part.quantity)||0;entry.parts.push(part);sizes.set(part.first,entry);
 }
 return [...sizes.values()];
}
function assemblies(parts,expected){
 const rectangular=parts.filter(p=>p.second>0).map(p=>({count:p.quantity,width:p.first,height:p.second,widthCode:p.code,heightCode:p.code}));
 const linear=parts.filter(p=>!p.second),h=buckets(linear,'width'),v=buckets(linear,'height');
 const entry=(width,height,count)=>({count,width:width?.size??null,height:height?.size??null,widthCode:codes(width?.parts||[]),heightCode:codes(height?.parts||[])});
 if(h.length<=1&&v.length<=1&&(h.length||v.length)){
  const counts=[h[0]?.count,v[0]?.count].filter(n=>n>0),paired=counts.every(n=>n%2===0)?Math.min(...counts)/2:null;
  const count=expected||paired||Math.max(...counts);
  rectangular.push(entry(h[0],v[0],count));
 }else if(h.length===1||v.length===1){
  const varied=h.length>1?h:v,common=h.length===1?h[0]:v[0],count=varied.reduce((n,b)=>n+b.count/2,0);
  // An unequal-leaf schedule can be paired only when the other dimension is shared.
  if(varied.every(b=>b.count%2===0)&&common.count===count*2&&(!expected||expected===count)){
   rectangular.push(...varied.map(b=>entry(h.length>1?b:common,h.length>1?common:b,b.count/2)));
  }else rectangular.push({count:expected||null,width:null,height:null,detail:true});
 }else if(h.length||v.length)rectangular.push({count:expected||null,width:null,height:null,detail:true});
 const unknown=linear.filter(p=>!axis(p));
 rectangular.push(...unknown.map(p=>({count:p.quantity,width:p.first,height:null,widthCode:p.code,heightCode:''})));
 return rectangular;
}

export function componentAssemblies(result,role){
 if(role==='fixed'&&result.layout?.parts){const sections=result.layout.parts.filter(p=>p.node.kind==='fixed');if(sections.length)return sections.map(p=>({count:1,width:p.box.width,height:p.box.height,section:p.node.label||p.node.id}));}
 const parts=result.lines.filter(p=>!p.excluded&&['Profile','Glazing'].includes(p.type)&&partGroup(p)===role).map(p=>p.assembly_first!=null?{...p,first:p.assembly_first}:p);
 if(parts[0]?.type==='Glazing')return parts.map(p=>({count:p.quantity,width:p.first,height:p.second}));
 const selection=result.opening?.selection||{};
 const expected=({frame:1,leaf:result.opening?.composition?.leaves,screen:selection.screenCount,subframe:1,trim:1})[role];
 const names=[...new Set(parts.map(p=>p.assembly).filter(Boolean))];
 // Separate explicitly named assemblies; never pair unrelated widths/heights.
 if(names.length>1&&parts.every(p=>p.assembly))return names.flatMap(name=>assemblies(parts.filter(p=>p.assembly===name),null));
 return assemblies(parts,expected);
}
