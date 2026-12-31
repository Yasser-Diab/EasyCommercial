import {familyName,partGroup} from './locale.mjs';
import {configurationFor} from './openings.mjs';
import {tangoGuidedParts} from './tango-profiles.mjs';
import {resolveTangoSelection} from './tango-config.mjs';
export {availableBars,availableScreens} from './profile-options.mjs';
import {psGuidedParts,psFixedSource} from './ps-profiles.mjs';
import {volcanoGuidedParts,resolveVolcanoSelection} from './volcano-config.mjs';
import {jumboAccessoryLines} from './jumbo-accessories.mjs';
import {screenSelection} from './profile-options.mjs';

export const sides=['top','bottom','left','right'];
const sideNames={top:'Top',bottom:'Bottom',left:'Left',right:'Right'};
const adjacent={top:['left','right'],bottom:['left','right'],left:['top','bottom'],right:['top','bottom']};
const horizontal=side=>side==='top'||side==='bottom';
const axisFor=side=>horizontal(side)?'W':'H';
const addLength=(formula,offset)=>offset?(offset>0?`${formula}+${offset}`:`${formula}${offset}`):formula;
const optionalNumber=value=>value==null||String(value).trim()===''||!Number.isFinite(Number(value))?null:Number(value);
const positive=value=>optionalNumber(value)>0?Number(value):null;
const validCode=/^[A-Z\d][-A-Z\d. /]*$/i;
export const guidedParts={...psGuidedParts,...volcanoGuidedParts,TANGO:tangoGuidedParts};
const fullFixed=(o)=>Boolean(Object.values(o.composition?.fixed||{}).some(x=>Number(x)>0));

