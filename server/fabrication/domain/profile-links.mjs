export const componentRoles=['frame','leaf','trim','screen','blade','fixed','middle','bead','subframe','other'];
const key=code=>String(code||'').normalize('NFKC').toUpperCase().replace(/[\s._-]/g,'');
export function profileFor(profiles,system,code){if(!system||!code)return;const target=key(code);return profiles.find(p=>p.system===system&&[p.code,...(p.aliases||[])].some(c=>key(c)===target));}
export function featuresFor(profile,fallback={}){
 return {...(fallback.integrated!=null?{integrated_bar:!!fallback.integrated}:{}),...(profile?.features||{})};
}
export function connectionAllows(source,target,targetRole){
 if(!source||!target)return true;
 const roles=source.compatible_roles||[],codes=source.compatible_links?.[targetRole]||source.compatible_codes||[];
 // A connection constrains its named component group; unrelated groups keep
 // their own connections. Empty connections impose no new restriction.
 if(!roles.includes(targetRole))return true;
 return !codes.length||codes.some(code=>[target.code,...(target.aliases||[])].some(c=>key(code)===key(c)));
}
export function configureProfiles(row,profiles=[],family={}){
 const next={...row},slots={frame:'frame',leaf:'leaf',bar:'trim',blade:'blade',bead:'bead',screenProfile:'screen',middle:'middle',subframe:'subframe'};
 for(const field of Object.keys(slots)){const p=profileFor(profiles,row.system,next[field]);if(p)next[field]=p.code;}
 for(const sourceKey of ['frame','leaf']){
  const source=profileFor(profiles,row.system,next[sourceKey]);
  if(!source?.compatible_roles?.length)continue;
  for(const [field,role] of Object.entries(slots))if(field!==sourceKey&&source.compatible_roles.includes(role)){
   const current=profileFor(profiles,row.system,next[field]);
   const candidates=profiles.filter(p=>p.system===row.system&&(p.role===role||p.roles?.includes(role))&&p.role_verified!==false&&connectionAllows(source,p,role));
   if(next[field]&&current&&!connectionAllows(source,current,role)||!next[field]&&candidates.length===1)next[field]=candidates.length===1?candidates[0].code:'';
  }
 }
 const frame=profileFor(profiles,row.system,next.frame),leaf=profileFor(profiles,row.system,next.leaf);
 const frameFeatures=featuresFor(frame,family.frames?.find(p=>key(p.code)===key(next.frame)));
 const leafFeatures=featuresFor(leaf);
 if(frameFeatures.integrated_bar&&!Number(row.arch))next.trim_style=/بومب|curv|rounded/i.test(frame?.brief_ar||frame?.workshop_description||'')?'curved':'alternate';
 if(frameFeatures.integrated_bar===false&&!next.bar&&!Number(row.arch))next.trim_style='plain';
 if(frameFeatures.integrated_bar){next.bar='';next.barRise=null;next.barAllowance=null;}
 if(leafFeatures.requires_bead===false)next.bead='';
 if(leafFeatures.requires_blade===false){next.blade='';next.bladeCount=0;next.bladeLength=null;}
 return next;
}
export function configurationSignature(row,profiles=[]){
 return JSON.stringify(['frame','leaf','bar','blade','screenProfile','bead','fixed','middle','subframe'].flatMap(role=>{
  const p=profileFor(profiles,row.system,row[role]);
  return p&&(p.properties?.effective_face_mm!=null||p.features&&Object.keys(p.features).length||p.compatible_roles?.length||p.calculation&&Object.keys(p.calculation).length||p.accessory_rules?.length||p.fit_rules?.length)?[[role,p.code,p.properties?.effective_face_mm,p.properties?.flange_mm,p.properties?.tracks,p.features||{},p.compatible_roles||[],p.compatible_codes||[],p.compatible_links||{},p.calculation||{},p.accessory_rules||[],p.fit_rules||[]]]:[];
 }));
}
