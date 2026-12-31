import {profileFor,connectionAllows} from './profile-links.mjs';
import {partGroup} from './locale.mjs';
import {cleanLeafOperation,leafOperation,leafOperationIssues,leafOperationDescription,operationFields} from './leaf-operation.mjs';
const num=(v,label,min=0)=>{const n=Number(v);if(v==null||v===''||!Number.isFinite(n)||n<min||n>100000)throw new Error('Enter a valid '+label);return n;};
const rounded=n=>Number(n.toFixed(6));
export const makeRegion=(kind='fixed',id=globalThis.crypto.randomUUID())=>({id,kind,measurement_basis:'overall',glass_bite_mm:0,glass_clearance_mm:3});
export function validateDesign(input){
 if(!input||input.version!==1||!input.root)throw new Error('Choose a valid opening design');
 const ids=new Set();let count=0;
 function clean(n,depth=0){
  if(++count>200||depth>20||!n||!['split','fixed','hinged','sliding','pivot','tilt','empty'].includes(n.kind))throw new Error('Use up to 200 sections and 20 division levels');
  const id=String(n.id||'');if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||ids.has(id))throw new Error('Each section needs a unique identity');ids.add(id);
  const out={id,kind:n.kind};
  if(n.dimension_basis)out.dimension_basis=n.dimension_basis==='clear_glass'?'clear_glass':'overall';
  for(const k of ['label','system','leaf','bead','screenProfile','divider','mechanism','hinge','swing','lock','calculation_source','leaf_operation','tilt_direction','tilt_mechanism'])if(n[k]!=null)out[k]=String(n[k]).slice(0,500);
  for(const k of ['glass_bite_mm','glass_clearance_mm','joint_allowance_mm','sash_width_deduction_mm','sash_height_deduction_mm','glass_width_deduction_mm','glass_height_deduction_mm','screen_width_deduction_mm','screen_height_deduction_mm'])if(n[k]!=null&&n[k]!=='')out[k]=num(n[k],k,-10000);
  if(n.glass_composition){if(!Array.isArray(n.glass_composition.layers)||n.glass_composition.layers.length>30)throw new Error('Use up to 30 glass layers');out.glass_composition=n.glass_composition;}
  if(n.kind==='split'){
   if(!['x','y'].includes(n.axis)||!Array.isArray(n.children)||n.children.length!==2)throw new Error('A division needs its direction and two sections');
   out.axis=n.axis;out.first_mm=num(n.first_mm,'first section size',.01);out.measurement_basis=n.measurement_basis==='clear_glass'?'clear_glass':'overall';out.children=n.children.map(c=>clean(c,depth+1));
   if(out.measurement_basis==='clear_glass'&&out.children[0].kind!=='fixed')throw new Error('Clear-glass dimensions apply to the first fixed section');
  }else if(!['fixed','empty'].includes(n.kind)){
   out.leaves=num(n.leaves??(n.kind==='sliding'?2:1),'leaf count',1);if(!Number.isInteger(out.leaves)||out.leaves>20)throw new Error('Use 1–20 leaves per section');
   if(n.leaf_widths!=null){if(!Array.isArray(n.leaf_widths)||n.leaf_widths.length!==out.leaves-1)throw new Error('Specify every unequal leaf width except the remainder');out.leaf_widths=n.leaf_widths.map(v=>num(v,'leaf width',.01));}
  }
  out.screen_count=n.screen_count==null?0:num(n.screen_count,'flyscreen count');if(!Number.isInteger(out.screen_count)||out.screen_count>20)throw new Error('Use up to 20 flyscreens per section');
  return cleanLeafOperation(out);
 }
 const frame_joint=['mitre','butt'].includes(input.frame_joint)?input.frame_joint:'mitre';
 return {version:1,frame_joint,root:clean(input.root)};
}
export function layoutDesign(row,profiles){
 const design=validateDesign(row.design),frame=profileFor(profiles,row.system,row.frame);
 const face=num(frame?.properties?.effective_face_mm,'frame effective dimension',.001),w=num(row.width,'opening width',.01),h=num(row.height,'opening height',.01);
 const parts=[],dividers=[];
 const find=(system,code)=>profileFor(profiles,system,code);
 function visit(node,box,edges){
  const clear={x:box.x+edges.left,y:box.y+edges.top,width:box.width-edges.left-edges.right,height:box.height-edges.top-edges.bottom};
  if(clear.width<=0||clear.height<=0)throw new Error('A section is smaller than its surrounding profiles');
  if(node.kind!=='split'){parts.push({node,box,clear,edges});return;}
  const system=node.system||row.system,profile=find(system,node.divider);
  if(!profile||!(profile.roles||[profile.role]).some(r=>['fixed','middle'].includes(r)))throw new Error('Choose a divider profile for section '+(node.label||node.id));
  const d=num(profile.properties?.effective_face_mm,'divider effective dimension',.001),half=d/2;
  const axis=node.axis==='x'?'width':'height',first=node.children[0];let size=node.first_mm;
  if(node.measurement_basis==='clear_glass'){
   const bite=first.glass_bite_mm??profile.calculation?.glass_bite_mm,clearance=first.glass_clearance_mm??profile.calculation?.glass_clearance_mm;
   if(bite==null||clearance==null)throw new Error('Set the fixed glass bite and edge clearance');
   size+= (node.axis==='x'?edges.left:edges.top)+half-2*bite+2*clearance;
  }
  if(size<=0||size>=box[axis])throw new Error('The division must leave space for both sections');
  const allowance=node.joint_allowance_mm??profile.calculation?.joint_allowance_mm;
  dividers.push({node,profile,width:d,first_size_mm:rounded(size),length:rounded((node.axis==='x'?clear.height:clear.width)+2*(allowance??0)),allowance_missing:allowance==null,clear,box});
  if(node.axis==='x'){
   visit(node.children[0],{...box,width:size},{...edges,right:half});
   visit(node.children[1],{...box,x:box.x+size,width:box.width-size},{...edges,left:half});
  }else{
   visit(node.children[0],{...box,height:size},{...edges,bottom:half});
   visit(node.children[1],{...box,y:box.y+size,height:box.height-size},{...edges,top:half});
  }
 }
 visit(design.root,{x:0,y:0,width:w,height:h},{left:face,right:face,top:face,bottom:face});
 return {design,frame,face,width:w,height:h,parts,dividers};
}
export function designFromRow(row,profiles){
 const sides=['top','bottom','left','right'].filter(s=>Number(row['fixed_'+s])>0);
 if(row.design||Number(row.arch)>0||!sides.length&&row.mechanism!=='fixed')return row.design||null;
 const frame=profileFor(profiles,row.system,row.frame),deduction=frame?.calculation?.fixed_glass_edge_deduction_mm??(row.system==='Sonata hinged'?11:null);
 const fixed=id=>({id,kind:'fixed',bead:row.bead||'',...(frame?.calculation?.glass_bite_mm!=null?{glass_bite_mm:frame.calculation.glass_bite_mm,glass_clearance_mm:frame.calculation.glass_clearance_mm}:deduction!=null?{glass_bite_mm:Math.max(0,-deduction/2),glass_clearance_mm:Math.max(0,deduction/2)}:{})});
 function region(w,h,index){if(index===sides.length)return row.mechanism==='fixed'?fixed('fixed-main'):{...makeRegion(row.mechanism||'hinged'),id:'moving-main',...operationFields(row),leaf:row.leaf,bead:row.bead,leaves:Number(row.leaves)||1,screen_count:Number(row.screenCount)||0,screenProfile:row.screenProfile};
  const side=sides[index],vertical=['left','right'].includes(side),size=Number(row['fixed_'+side]),length=vertical?w:h,first=['top','left'].includes(side),remaining=region(vertical?w-size:w,vertical?h:h-size,index+1),panel=fixed('fixed-'+side);
  return {id:'divider-'+side,kind:'split',axis:vertical?'x':'y',first_mm:first?size:length-size,divider:row.middle||'',measurement_basis:'overall',children:first?[panel,remaining]:[remaining,panel]};
 }
 return {version:1,frame_joint:row.frame_joint||'mitre',root:region(Number(row.width),Number(row.height),0)};
}
function sectionPath(node,id,path=[]){if(node.id===id)return {node,path};for(const [index,child] of (node.children||[]).entries()){const found=sectionPath(child,id,[...path,{node,index}]);if(found)return found;}return null;}
export function sectionSizing(row,id,profiles){
 const layout=layoutDesign(row,profiles),found=sectionPath(layout.design.root,id);if(!found)throw new Error('Choose a section');
 const region=layout.parts.find(p=>p.node.id===id),box=region?.box||layout.dividers.find(p=>p.node.id===id)?.box;
 const nearest=axis=>[...found.path].reverse().find(p=>p.node.axis===axis),horizontal=nearest('x'),vertical=nearest('y');
 const basis=found.node.dimension_basis==='clear_glass'&&found.node.kind==='fixed'?'clear_glass':'overall';
 const bite=found.node.glass_bite_mm??layout.frame.calculation?.glass_bite_mm,clearance=found.node.glass_clearance_mm??layout.frame.calculation?.glass_clearance_mm;
 if(basis==='clear_glass'&&(bite==null||clearance==null))throw new Error('Set glass bite and edge clearance before entering glass dimensions');
 return {layout,...found,box,basis,width:basis==='clear_glass'?region.clear.width+2*bite-2*clearance:box.width,height:basis==='clear_glass'?region.clear.height+2*bite-2*clearance:box.height,width_editable:id===layout.design.root.id||!!horizontal,height_editable:id===layout.design.root.id||!!vertical,horizontal,vertical,bite,clearance,edges:region?.edges};
}
export function resizeSection(row,id,axis,value,profiles){
 const size=sectionSizing(row,id,profiles),key=axis==='x'?'width':'height';let overall=num(value,key,.01);
 if(size.basis==='clear_glass')overall+=(axis==='x'?size.edges.left+size.edges.right:size.edges.top+size.edges.bottom)-2*size.bite+2*size.clearance;
 let next;
 if(id===size.layout.design.root.id)next={...row,[key]:overall};
 else{
  const parent=axis==='x'?size.horizontal:size.vertical;if(!parent)throw new Error('This dimension follows the overall opening; add a divider for an independent section size');
  const box=size.layout.dividers.find(p=>p.node.id===parent.node.id).box,first=parent.index===0?overall:box[key]-overall;
  const replace=n=>n.id===parent.node.id?{...n,first_mm:first,measurement_basis:'overall'}:n.children?{...n,children:n.children.map(replace)}:n;
  next={...row,design:{...row.design,root:replace(row.design.root)}};
 }
 layoutDesign(next,profiles);return next;
}
export function sectionFields(row,profiles){
 if(!row.design)return row;
 try{const layout=layoutDesign(row,profiles),fields={};for(const side of ['top','bottom','left','right']){const part=layout.parts.find(p=>p.node.id==='fixed-'+side);fields['fixed_'+side]=part?part.box[['top','bottom'].includes(side)?'height':'width']:0;}return {...row,...fields};}catch{return row;}
}
export function designDescription(layout,locale='en'){
 const t=(ar,en)=>locale==='ar'?ar:en,names={fixed:['ثابت','fixed'],sliding:['جرار','sliding'],hinged:['مفصلي','hinged'],tilt:['قلاب','tilt'],pivot:['محوري','pivot'],empty:['بدون حشو','unfilled']};
 return layout.parts.map(({node})=>[node.label,node.leaves?node.leaves+' '+t('ضلفة','leaves'):'',['hinged','tilt'].includes(node.kind)?leafOperationDescription(node,locale):t(...names[node.kind])].filter(Boolean).join(' ')).join(' + ');
}
export function designConfigurationSignature(row,profiles){
 if(!row.design)return '';
 const selected=new Set([row.frame,row.bar,row.subframe,row.blade]);
 const collect=n=>{for(const key of ['leaf','bead','divider','screenProfile'])if(n[key])selected.add(n[key]);n.children?.forEach(collect);};collect(row.design.root);
 return JSON.stringify(profiles.filter(p=>[...selected].some(code=>profileFor(profiles,p.system,code)?.code===p.code)&&(p.system===row.system||JSON.stringify(row.design).includes(p.system))).map(p=>[p.system,p.code,p.properties?.effective_face_mm,p.features||{},p.calculation||{},p.fit_rules||[],p.accessory_rules||[],p.compatible_links||{}]).sort((a,b)=>(a[0]+a[1]).localeCompare(b[0]+b[1])));
}
export function evaluateDesign(row,profiles,legacy){
 const layout=layoutDesign(row,profiles),lines=[],issues=[],opening={id:row.id,tag:row.tag,legacyDescription:row.label,location:row.location,width:Number(row.width),height:Number(row.height),quantity:Number(row.quantity),color:row.color||'',glass:row.glass||'',verifiedBasis:!!row.verifiedBasis,shopReview:row.shopReview,selection:{system:row.system,frame:row.frame,leaf:row.leaf,screenCount:0},composition:{mechanism:row.mechanism||'fixed',leaves:0,fixed:{}}};
 if(Number(row.arch)>0)issues.push('Use the verified curved-member calculation for this arched opening; rectangular section dimensions cannot replace its curved cuts');
 const n=opening.quantity,source=layout.frame.source;let operating;
 function line(type,group,name,code,first,second,quantity,assembly,extra={}){
  if(first!=null&&first<=0||second!=null&&second<=0){issues.push('Non-positive cutting size: '+name);return;}
  lines.push({key:'design-'+lines.length,type,group,name,nameEn:name,nameAr:({frame:'الحلق',leaf:'الضلفة',fixed:'القاطع',bead:'الباكتة',screen:'السلك',fixedGlass:'زجاج الثابت',leafGlass:'زجاج الضلفة'})[group]||name,code:code||'',first:first==null?null:rounded(first),second:second==null?null:rounded(second),quantity,total:quantity*n,assembly,unit:type==='Glazing'?'pcs':'mm',angle:'45 / 45',datum:'long-point',source,locator:layout.frame.locator,issues:[],...(operating?{operating}:{}),...extra});
 }
 const fh=layout.design.frame_joint==='butt'?layout.width-2*layout.face:layout.width;
 line('Profile','frame','Frame horizontal',row.frame,fh,null,2,'outer-frame',{angle:layout.design.frame_joint==='butt'?'90 / 90':'45 / 45'});
 line('Profile','frame','Frame vertical',row.frame,layout.height,null,2,'outer-frame',{angle:layout.design.frame_joint==='butt'?'90 / 90':'45 / 45'});
 for(const d of layout.dividers){
  line('Profile','fixed',d.node.axis==='x'?'Divider vertical':'Divider horizontal',d.profile.code,d.length,null,1,'divider-'+d.node.id,{angle:'90 / 90',source:d.profile.source,locator:d.profile.locator});
  if(d.allowance_missing)issues.push('Set the divider end allowance for '+d.profile.code);
 }
 let leafNumber=0;
 for(const region of layout.parts){
  const {node,clear}=region,system=node.system||row.system,leaf=profileFor(profiles,system,node.leaf||row.leaf),bead=profileFor(profiles,system,node.bead||row.bead),assembly='section-'+node.id;
  operating=operationFields(node);issues.push(...leafOperationIssues(node).map(issue=>(node.label||node.id)+': '+issue));
  if(node.kind==='empty')continue;
  if(node.bead&&!bead)issues.push('Choose an active glazing bead for '+(node.label||node.id));
  if(bead&&node.kind==='fixed'&&node.bead&&!connectionAllows(layout.frame,bead,'bead'))issues.push('The frame is not connected to bead '+bead.code);
  if(bead&&node.kind!=='fixed'&&leaf?.features?.requires_bead&&!connectionAllows(leaf,bead,'bead'))issues.push('The leaf is not connected to bead '+bead.code);
  if(node.kind==='fixed'){
   const bite=node.glass_bite_mm??layout.frame.calculation?.glass_bite_mm,clearance=node.glass_clearance_mm??layout.frame.calculation?.glass_clearance_mm;
   if(bite==null||clearance==null){issues.push('Set glass bite and clearance for fixed section '+(node.label||node.id));continue;}
   const gw=clear.width+2*bite-2*clearance,gh=clear.height+2*bite-2*clearance;
   line('Glazing','fixedGlass','Fixed glass '+(node.label||node.id),'',gw,gh,1,assembly,{glass_composition:node.glass_composition,glazing_limits:{...layout.frame.calculation,...(node.bead?bead?.calculation:{})}});
   if(node.bead){if(!bead)issues.push('Choose an available fixed glazing bead');else{line('Profile','bead','Fixed bead horizontal',bead.code,clear.width,null,2,assembly);line('Profile','bead','Fixed bead vertical',bead.code,clear.height,null,2,assembly);}}
  }else{
   if(!leaf){issues.push('Choose the leaf profile for '+(node.label||node.id));continue;}
   if(!connectionAllows(layout.frame,leaf,'leaf'))issues.push('The frame is not connected to leaf '+leaf.code);
   const equivalentW=clear.width+2*layout.face,equivalentH=clear.height+2*layout.face;
   const fit=leaf.fit_rules?.find(rule=>rule.frame===row.frame&&rule.mechanism===node.kind&&Number(rule.leaves)===node.leaves&&(!rule.bead||rule.bead===(node.bead||row.bead||'')));
   const calculation={...leaf.calculation,...fit?.calculation,...Object.fromEntries(Object.entries(node).filter(([key,v])=>key.endsWith('_deduction_mm')&&v!=null))};
   const typed=['sash_width_deduction_mm','sash_height_deduction_mm','glass_width_deduction_mm','glass_height_deduction_mm'].every(k=>calculation[k]!=null);
   if(typed&&node.leaf_widths){
    const totalW=equivalentW-calculation.sash_width_deduction_mm,sh=equivalentH-calculation.sash_height_deduction_mm;
    const widths=node.leaf_widths?[...node.leaf_widths,totalW-node.leaf_widths.reduce((a,b)=>a+b,0)]:Array(node.leaves).fill(totalW/node.leaves);
    for(const sw of widths){const name='Leaf '+(++leafNumber);line('Profile','leaf','Sash horizontal',leaf.code,sw,null,2,name);line('Profile','leaf','Sash vertical',leaf.code,sh,null,2,name);
     const gw=sw-calculation.glass_width_deduction_mm,gh=sh-calculation.glass_height_deduction_mm;
     line('Glazing','leafGlass','Sash glass','',gw,gh,1,name,{glass_composition:node.glass_composition,glazing_limits:bead?.calculation||leaf.calculation});
     if(leaf.features?.requires_bead){if(!bead)issues.push('Choose the glazing bead for '+leaf.code);else {line('Profile','bead','Sash bead horizontal',bead.code,sw,null,2,name);line('Profile','bead','Sash bead vertical',bead.code,sh,null,2,name);}}
    }
   }else{
    const r=legacy({...row,design:undefined,recipe_id:'',auto_recipe:false,recipe_override:null,leaf_operation:leafOperation(node).operation,tilt_direction:node.tilt_direction,tilt_mechanism:node.tilt_mechanism,system,frame:row.frame,leaf:leaf.code,bead:node.bead||row.bead,width:equivalentW,height:equivalentH,leaves:node.leaves,mechanism:node.kind==='tilt'?'hinged':node.kind,screenCount:0,fixed_top:0,fixed_bottom:0,fixed_left:0,fixed_right:0,hinge:node.hinge||row.hinge,swing:node.swing||row.swing,_fit_calculation:calculation});
    const relevant=r.lines.filter(l=>!l.excluded&&['leaf','leafGlass','bead','blade','middle'].includes(partGroup(l))||!l.excluded&&l.type==='Accessory'&&/sash|leaf|roller|handle|hinge/i.test(l.name));
    if(node.leaf_widths){issues.push('Set the four dimensional deductions for unequal leaves in '+(node.label||node.id));continue;}
    if(!relevant.some(l=>l.type==='Profile')){issues.push('Complete the leaf fit and glass deductions for '+leaf.code);continue;}
    for(const l of relevant)lines.push({...l,operating,key:assembly+'-'+l.key,assembly:l.assembly?'Leaf '+(leafNumber+1)+' '+l.assembly:assembly,glass_composition:l.type==='Glazing'?node.glass_composition:undefined});
    issues.push(...r.issues.filter(s=>!/measurement basis|Record who|profile configuration/i.test(s)).map(s=>(node.label||node.id)+': '+s));leafNumber+=node.leaves;
   }
   opening.composition.leaves+=node.leaves;
  }
  if(node.screen_count){
   const screen=profileFor(profiles,system,node.screenProfile||row.screenProfile),dw=node.screen_width_deduction_mm??screen?.calculation?.screen_width_deduction_mm,dh=node.screen_height_deduction_mm??screen?.calculation?.screen_height_deduction_mm;
   if(!screen||dw==null||dh==null)issues.push('Choose the flyscreen profile and its fit deductions');else{line('Profile','screen','Screen horizontal',screen.code,clear.width-dw,null,2*node.screen_count,assembly);line('Profile','screen','Screen vertical',screen.code,clear.height-dh,null,2*node.screen_count,assembly);opening.selection.screenCount+=node.screen_count;}
  }
 }
 operating=undefined;
 if(row.bar&&!layout.frame.features?.integrated_bar){const allowance=Number(row.barAllowance)||0;for(const side of String(row.trim_sides||'').split(',').map(s=>s.trim()).filter(Boolean))line('Profile','trim','Trim '+(/top|bottom/.test(side)?'horizontal ':'vertical ')+side,row.bar,(/top|bottom/.test(side)?layout.width:layout.height)+2*allowance,null,1,'outer-trim');}
 if(row.subframe){const allowance=Number(row.subframeAllowance)||0;line('Profile','subframe','Subframe horizontal',row.subframe,layout.width+2*allowance,null,2,'subframe');line('Profile','subframe','Subframe vertical',row.subframe,layout.height+2*allowance,null,2,'subframe');}
 if(row.blade&&!lines.some(l=>l.code===row.blade&&l.group==='blade')){if(!(Number(row.bladeCount)>0&&Number(row.bladeLength)>0))issues.push('Enter the interlock blade length and count');else line('Profile','blade','Interlock blade',row.blade,Number(row.bladeLength),null,Number(row.bladeCount),'blades');}
 if(!row.verifiedBasis)issues.push('Confirm the overall opening measurement basis');if(!String(row.shopReview||'').trim())issues.push('Record the manufacturing reviewer');
 for(const l of lines.filter(l=>l.type==='Profile')){const p=profileFor(profiles,row.system,l.code)||profiles.find(p=>p.code===l.code&&layout.parts.some(r=>r.node.system===p.system));if(!p||!p.code_verified||!p.role_verified)issues.push('Review the active catalogue profile '+l.code);}
 if(row.design_configuration&&row.design_configuration!==designConfigurationSignature(row,profiles))issues.push('Design profile settings changed. Save and review the opening again');
 const description=designDescription(layout);opening.design=layout.design;opening.design_description={en:description,ar:designDescription(layout,'ar')};
 return {id:row.id,label:row.label,tag:row.tag,opening,description,lines,issues:[...new Set(issues)],recipe:{id:'DESIGN-'+row.id,version:1,system:row.system,basis:'Overall opening dimensions; fixed sections default to overall section size',source:'Profile geometry and reviewed section calculations'},resolved_recipe:null,layout};
}
