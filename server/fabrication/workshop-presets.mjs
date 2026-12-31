import {configurationFor} from './domain/openings.mjs';
import {partGroup} from './domain/locale.mjs';
import {canonicalSystem,workshopSystems,workshopProfiles,arabicBrief} from './profile-library.mjs';
export function presetHeader(recipe){
 const cfg=configurationFor(recipe),fixed=/\bFixed rectangular/i.test(recipe.desc),sliding=/sliding/i.test(recipe.system)||recipe.cat==='Sliding'||/sliding leaves/i.test(recipe.desc);
 const mechanism=fixed?'fixed':sliding?'sliding':cfg.mechanism||'hinged';
 const leaves=fixed?0:Number(recipe.desc.match(/(\d+)\s*(?:moving|sliding|leaf|leaves)/i)?.[1]||cfg.leaves||1);
 let ar=recipe.desc;
 for(const [a,b] of [[/Fixed rectangular window/gi,'شباك ثابت'],[/Window/gi,'شباك'],[/Balcony/gi,'بلكونة'],[/Door/gi,'باب'],[/Tilt/gi,'قلاب'],[/moving leaf|moving leaves/gi,'ضلفة متحركة'],[/sliding leaves/gi,'ضلفة جرار'],[/bombé trim/gi,'برور بومبيه'],[/alternate trim/gi,'برور عدل'],[/plain frame/gi,'حلق بدون بار'],[/integrated bar/gi,'ببار مدمج'],[/fixed top|fixed head|top fixed/gi,'ثابت علوي'],[/fixed bottom|bottom fixed/gi,'ثابت سفلي'],[/arched/gi,'بدوران'],[/measured sash height/gi,'بمقاس ارتفاع الضلفة'],[/measured fixed height/gi,'بمقاس ارتفاع الثابت'],[/2-track/gi,'مسارين'],[/3-track/gi,'ثلاثة مسارات'],[/without top trim/gi,'بدون برور علوي'],[/without bottom trim/gi,'بدون برور سفلي'],[/without left trim/gi,'بدون برور شمال'],[/without right trim/gi,'بدون برور يمين'],[/with/gi,'مع']])ar=ar.replace(a,b);
 const terms={moving:'متحرك',tracks:'مسارات',track:'مسار',separate:'منفصل',bar:'بار',left:'شمال',right:'يمين',top:'علوي',bottom:'سفلي',center:'أوسط',vent:'تهوية',ventilation:'تهوية',glass:'زجاج',fixed:'ثابت',sash:'ضلفة',sashes:'ضلف',frame:'حلق',height:'ارتفاع',measured:'مقاس',closed:'مغلق',open:'مفتوح',panel:'جزء',base:'أساسي',plus:'إضافة',head:'علوي',jamb:'قائم',hinged:'مفصلي',arch:'دوران',compass:'برجل',cut:'قص',stock:'خام',straight:'مستقيم',dimensions:'مقاسات',worksheet:'ورشة',unlabelled:'غير مسمى',detail:'تفصيلة',and:'و',two:'اثنان',count:'عدد',entered:'مدخل',leaf:'ضلفة',leaves:'ضلف',single:'مفرد',stacked:'متراكب',vertically:'رأسياً',threshold:'عتبة',within:'داخل',without:'بدون',tilting:'قلاب',door:'باب',trim:'برور'};
 ar=ar.replace(/[A-Za-zé]+/g,word=>terms[word.toLowerCase()]||'');
 if(!/[\u0600-\u06ff]/.test(ar))ar=(mechanism==='sliding'?'جرار':'مفصلي')+' · '+leaves+' ضلفة';
 return {id:recipe.id,system:canonicalSystem(recipe.system),en:recipe.desc,ar:recipe.descAr||ar,mechanism,leaves,required:recipe.req.split(',').filter(v=>v!=='W'&&v!=='H'),basis:recipe.basis,hasFixed:cfg.hasFixed,arch:recipe.cat==='Arched',scope:/stock|Compass-cut/i.test(recipe.desc)?'frame':'opening'};
}
export const measurementLabel=(recipe,key,ar=false)=>{
 const arch=recipe?.arch||recipe?.cat==='Arched',fixed=/fixed/i.test(recipe?.en||recipe?.desc||'');
 const labels={J:arch?['منسوب بداية الدوران','Springline height']:fixed?['ارتفاع الجزء المحدد بالتفصيلة','Panel height for this detail']:['ارتفاع الضلفة المتحركة','Moving panel height'],K:['ارتفاع الجزء الثاني','Second panel height'],A:['تخصيم الضلفة (اختياري)','Sash deduction (optional)'],D:['عمق القطاع','Profile depth']};
 return labels[key]?.[ar?0:1]||key;
};
export function workshopDefaults(recipe,row){
 const header=presetHeader(recipe),profiles=workshopProfiles.filter(p=>p.system===header.system),g=workshopSystems.find(s=>s.name===header.system);
 const integrated=/integrated|bombé trim|alternate trim/i.test(recipe.desc);
 const keep=(key,role)=>profiles.find(p=>p.role===role&&p.code===row[key]&&p.role_verified)?.code||'';
 // A manual workbook defines dimensions, not the identity of an extrusion.
 return {...row,system:header.system,recipe_id:recipe.id,calculation_mode:'workshop',recipe_override:null,mechanism:header.mechanism,leaves:header.leaves,frame:keep('frame','frame'),leaf:keep('leaf','leaf'),blade:keep('blade','blade'),screenProfile:keep('screenProfile','screen'),trim_sides:integrated?'top,bottom,left,right':'',shopReview:'',verifiedBasis:false};
}
export function workshopRecipe(recipe,row){
 const meta=presetHeader(recipe),g=workshopSystems.find(s=>s.name===canonicalSystem(row.system)),parts=workshopProfiles.filter(p=>p.system===canonicalSystem(row.system));
 const roles={frame:row.frame,leaf:row.leaf,trim:row.bar,screen:row.screenProfile,blade:row.blade,subframe:row.subframe,middle:row.middle};
 const items=recipe.items.map((part,i)=>{
  const p=[...part],group=partGroup({type:p[0],name:p[1],group:p[15]});p[15]=group;
  if(p[0]==='Profile'){
   let code=roles[group];
   if(code)p[2]=code;
  }
  p[16] ||=arabicBrief({label:p[1],type:p[0],role:group});
  // Optional A on the workshop sheets has a literal fallback. A missing input
  // must not cause the formula engine to reject the branch condition.
  for(const k of [3,4,5])if(typeof p[k]==='string'&&!(Number(row.inputs?.A)>0))p[k]=p[k].replace(/IF\(A>0,A,([\d.]+)\)/g,'$1');
  return p;
 });
 const deductions=g?.sliding_deductions?.find(d=>Number(d.sash_count)===Number(row.leaves));
 const add=(name,code,first,qty,group,ar)=>items.push(['Profile',name,code,String(first),'',qty,'',recipe.src,recipe.loc,'','Workshop formula','mm','','','',group,ar,name]);
 if(row.blade&&!items.some(p=>partGroup({type:p[0],name:p[1],group:p[15]})==='blade')){
  const vertical=items.find(p=>p[0]==='Profile'&&partGroup({type:p[0],name:p[1],group:p[15]})==='leaf'&&/vertical|height|jamb/i.test(p[1]));
  const length=Number(row.bladeLength)>0?String(row.bladeLength):recipe.st==='Workshop profile deduction'&&deductions?'H-'+Number(deductions.interlock_height_minus)*10:vertical?.[3];
  if(length)add('Leaf interlock blade',row.blade,length,Number(row.bladeCount)||Number(row.leaves),'blade','سكينة الضلفة');
 }
 if(Number(row.screenCount)>0&&!items.some(p=>partGroup({type:p[0],name:p[1],group:p[15]})==='screen')){
  const simple=!meta.arch&&!meta.hasFixed;
  const width=Number(row.screenWidth)>0?String(row.screenWidth):simple&&deductions?'(W+'+Number(deductions.wire_width_plus)*10+')/'+Number(row.leaves):null;
  const height=Number(row.screenHeight)>0?String(row.screenHeight):simple&&deductions?'H-'+Number(deductions.wire_height_minus)*10:null;
  if(width&&height){add('Flyscreen horizontal',row.screenProfile||'',width,Number(row.screenCount)*2,'screen','ضلفة السلك أفقي');add('Flyscreen vertical',row.screenProfile||'',height,Number(row.screenCount)*2,'screen','ضلفة السلك رأسي');}
 }
 return {...recipe,system:canonicalSystem(recipe.system),configuration:{...configurationFor(recipe),mechanism:meta.mechanism,leaves:meta.leaves,hasFixed:false,arch:meta.arch&&row.arch>0},items};
}
// Kept as an empty compatibility export. Colleague profile exports are not
// approved calculation sources; manual Excel orders remain separate presets.
export const profileDeductionRecipes=[];
