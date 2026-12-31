import {profileFor} from './profile-links.mjs';
import {partGroup} from './locale.mjs';
const references={
 'Sonata hinged':{frame:'SH4510',frameHeight:27,leaf:'SH4522',leafHeight:44.5},
 'P.S Mini hinged':{frame:'PS4805',frameHeight:27,leaf:'PS4807',leafHeight:44.5},
 'P.S. Mini / 6600':{frame:'PS6600',frameHeight:44,leaf:'PS6602',leafHeight:66},
 'P.S. Big / 9600':{frame:'PS9601',frameHeight:57.5,leaf:'PS9602',leafHeight:78.5},
 JUMBO:{frame:'J1031',frameHeight:53,leaf:'J1040',leafHeight:86},
 TANGO:{frame:'TG6023',frameHeight:46,leaf:'TG6040',leafHeight:67},
};
export const adjustmentKeys=['sash_width_adjustment_mm','sash_height_adjustment_mm','glass_width_adjustment_mm','glass_height_adjustment_mm'];
export function profileAdjustments(row,profiles){
 const leaf=profileFor(profiles,row.system,row.leaf),fit=leaf?.fit_rules?.find(f=>profileFor(profiles,row.system,f.frame)?.code===profileFor(profiles,row.system,row.frame)?.code&&f.mechanism===row.mechanism&&(!f.leaf_operation||f.leaf_operation===(row.leaf_operation||'casement'))&&(!f.tilt_mechanism||f.tilt_mechanism===row.tilt_mechanism)&&f.leaves===Number(row.leaves)&&(!f.bead||f.bead===row.bead));
 return {...leaf?.calculation,...fit?.calculation,...row.geometry_adjustments,...row._fit_calculation};
}
export function dimensionalRecipe(recipe,row,profiles){
 if(!recipe||!/^Workshop /.test(recipe.st))return {recipe,issues:[]};
 const frame=profileFor(profiles,row.system,row.frame),leaf=profileFor(profiles,row.system,row.leaf),reference=row.system==='JUMBO'&&/-I$/.test(recipe.id)?{...references.JUMBO,frame:'J1025',frameHeight:51.5}:references[row.system],settings=profileAdjustments(row,profiles),issues=[];
 const frameHeight=Number(frame?.properties?.effective_face_mm),leafHeight=Number(leaf?.properties?.effective_face_mm),count=Number(row.leaves)||1;
 const absolute=['sash_width_deduction_mm','sash_height_deduction_mm','glass_width_deduction_mm','glass_height_deduction_mm'].every(k=>settings[k]!=null);
 if(!reference&&!absolute)return {recipe,issues};
 if(!absolute&&(!frameHeight||!leafHeight)&&row.mechanism!=='fixed')issues.push('Enter the effective height of the selected frame and leaf in the profile table');
 const frameDelta=frameHeight&&reference?frameHeight-reference.frameHeight:0,leafDelta=leafHeight&&reference?leafHeight-reference.leafHeight:0;
 const sw=Number(settings.sash_width_adjustment_mm)||0,sh=Number(settings.sash_height_adjustment_mm)||0,gw=Number(settings.glass_width_adjustment_mm)||0,gh=Number(settings.glass_height_adjustment_mm)||0;
 const totalWidth=absolute?'(W-'+settings.sash_width_deduction_mm+')/'+count:null,totalHeight=absolute?'H-'+settings.sash_height_deduction_mm:null;
 const items=recipe.items.map(part=>{const p=[...part],role=partGroup({type:p[0],name:p[1],group:p[15]}),vertical=/vertical|height|stile|jamb/i.test(p[1]);
  if(p[0]==='Profile'&&role==='leaf')p[3]=absolute?(vertical?totalHeight:totalWidth):'('+p[3]+')'+(vertical?-2*frameDelta+sh:(-2*frameDelta+sw)/count).toString().replace(/^(\d)/,'+$1');
  if(p[0]==='Glazing'&&role==='leafGlass'){
   p[3]=absolute?'('+totalWidth+')-'+settings.glass_width_deduction_mm:'('+p[3]+')'+((-2*frameDelta+sw)/count-2*leafDelta+gw).toString().replace(/^(\d)/,'+$1');
   p[4]=absolute?'('+totalHeight+')-'+settings.glass_height_deduction_mm:'('+p[4]+')'+(-2*frameDelta+sh-2*leafDelta+gh).toString().replace(/^(\d)/,'+$1');
  }
  return p;
 });
 return {recipe:{...recipe,items},issues,geometry:{reference,frame_height_mm:frameHeight||null,leaf_height_mm:leafHeight||null,adjustments:Object.fromEntries(adjustmentKeys.map(k=>[k,Number(settings[k])||0]))}};
}
