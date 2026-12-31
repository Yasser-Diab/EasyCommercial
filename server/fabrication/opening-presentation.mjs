import {leafOperation,leafOperationDescription} from './domain/leaf-operation.mjs';
const text=value=>String(value??'').trim();

export function sourceItem(order,result,original={}){
 return (order?.items||[]).find(item=>String(item.id)===String(result.id)||original.item_id!=null&&String(item.item_id)===String(original.item_id));
}

export function openingLocation(original={},opening={},item){
 const technical=item?.specification?.technical||{};
 return text(original.location)||text(opening.location)||[technical.building,technical.floor,technical.room].map(text).filter(Boolean).join(' - ');
}

export function ticketHeading(tag,location){
 return [text(tag),text(location)].filter(Boolean).join(' • ');
}

export function compositionDescription(result,category,locale='en'){
 if(result.opening?.design_description)return result.opening.design_description[locale]||result.opening.design_description.en;
 const o=result.opening||{},c=o.composition||{},s=o.selection||{},t=(ar,en)=>locale==='ar'?ar:en;
 const title=result.recipe?.desc||'';
 const kind=category==='doors'||s.archType==='door'||/\b(?:door|balcony)\b/i.test(title)?'door':'window';
 const type=t(kind==='door'?'باب':'شباك',kind);
 const operation=leafOperation(c);
 const mechanism=operation.tilt?leafOperationDescription(c,locale):t(({sliding:'جرار',hinged:'مفصلي',folding:'طي',fixed:'ثابت',pivot:'محوري',shutter:'شيش حصيرة'})[c.mechanism]||'غير محدد',c.mechanism||'unconfigured');
 const leafCount=Number(c.leaves)||0;
 const fields=[t([type,mechanism,leafCount?leafCount+' ضلفة':''].filter(Boolean).join(' '),[leafCount?leafCount+'-leaf':'',mechanism,type].filter(Boolean).join(' '))];
 if(/\btilt\b/i.test(title))fields.push(t('قلاب','tilt opening'));
 const sides={top:['علوي','upper'],bottom:['سفلي','lower'],left:['أيسر','left'],right:['أيمن','right']};
 if(!operation.tilt&&['hinged','pivot'].includes(c.mechanism)){
  fields.push(t(c.swing==='outward'?'فتح للخارج':'فتح للداخل',c.swing==='outward'?'outward opening':'inward opening'));
  if(c.handing?.some(x=>x.direction!==c.swing))fields.push(t('اتجاهات ضلف مستقلة','individual leaf swings'));
  else if(leafCount===1)fields.push(t('مفصلة '+(sides[c.hinge]?.[0]||''),(c.hinge||'left')+' hinge'));
 }
 const fixed=Object.entries(c.fixed||{}).filter(([,value])=>Number(value)>0);
 for(const [side,value] of fixed)fields.push(t('ثابت '+sides[side]?.[0]+' '+value+' مم',sides[side]?.[1]+' fixed panel '+value+' mm'));
 if(!fixed.length&&c.mechanism!=='fixed'&&result.lines?.some(line=>!line.excluded&&line.type==='Glazing'&&/fixed/i.test(line.group||line.name))){
  const side=/FIX-TOP|fixed (?:top|head)|top fixed/i.test((result.recipe?.id||'')+' '+title)?'top':/FIX-BOTTOM|fixed bottom|bottom fixed/i.test((result.recipe?.id||'')+' '+title)?'bottom':null;
  fields.push(t('بثابت'+(side?' '+sides[side][0]:''),'with '+(side?sides[side][1]+' ':'')+'fixed panel'));
 }
 const trim=s.sides||[];
 if(trim.length===4)fields.push(t('ببرور محيطي كامل','full perimeter trim'));
 else if(trim.length===3){const missing=Object.keys(sides).find(side=>!trim.includes(side));fields.push(t('بدون برور '+sides[missing][0],'without '+sides[missing][1]+' trim'));}
 else if(trim.length)fields.push(t('برور '+trim.map(side=>sides[side]?.[0]).filter(Boolean).join('، '),'trim: '+trim.join(', ')));
 else if(s.system)fields.push(t('بدون برور','without perimeter trim'));
 if(s.subframe)fields.push(t('بعلبة','with subframe'));
 if(Number(s.screenCount)>0)fields.push(t(s.screenCount+' ضلفة سلك',s.screenCount+' flyscreen'+(Number(s.screenCount)===1?'':'s')));
 if(c.arch)fields.push(t('ارتفاع القوس '+c.arch+' مم','arch rise '+c.arch+' mm'));
 return fields.join(' · ');
}
