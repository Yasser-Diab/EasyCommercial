import {cleanLeafOperation,leafOperation,leafOperationDescription} from './leaf-operation.mjs';
import {systemName, familyName} from './locale.mjs';
export const units = {mm:1, cm:10, m:1000};
export const mechanisms = ['hinged','sliding','folding','fixed','pivot','shutter'];
export const foldDirections = ['left','right','split'];
export const makeId = () => globalThis.crypto.randomUUID();

export function measurement(value, unit = 'mm') {
  if (value == null || String(value).trim() === '') return null;
  const normalized = String(value).trim().replace(/[٠-٩۰-۹]/g, digit=>String(digit.charCodeAt(0)%16)).replace('٫','.').replace(',','.');
  const number = Number(normalized);
  if (!Number.isFinite(number) || !units[unit] || number <= 0 || number * units[unit] > 100000) throw new Error('Enter a positive measurement in mm, cm or m');
  return Number((number*units[unit]).toFixed(6));
}

export function blankOpening(sequence = 1) {
  return {
    id:makeId(), tag:'OP-'+String(sequence).padStart(3,'0'), location:'', width:null, height:null, quantity:1,
    color:'', glass:'', legacyDescription:'', quotedProfile:'', source:null, recipeId:'', recipeVersion:null,
    composition:{mechanism:'', leaves:1, hinge:'left', swing:'inward', active:'left', slide:'left', fixed:{}, arch:null},
    inputs:{}, codeOverrides:{}, memberProfiles:{}, frame:null, verifiedBasis:false,
  };
}

