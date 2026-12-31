import {tangoGuidedParts as family,tangoSource} from './tango-profiles.mjs';
import {partGroup} from './locale.mjs';
import {screenSelection} from './profile-options.mjs';
import {tangoAccessoryLines} from './tango-accessories.mjs';

const sides=['top','bottom','left','right'];
const horizontal=side=>side==='top'||side==='bottom';
const joins={top:['left','right'],bottom:['left','right'],left:['top','bottom'],right:['top','bottom']};
const names={top:'Top',bottom:'Bottom',left:'Left',right:'Right'};
const finite=value=>value!=null&&value!==''&&Number.isFinite(Number(value))?Number(value):null;
const row=(name,code,length,quantity,group,assembly='',angle='45 / 45',locator='PDF pp. 14–19')=>
  ['Profile',name,code,String(length),'',quantity,angle,tangoSource,locator,'','Catalogue table','mm',angle==='90 / 90'?'Square':'Long point',assembly,'',group];

// The catalogue uses H1/H2 for the two local frame assemblies on p.14.
// Their cutting schedules are evaluated using those local heights, never the
// overall height for both assemblies. The same moving frame is usable alone.
export function resolveTangoSelection(o,lookup,parts=family){
  const s=o.selection,c=o.composition,issues=[],issueCodes=[];
  const issue=(code,message)=>{issues.push(message);issueCodes.push(code);};
  const result=(recipe=null,calculated)=>({recipe,issues,issueCodes,...(calculated?{calculated}:{})});
  const frame=parts.frames.find(p=>p.code===s.frame),leaf=parts.leaves.find(p=>p.code===s.leaf);
  if(!frame||!leaf){issue('profileSelection','Select a compatible frame and leaf profile');return result();}
  if(frame.catalogueOnly||leaf.catalogueOnly||c.mechanism!=='sliding'||c.arch){
    issue(c.arch?'archedHead':'frameLeafBasis',c.arch?'The curved head needs a verified bend and glazing detail':'No verified cutting deductions for the selected frame and leaf profiles');
    return result();
  }
  const n=Number(c.leaves),fixed=c.fixed||{},positions=sides.filter(side=>Number(fixed[side])>0);
  const below=positions.length===1&&positions[0]==='bottom';
  if(positions.length&&(!below||n!==2)){
    issue('fixedLayout','The verified Tango fixed panel is below two sliding leaves');return result();
  }
  let id;
  if(n===2&&['TG 6028','TG 6020'].includes(frame.code))id='MAC-TG60-FIX-'+(frame.integrated?'INTEGRATED':'PLAIN');
  if(n===3&&frame.code==='TG 6028')id='MAC-TG60-P'+(s.middle==='TG 6095'?'16':'15')+'-BASE';
  if(n===3&&frame.code==='TG 6038')id='MAC-TG60-P17-BASE';
  if(n===4&&frame.code==='TG 6028')id='MAC-TG60-P18-BASE';
  if(n===6&&frame.code==='TG 6038')id='MAC-TG60-P19-BASE';
  const source=id&&lookup(id,1);
  if(!source){issue('unsupportedCombination','No verified calculation for this combination');return result();}
  if(c.splits?.length)issue('unequalSashes','The verified sliding calculation requires equal leaf widths');
  const movingHeight=o.height-(below?Number(fixed.bottom):0);
  if(!(movingHeight>0)){issue('fixedLayout','Fixed panels exceed the available opening width or height');return result();}
  const selectedSides=sides.filter(side=>s.sides?.includes(side));
  const bar=parts.bars.find(p=>p.code===s.bar&&p.frames.includes(frame.code));
  if(selectedSides.length&&!frame.integrated&&!bar)issue('barSelection','Choose a separate perimeter bar to match the selected sides');
  if(frame.integrated&&selectedSides.length>0&&selectedSides.length<4)
    issue('frameLeafFit','This track or bar arrangement needs a verified cutting rule');
  const profile=frame.integrated?frame:bar;
  const barRise=finite(s.barRise)??profile?.rise??null;
  const barAllowance=finite(s.barAllowance)??(profile?profile.allowance+2*(barRise-profile.rise):null);
  const calculated={barRise,barAllowance,movingFrame:{width:o.width,height:movingHeight},fixedPanels:{},frameLengths:{},barLengths:{},
    memberProfiles:{head:frame.integrated&&selectedSides.includes('top')?frame.code:frame.plain||frame.code,
      sill:frame.integrated&&selectedSides.includes('bottom')?frame.code:frame.plain||frame.code,
      jamb:frame.integrated&&selectedSides.includes('left')&&selectedSides.includes('right')?frame.code:frame.plain||frame.code,sash:leaf.code},memberFaces:{head:46,sill:46,jamb:46,sash:67}};
  const rows=[];
  for(const side of sides){
    const integrated=frame.integrated&&selectedSides.includes(side);
    const length=(horizontal(side)?o.width:movingHeight)+(integrated?barAllowance:0);
    calculated.frameLengths[side]=length;
    rows.push(row(names[side]+' frame',integrated?frame.code:frame.plain||frame.code,length,1,'frame',side));
  }
  const local=formula=>String(formula||'').replace(/\bH1\b/g,'('+movingHeight+')').replace(/\bH2\b/g,'('+Number(fixed.bottom||0)+')');
  for(const [i,part] of source.items.entries()){
    if(part[0]==='Accessory')continue;
    const group=partGroup({name:part[1],type:part[0]});
    if(part[0]==='Profile'&&(/^(?:Sliding )?Frame (?:horizontal|vertical)$/i.test(part[1])||/Flyscreen/i.test(part[1])))continue;
    if(!below&&/^(Fixed base|Fixed glass|Shared connector)/i.test(part[1]))continue;
    const x=[...part];
    if(n===2){x[3]=local(x[3]);x[4]=local(x[4]);}
    if(x[0]==='Profile'){
      x[12]=/90/.test(x[6])?'Square':'Long point';
      if(/Fixed base frame/i.test(x[1])){x[15]='fixed';x[13]='bottom';}
      else if(/Frame clip|Shared connector/i.test(x[1]))x[15]='other';
      else if(/glazing bead/i.test(x[1]))x[15]='bead';
      else if(x[2]==='TG 6070')x[15]='middle';
      else x[15]=group;
      if(group==='blade'&&s.blade){
        if(s.blade!=='TG 6050')issue('bladeSelection','Select a compatible leaf blade profile');
        else x[2]=s.blade;
      }
    }
    if(x[0]==='Glazing'&&/Fixed/.test(x[1])){x[15]='fixedGlass';x[13]='bottom';}
    x[18]=id+'|'+i;
    rows.push(x);
  }
  if(below){
    calculated.fixedPanels.bottom={code:'TG 6045',width:o.width,height:Number(fixed.bottom),glassWidth:o.width-78,glassHeight:Number(fixed.bottom)-78};
    calculated.memberProfiles.mullion='TG 6045';calculated.memberFaces.mullion=39;
  }
  if(bar)for(const side of selectedSides){
    const adjacent=joins[side].map(other=>selectedSides.includes(other));
    const length=finite(s.barLengths?.[side])??(horizontal(side)?o.width:o.height)+
      barAllowance*adjacent.filter(Boolean).length/2+(finite(s.barSideAdjustments?.[side])??0);
    calculated.barLengths[side]=length;
    rows.push(row(names[side]+' perimeter bar',bar.code,length,1,'trim',side,adjacent.map(x=>x?45:90).join(' / '),bar.locator));
  }
  const screen=screenSelection(family,o,issue);
  if(screen){
    const screenSource=lookup(n===4?'MAC-TG60-P18-WITH':'MAC-TG60-FIX-PLAIN',1);
    for(const [i,part] of screenSource.items.entries())if(part[0]==='Profile'&&/Flyscreen/i.test(part[1])){
      const x=[...part];x[3]=n===2?local(x[3]):x[3];x[12]='Long point';x[15]='screen';x[18]=screenSource.id+'|screen|'+i;
      rows.push(x);
    }
  }
  if(s.subframe)issue('subframeProfile','Select a catalogue subframe profile');
  rows.push(...tangoAccessoryLines(o,{below,movingHeight,barEdges:frame.integrated||bar?selectedSides:[],
    barLengths:calculated.barLengths,screen,tracks:frame.tracks,meeting:s.middle==='TG 6095'}));
  return result({...source,system:'TANGO',req:n===3&&frame.tracks===3?'W,H,H1':'W,H',items:rows,
    configuration:{...source.configuration,mechanism:'sliding',leaves:n,hasFixed:below,arch:false},
    automaticBasis:true},calculated);
}