export function setupFor(o,recipe) {
  return o.selection || {system:familyName(recipe?.system||''),frame:'',leaf:'',bar:'',sides:[],details:''};
}
export function selectFamilies(entries) {
  const found=new Map();
  for(const r of entries){
    const name=familyName(r.system||r.name);
    const cat=r.cat||r.category;
    if(!found.has(name))found.set(name,{name,categories:new Set()});
    found.get(name).categories.add(cat);
  }
  return [...found.values()].map(({name,categories})=>({name,categories:[...categories]})).sort((x,y)=>x.name.localeCompare(y.name));
}
export function candidateRecipes(recipes,o){
  const selected=o.selection?.system;
  if(!selected)return [];
  const c=o.composition||{};
  const frame=o.selection?.frame,leaf=o.selection?.leaf;
  return recipes.filter(r=>{
    if(familyName(r.system)!==selected)return false;
    const cfg=r.configuration||configurationFor(r);
    if(c.mechanism&&cfg.mechanism&&cfg.mechanism!==c.mechanism)return false;
    if(typeof cfg.leaves==='number'&&Number(c.leaves)!==cfg.leaves)return false;
    if(cfg.swing&&c.swing&&cfg.swing!==c.swing)return false;
    if(Boolean(c.arch)!==Boolean(cfg.arch))return false;
    if(Boolean(cfg.hasFixed)!==fullFixed(o))return false;
    const choices=r.parts||[];
    return !choices.length||((!frame||choices.some(x=>x.role==='frame'&&x.code===frame))&&(!leaf||choices.some(x=>x.role==='leaf'&&x.code===leaf)));
  });
}
export function resolveSelection(o, recipes, lookup, families=guidedParts) {
  const selected=o.selection, parts=psGuidedParts[selected?.system]?families[selected?.system]||psGuidedParts[selected?.system]:null;
  if(!selected?.system)return {recipe:null,issues:[]};
  if(guidedParts[selected.system]&&selected.details){
    const rule=recipes.find(r=>r.id===selected.details&&r.st==='Custom rule');
    if(rule&&candidateRecipes([rule],o).length){
      const recipe=lookup(rule.id,o.recipeId===rule.id?o.recipeVersion:rule.version);
      if(recipe)return {recipe,issues:[]};
    }
  }
  if(volcanoGuidedParts[selected.system])return resolveVolcanoSelection(o);
  if(selected.system==='TANGO')return resolveTangoSelection(o,lookup,families.TANGO);
  const codeMatch=(x,code)=>x.find(r=>r.code===code);
  if(!parts){
    const candidates=candidateRecipes(recipes,o);
    if(selected.details&&o.recipeId===selected.details){
      const old=lookup(selected.details,o.recipeVersion);
      if(old&&candidateRecipes([old],o).length)return {recipe:old,issues:[]};
    }
    const match=selected.details?candidates.find(r=>r.id===selected.details):candidates.length===1?candidates[0]:null;
    if(!match)return {recipe:null,issues:[candidates.length?'Several fits remain; choose the matching assembly detail':'No verified calculation for this combination']};
    const recipe=lookup(match.id,match.version);
    if(!recipe)return {recipe:null,issues:['No verified calculation for this combination']};
    if(!selected.frame&&!selected.leaf)return {recipe,issues:[]};
    const items=recipe.items.map(x=>x[0]!=='Profile'||x[2]?x:
      partGroup({type:x[0],name:x[1]})==='frame'&&selected.frame?replace(x,2,selected.frame):
      partGroup({type:x[0],name:x[1]})==='leaf'&&selected.leaf?replace(x,2,selected.leaf):x);
    return {recipe:{...recipe,items},issues:[]};
  }
  const issues=[],issueIds=[];
  const issue=(id,message)=>{issueIds.push(id);issues.push(message);};
  const resolution=(recipe=null,calculated)=>({recipe,issues,issueCodes:issueIds,...(calculated?{calculated}:{})});
  const n=Number(o.composition.leaves),frame=codeMatch(parts.frames,selected.frame),leaf=codeMatch(parts.leaves,selected.leaf);
  if(!frame||!leaf){issue('profileSelection','Select a compatible frame and leaf profile');return resolution();}
  const selectedSides=sides.filter(side=>selected.sides?.includes(side));
  const isArch=Number(o.composition.arch)>0;
  if(o.composition.mechanism!=='sliding'){issue('unsupportedCombination','No verified calculation for this combination');return resolution();}
  const isJumbo=parts.pack==='JUM';
  const fixed=o.composition.fixed||{};
  const fixedPositions=sides.filter(side=>fixed[side]);
  const jumboLower=isJumbo&&frame.code==='J 1028'&&leaf.code==='J 1040'&&n===2&&fixedPositions.length===1&&fixed.bottom;
  const jumboCatalogue=isJumbo&&({3:'MAC-J100-P13-EQ',6:'MAC-J100-P16-3TRACK'}[n]||(jumboLower?'MAC-J100-P12-FIX':''));
  const track=parts.pack==='PSM'&&n===3&&frame.tracks===2?'Legacy':frame.tracks;
  const id=isArch?`ARC-${parts.pack}-${n}-${selected.archType==='balcony'?'B':'W'}`
    : jumboCatalogue || `LH-${parts.pack}-${n}-${track}-${frame.integrated?'I':'S'}`;
  if(frame.leaves&&!frame.leaves.includes(n)){issue('unsupportedCombination','No verified calculation for this combination');return resolution();}
  const oldRule=lookup(id,1);
  if(!oldRule){issue('unsupportedCombination','No verified calculation for this combination');return resolution();}
  const bar=parts.bars.find(x=>x.code===selected.bar&&x.frames.includes(frame.code));
  const barProfile=frame.integrated?frame:bar;
  const barRise=optionalNumber(selected.barRise)??barProfile?.rise??null;
  const storedAllowance=optionalNumber(selected.barAllowance)??(frame.integrated?positive(o.inputs?.A):null);
  const barAllowance=storedAllowance??(selected.barRise!=null&&barProfile?.allowance!=null
    ? barProfile.allowance+2*(barRise-barProfile.rise):barProfile?.allowance??null);
  const subframe=codeMatch(parts.subframes,selected.subframe);
  const calculated={barRise,barAllowance,subframeAllowance:optionalNumber(selected.subframeAllowance)??subframe?.allowance??0,
    frameLengths:{},barLengths:{},subframeLengths:{},fixedPanels:{},memberProfiles:{},memberFaces:{}};
  if(!frame.integrated&&selectedSides.length&&!bar)issue('barSelection','Choose a separate perimeter bar to match the selected sides');
  if(bar&&selectedSides.length&&barAllowance==null&&selectedSides.some(side=>!positive(selected.barLengths?.[side])))
    issue('barAllowance','Approve the cut allowance for the selected perimeter bar');
  const knownPairs=[
    ...(parts.pack==='PSM'?['PS6600|PS6602','PS6600|PS6607','PS6601|PS6602','PS6621|PS6602']
      :isJumbo?['J 1028|J 1040','J 1026|J 1040','J 1026.2|J 1040','J 1039|J 1040']:['PS9601|PS9602','PS9632|PS9602','PS9020|PS9602']),
  ];
  const frameLeafBasis=knownPairs.includes(frame.code+'|'+leaf.code)&&
    !(leaf.code==='PS6607'&&![2,4].includes(n));
  if(!frameLeafBasis){
    issue('frameLeafBasis','No verified cutting deductions for the selected frame and leaf profiles');
    return resolution(null,calculated);
  }
  if((parts.pack==='PSM'&&n===3&&frame.tracks===2)||(frame.integrated&&selectedSides.length>0&&selectedSides.length<3))
    issue('frameLeafFit','This track or bar arrangement needs a verified cutting rule');
  if(frame.rail)issue('separateTrackCuts','The separate running rail needs its own verified cut schedule');
  if(o.composition.splits?.length)issue('unequalSashes','The verified sliding calculation requires equal leaf widths');
  if(isJumbo&&fixedPositions.length&&!jumboLower)issue('fixedLayoutNotVerified','The catalogue verifies the Jumbo fixed panel below two sliding leaves');
  const profileRow=(name,code,formula,qty,angle,datum,group,{source=parts.source,locator='',assembly='',nameAr=''}={})=>
    ['Profile',name,code,String(formula??''),'',qty,angle,source,locator,'','Workshop formula','mm',datum,assembly,'',group,nameAr,'',group+'|'+name+'|'+code];
  const baseFrame=oldRule.items.filter(x=>x[0]==='Profile'&&partGroup({type:x[0],name:x[1]})==='frame');
  const separateOpening=!isArch&&fullFixed(o);
  const fixedW=Number(fixed.left||0)+Number(fixed.right||0);
  const fixedH=Number(fixed.top||0)+Number(fixed.bottom||0);
  const naturalMoving={W:o.width-fixedW,H:o.height-fixedH};
  const movingSize={W:positive(o.inputs?.W4)??naturalMoving.W,H:positive(o.inputs?.H4)??naturalMoving.H};
  calculated.movingFrame={width:isArch?o.width:movingSize.W,height:isArch?(positive(o.inputs?.J)??(o.height-o.composition.arch))-95:movingSize.H};
  if(separateOpening&&(movingSize.W<=0||movingSize.H<=0||movingSize.W>o.width||movingSize.H>o.height))
    issue('fixedLayout','Fixed panels exceed the available opening width or height');
  const movingRule=formula=>separateOpening?formula?.replace(/\b([WH])\b/g,(_,axis)=>`(${movingSize[axis]})`):formula;
  const withLowerHeights=formula=>formula?.replace(/\bH1\b/g,`(${movingSize.H})`).replace(/\bH2\b/g,`(${fixed.bottom})`);
  const moving=row=>separateOpening?replace(replace(row,3,jumboLower?withLowerHeights(row[3]):movingRule(row[3])),
    4,jumboLower?withLowerHeights(row[4]):movingRule(row[4])):row;
  const rows=[];
  for(const side of sides){
    const axis=axisFor(side);
    const useBuilt=frame.integrated&&selectedSides.includes(side);
    const code=frame.integrated&&!useBuilt?frame.plain:frame.code;
    const original=baseFrame.find(x=>x[3]?.startsWith(axis)||(axis==='H'&&x[1].toLowerCase().includes('vertical')));
    const offset=useBuilt?(barAllowance??0)+(optionalNumber(selected.barSideAdjustments?.[side])??0):0;
    const expression=isArch&&original?original[3]:addLength(axis,offset);
    rows.push(profileRow(sideNames[side]+' frame',code,movingRule(expression),1,'45 / 45','Long point','frame',{locator:frame.locator,assembly:side}));
    calculated.frameLengths[side]=isArch?null:(separateOpening?movingSize[axis]:axis==='W'?o.width:o.height)+offset;
  }
  const plainFrame=codeMatch(parts.frames,frame.plain)||frame;
  calculated.memberProfiles={head:frame.integrated&&selectedSides.includes('top')?frame.code:plainFrame.code,
    sill:frame.integrated&&selectedSides.includes('bottom')?frame.code:plainFrame.code,
    jamb:frame.integrated&&selectedSides.includes('left')&&selectedSides.includes('right')?frame.code:plainFrame.code,sash:leaf.code};
  if(frame.face)calculated.memberFaces={head:frame.face,sill:frame.face,jamb:frame.face,sash:parts.sashFace??(parts.pack==='PSM'?66:78.5)};
  const blade=codeMatch(parts.blades,selected.blade||parts.blades[0]?.code);
  const sashVertical=oldRule.items.find(x=>x[0]==='Profile'&&partGroup({type:x[0],name:x[1]})==='leaf'&&/vertical/i.test(x[1]));
  const archiveBlade=oldRule.items.find(x=>x[0]==='Profile'&&partGroup({type:x[0],name:x[1]})==='blade');
  const jumboHardware=isJumbo&&leaf.code==='J 1040'&&knownPairs.includes(frame.code+'|'+leaf.code);
  const catalogueMini=!isArch&&plainFrame.code==='PS6600'&&leaf.code==='PS6607'&&(n===2||n===4);
  const catalogueBig=!isArch&&['PS9601','PS9632'].includes(plainFrame.code)&&leaf.code==='PS9602'&&[2,4].includes(n);
  const catalogueBigThree=!isArch&&plainFrame.code==='PS9020'&&leaf.code==='PS9602'&&n===3;
  const bigSashW=catalogueBigThree?'W/3+18':n===4?'(W+34)/4':'W/2-12';
  const bigSashH=catalogueBigThree?'H-68':'H-94';
  const catalogueMiniLocator=`Catalogue p. ${n===2?12:13}`;
  const miniSashW=n===2?'(W-1.2)/2':'(W-63)/4';
  const miniSashH='H-66';
  // The full-resolution manufacturer PDF p.13 explicitly prints (L-6.3)/4
  // cm for PS6607. Do not silently replace its minus sign with the plus sign
  // from the PS6602 workshop rule: they are different profile schedules. Its
  // resulting centre gap cannot be reconciled with the section assembly.
  if(catalogueMini&&n===4)issue('frameLeafBasis',
    'The PS6607 four-leaf catalogue schedule needs confirmation: the printed width does not close the assembly');
  const screen=screenSelection(parts,o,issue);
  for(const [index,part] of oldRule.items.entries()){
    if(jumboHardware&&part[0]==='Accessory')continue;
    let x=replace(part,18,oldRule.id+'|'+index+(part[0]==='Profile'?'|'+leaf.code:''));
    if(catalogueMini){
      if(x[1]==='Sash horizontal')x=replace(x,3,miniSashW);
      if(x[1]==='Sash vertical')x=replace(x,3,miniSashH);
      if(x[1]==='Sash glass')x=replace(replace(x,3,`(${miniSashW})-110`),4,`${miniSashH}-110`);
      if(x[1]==='Glazing gasket total')x=replace(x,3,`2*((${miniSashW})-110+${miniSashH}-110)*N`);
      if(x[1]==='Horizontal pile total')x=replace(x,3,`(${miniSashW})*N`);
      if(x[1]==='Vertical pile source tally')x=replace(x,3,`(${miniSashH})*${n===2?4:6}`);
      if(x[0]==='Profile')x=replace(replace(x,7,parts.source),8,catalogueMiniLocator);
    }
    const group=partGroup({type:x[0],name:x[1]});
    if(jumboCatalogue&&/^Frame clip|^Shared connector/.test(x[1])){
      rows.push(moving(replace(x,15,'other')));continue;
    }
    if(jumboLower&&(/^(Fixed frame|Fixed glass)/.test(x[1])||(/^Flyscreen/.test(x[1])&&!screen)))continue;
    if(jumboLower&&/^Flyscreen/.test(x[1])){
      x=replace(x,3,String(x[3]).replace(/\bH\b/g,'H1'));
      x=replace(replace(replace(x,12,'Long point'),15,'screen'),6,'45 / 45');
    }
    if(catalogueBig||catalogueBigThree){
      if(x[1]==='Sash horizontal')x=replace(x,3,bigSashW);
      if(x[1]==='Sash vertical')x=replace(x,3,bigSashH);
      if(x[1]==='Sash glass')x=replace(replace(x,3,`(${bigSashW})-125`),4,`(${bigSashH})-125`);
      if(x[1]==='Glazing gasket total')x=replace(x,3,`2*((${bigSashW})-125+(${bigSashH})-125)*N`);
      if(x[1]==='Horizontal pile total')x=replace(x,3,`(${bigSashW})*N`);
      if(x[1]==='Vertical pile source tally')x=replace(x,3,`(${bigSashH})*${n===2?4:6}`);
      if(x[0]==='Profile')x=replace(replace(x,7,parts.source),8,'Catalogue pp. 2, 12–13');
    }
    if(x[0]==='Profile'&&['frame','blade'].includes(group))continue;
    if(x[0]==='Profile'&&partGroup({type:x[0],name:x[1]})==='leaf'){
      let result=replace(x,2,leaf.code);result=replace(result,6,'45 / 45');result=replace(result,12,'Long point');
      rows.push(moving(result));continue;
    }
    rows.push(moving(x));
  }
  if(!frame.integrated&&bar){
    for(const side of selectedSides){
      const axis=axisFor(side);
      const joins=adjacent[side].map(corner=>selectedSides.includes(corner));
      const manual=positive(selected.barLengths?.[side]);
      const offset=(barAllowance??0)*joins.filter(Boolean).length/2+(optionalNumber(selected.barSideAdjustments?.[side])??0);
      calculated.barLengths[side]=manual??((axis==='W'?o.width:o.height)+offset);
      rows.push(profileRow(sideNames[side]+' perimeter bar',bar.code,manual??addLength(axis,offset),1,
        joins.map(miter=>miter?45:90).join(' / '),joins.some(Boolean)?'Long point':'Square','trim',{locator:bar.locator,assembly:side}));
    }
  }
  if(separateOpening)for(const side of sides.filter(s=>fixed[s])){
    const overrides=selected.fixedPanels?.[side]||{};
    const fixedProfile=codeMatch(parts.fixed,overrides.code||parts.fixed[0]?.code);
    const code=fixedProfile?.code||overrides.code;
    if(!code||!validCode.test(code)){issue('fixedProfile','Select the fixed panel frame profile');continue;}
    const width=positive(overrides.width)??(horizontal(side)?o.width:fixed[side]);
    const height=positive(overrides.height)??(horizontal(side)?fixed[side]:naturalMoving.H);
    const deduction=fixedProfile?.glassDeduction;
    const glassWidth=positive(overrides.glassWidth)??(deduction==null?null:width-deduction);
    const glassHeight=positive(overrides.glassHeight)??(deduction==null?null:height-deduction);
    const locator=isJumbo?'PDF p. 12':'Order!AD7:AH7 • deduction settings Z6, AD6';
    calculated.fixedPanels[side]={code,width,height,glassWidth,glassHeight};
    if(width<=0||height<=0||!(glassWidth>0&&glassWidth<width&&glassHeight>0&&glassHeight<height))
      issue('fixedDeduction',deduction==null?'The selected fixed frame needs a verified glazing deduction':'Fixed panel dimensions are too small for its glass');
    const fOptions={source:fixedProfile?.source||parts.source,locator:fixedProfile?.locator||locator,assembly:side};
    rows.push(profileRow(sideNames[side]+' fixed frame width',code,width,2,'45 / 45','Long point','fixed',fOptions));
    rows.push(profileRow(sideNames[side]+' fixed frame height',code,height,2,'45 / 45','Long point','fixed',fOptions));
    rows.push(['Glazing',sideNames[side]+' fixed glass','',String(glassWidth??''),String(glassHeight??''),1,'',isJumbo?parts.source:psFixedSource,locator,'','Workshop formula','mm × mm','',side,'','fixedGlass','','','fixedGlass|'+side]);
    calculated.memberProfiles.mullion ||= code;
    if(fixedProfile?.face)calculated.memberFaces.mullion ||= fixedProfile.face;
  }
  if(blade&&sashVertical){
    const bladeRule=catalogueMini?miniSashH:catalogueBig||catalogueBigThree?bigSashH:archiveBlade?.[3]||sashVertical[3];
    const length=positive(selected.bladeLength)??(jumboLower?withLowerHeights(bladeRule):movingRule(bladeRule));
    rows.push(profileRow('Leaf interlock blade',blade.code,length,n,'90 / 90','Square','blade',{
      source:isArch?oldRule.src:parts.pack==='PSM'?psFixedSource:parts.source,
      locator:isArch?oldRule.loc:parts.pack==='PSM'?'Order!AA7; deduction setting V6':blade.locator}));
  }else if(selected.blade)issue('bladeSelection','Select a compatible leaf blade profile');
  if(n===4&&(catalogueMini||(!isArch&&plainFrame.code==='PS9601'&&leaf.code==='PS9602'))){
    const options={locator:'Catalogue p. 13'};
    const length=catalogueMini?miniSashH:'H-94';
    rows.push(profileRow('Center meeting profile',catalogueMini?'PS6605':'PS9605',movingRule(length),1,'90 / 90','Square','other',options));
  }
  if(jumboHardware&&sashVertical){
    const sashHeight=jumboLower?withLowerHeights(sashVertical[3]):movingRule(sashVertical[3]);
    rows.push(...jumboAccessoryLines(o,{barEdges:frame.integrated||bar?selectedSides:[],barLengths:calculated.barLengths,
      sashHeight,movingHeight:calculated.movingFrame.height,fixedBelow:Boolean(jumboLower)}));
  }
  if(isArch)issue('archedHead','The curved head needs a verified bend and glazing detail');
  if(selected.subframe){
    const measures=selected.subframeLengths||{};
    if(!subframe&&!sides.every(side=>positive(measures[side])))issue('subframeProfile','Select a catalogue subframe profile');
    else{
      const subframeSides=sides.filter(side=>!Array.isArray(selected.subframeSides)||selected.subframeSides.includes(side));
      for(const side of subframeSides){
        const axis=axisFor(side);
        const joins=adjacent[side].map(corner=>subframeSides.includes(corner));
        const manual=positive(measures[side]);
        calculated.subframeLengths[side]=manual??((axis==='W'?o.width:o.height)+calculated.subframeAllowance);
        rows.push(profileRow(sideNames[side]+' subframe',selected.subframe,manual??addLength(axis,calculated.subframeAllowance),1,
          joins.map(miter=>miter?45:90).join(' / '),joins.some(Boolean)?'Long point':'Square','subframe',{source:subframe?.source,assembly:side}));
      }
    }
  }
  const req=jumboLower?'W,H':oldRule.req;
  return resolution({...oldRule,req,items:rows,system:selected.system,automaticBasis:!isArch&&!frame.rail},calculated);
}
function replace(row,index,value){
  return Array.from({length:Math.max(index+1,row.length)},(_,i)=>i===index?value:row[i]??'');
}