export function normalizeOpening(input) {
  const o = {...blankOpening(), ...input};
  o.id = String(o.id);
  for (const field of ['tag','location','color','glass','legacyDescription','quotedProfile','recipeId']) o[field] = String(o[field] ?? '').trim().slice(0,2000);
  for(const field of ['width','height']){
    try{o[field]=measurement(o[field]);}
    catch(error){throw Object.assign(error,{field});}
  }
  o.quantity = o.quantity == null || o.quantity === '' ? null : Number(o.quantity);
  if (o.quantity !== null && (!Number.isInteger(o.quantity) || o.quantity < 1 || o.quantity > 100000)) throw Object.assign(new Error('Opening quantity must be a positive whole number'),{field:'quantity'});
  const c = {...blankOpening().composition, ...o.composition};
  if (c.mechanism && !mechanisms.includes(c.mechanism)) throw new Error('Choose a supported opening mechanism');
  c.leaves = c.mechanism === 'fixed' ? 0 : Number(c.leaves);
  if (!Number.isInteger(c.leaves) || c.leaves < (c.mechanism === 'fixed' ? 0 : 1) || c.leaves > 20) throw new Error('Enter a valid leaf count between 1 and 20');
  if (!['left','right'].includes(c.hinge) || !['left','right'].includes(c.active) ||
      !['inward','outward'].includes(c.swing) || !foldDirections.includes(c.slide)) throw new Error('Invalid handing option');
  c.fixed = Object.fromEntries(['left','right','top','bottom'].map(side=>[side,measurement(c.fixed?.[side])]).filter(([,v])=>v!==null));
  c.arch = measurement(c.arch);
  if (c.splits != null) {
    if (!Array.isArray(c.splits) || c.splits.length !== c.leaves-1) throw new Error('Enter a width for each leaf except the remainder leaf');
    c.splits = c.splits.map(v=>{const width=measurement(v);if(width===null)throw new Error('Enter all leaf widths');return width;});
  }
  if(c.handing!=null){
    if(!Array.isArray(c.handing)||c.handing.length!==c.leaves)throw new Error('Set the handing for each hinged leaf');
    c.handing=c.handing.map(item=>{
      if(!['left','right'].includes(item?.side)||!['inward','outward'].includes(item?.direction))throw new Error('Invalid leaf hinge or swing');
      return {side:item.side,direction:item.direction,active:item.active===true};
    });
    if(c.handing.filter(item=>item.active).length>1)throw new Error('Select at most one active leaf');
  }
  o.composition = cleanLeafOperation(c);
  if(o.selection){
    const {system,frame,leaf,bar,blade,subframe,sides,details,confirmedPair,barLengths,subframeLengths,bladeCount,bladeLength,archType,fixedPanels,
      barRise,barAllowance,barSideAdjustments,subframeAllowance,subframeSides,middle,roller,screen,screenCount,screenProfile,glazingThickness}=o.selection;
    const screenQty=screenCount==null||screenCount===''?null:Number(screenCount);
    if(screenQty!=null&&(!Number.isInteger(screenQty)||screenQty<0||screenQty>20))throw Object.assign(new Error('Enter a screen sash quantity between 0 and 20'),{field:'screenCount'});
    const allowance=value=>{
      if(value==null||String(value).trim()==='')return null;
      if(Number(value)===0)return 0;
      return String(value).trim().startsWith('-')?-measurement(String(value).trim().slice(1)):measurement(value);
    };
    o.selection={system:familyName(String(system||'')).slice(0,200),frame:String(frame||'').slice(0,100),leaf:String(leaf||'').slice(0,100),
      bar:String(bar||'').slice(0,100),blade:String(blade||'').slice(0,100),subframe:String(subframe||'').slice(0,100),details:String(details||'').slice(0,100),
      sides:['top','bottom','left','right'].filter(side=>Array.isArray(sides)&&sides.includes(side)),confirmedPair:confirmedPair===true,
      barLengths,subframeLengths,bladeCount,bladeLength,archType,fixedPanels,
      middle:String(middle||'').slice(0,100),roller:String(roller||'').slice(0,100),screenProfile:String(screenProfile||'').trim().slice(0,100),screenCount:screenQty,
      screen:screenQty==null?screen===true:screenQty>0,glazingThickness:measurement(glazingThickness),
      ...(Array.isArray(subframeSides)?{subframeSides:['top','bottom','left','right'].filter(side=>subframeSides.includes(side))}:{}),
      barRise:measurement(barRise),barAllowance:allowance(barAllowance),subframeAllowance:allowance(subframeAllowance),
      barSideAdjustments:Object.fromEntries(['top','bottom','left','right'].map(side=>[side,allowance(barSideAdjustments?.[side])]).filter(([,v])=>v!=null))};
  }
  o.inputs = Object.fromEntries(Object.entries(o.inputs || {}).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,measurement(v)]));
  o.frame = o.frame?.width || o.frame?.height ? {width:measurement(o.frame.width), height:measurement(o.frame.height)} : null;
  o.verifiedBasis = o.verifiedBasis === true;
  o.codeOverrides = Object.fromEntries(Object.entries(o.codeOverrides || {}).map(([k,v])=>[k,String(v).trim().slice(0,100)]).filter(([,v])=>v));
  o.memberProfiles = Object.fromEntries(Object.entries(o.memberProfiles || {}).map(([k,v])=>[k,String(v).trim().slice(0,100)]).filter(([,v])=>v));
  return o;
}

const arMechanism={hinged:'مفصلي',sliding:'جرار',folding:'طي',fixed:'ثابت',pivot:'محوري',shutter:'شيش حصيرة'};
const arSide={left:'يسار',right:'يمين',top:'علوي',bottom:'سفلي'};
export function describe(opening, recipe, lang='en') {
  const c = opening.composition;
  if (!c.mechanism) return lang==='ar' ? 'تكوين غير محدد' : 'Composition pending';
  const fields = [];
  const kind = opening.selection?.archType;
  const openingType = lang==='ar' ? {window:'شباك',balcony:'بلكونة',door:'باب'} : {window:'Window',balcony:'Balcony door',door:'Door'};
  const mechanism = lang==='ar' ? arMechanism[c.mechanism] : c.mechanism[0].toUpperCase()+c.mechanism.slice(1);
  const count = c.leaves ? (lang==='ar' ? c.leaves+' ضلفة' : c.leaves+' '+(c.leaves===1?'leaf':'leaves')) : '';
  fields.push([openingType[kind],mechanism,count].filter(Boolean).join(' '));
  if (recipe?.system) fields.push(systemName(recipe.system,lang));
  if (leafOperation(c).tilt) fields.push(leafOperationDescription(c,lang));
  if (!leafOperation(c).tilt && (c.mechanism === 'hinged' || c.mechanism === 'pivot')) {
    if(c.handing?.some(x=>x.direction!==c.swing)){
      fields.push(lang==='ar'?'اتجاهات مختلفة':'individual swings');
    }else fields.push(lang==='ar'?(c.swing==='outward'?'فتح للخارج':'فتح للداخل'):c.swing);
    const side=c.leaves===1?c.hinge:c.active;
    fields.push(lang==='ar'?(c.leaves===1?'مفصلة ':'ضلفة فعالة ')+arSide[side]:(c.leaves===1?'hinge ':'active ')+side);
  }
  if (c.mechanism==='folding') fields.push(lang==='ar'?(c.slide==='split'?'اتجاهان':arSide[c.slide]):c.slide);
  for (const [side,value] of Object.entries(c.fixed || {})) if(value) fields.push(lang==='ar'?'ثابت '+arSide[side]+' '+value:'fixed '+side+' '+value+' mm');
  if(opening.selection?.system){
    const list=opening.selection.sides||[];
    if(list.length===4)fields.push(lang==='ar'?'بار كامل':'full perimeter bar');
    else if(list.length===3&&!list.includes('bottom'))fields.push(lang==='ar'?'بدون بار سفلي':'without bottom bar');
    else if(list.length)fields.push((lang==='ar'?'بار ':'bar ')+list.map(side=>lang==='ar'?arSide[side]:side).join(lang==='ar'?'، ':', '));
    else if(['P.S. Mini / 6600','P.S. Big / 9600','JUMBO'].includes(opening.selection.system))fields.push(lang==='ar'?'بدون بار':'without bar');
    if(opening.selection.subframe)fields.push(lang==='ar'?'بعلبة':'with subframe');
    const screens=opening.selection.screenCount??(opening.selection.screen?1:0);
    if(screens>0)fields.push(lang==='ar'?screens+' ضلفة سلك':screens+(screens===1?' screen sash':' screen sashes'));
  }
  if (c.arch) fields.push(lang==='ar'?'ارتفاع القوس '+c.arch:'arch rise '+c.arch+' mm');
  return fields.join(' · ');
}

export function configurationFor(recipe) {
  const title = recipe.desc.toLowerCase();
  let mechanism = {'Hinged':'hinged','Sliding':'sliding','Folding':'folding','Fixed':'fixed','Pivot & Entry':'hinged','Shutters & Screens':'shutter'}[recipe.cat] || '';
  if (/pivot/.test(title)) mechanism = 'pivot';
  const words = {single:1,one:1,two:2,double:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9};
  const match = title.match(/\b(\d+|single|one|two|double|three|four|five|six|seven|eight|nine)(?:[ -]+)(?:moving[ -]+|sliding[ -]+|hinged[ -]+)?(?:leaf|leaves|sash(?:es)?|panels?)\b/);
  const folded = mechanism==='folding'&&title.match(/\b(\d+)\s*\+\s*(\d+)\b/);
  const leaves = mechanism==='fixed'?0:folded?Number(folded[1])+Number(folded[2]):match?(words[match[1]]||Number(match[1])):null;
  const swing = /outward/.test(title)?'outward':/inward/.test(title)?'inward':null;
  return {mechanism, leaves, swing, hasFixed:/\bfixed\b/.test(title)&&mechanism!=='fixed', arch:recipe.cat==='Arched'||/\barch(?:ed)?\b/.test(title)};
}
