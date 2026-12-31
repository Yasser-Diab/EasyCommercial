import fs from 'node:fs';
const register=JSON.parse(fs.readFileSync(new URL('./data/catalogue-aliases.json',import.meta.url),'utf8'));
export const profileCodeKey=value=>String(value||'').normalize('NFKC').toUpperCase().replace(/[\s._-]/g,'');
const identity=(system,code)=>system+'|'+profileCodeKey(code);
const links=new Map(register.pairs.map(p=>[identity(p.system,p.alias),p.code]));
export function catalogueCode(system,code){let next=code;const seen=new Set();while(links.has(identity(system,next))&&!seen.has(identity(system,next))){seen.add(identity(system,next));next=links.get(identity(system,next));}return next;}
export function consolidateProfiles(profiles){
 const groups=new Map();
 for(const p of profiles){const key=identity(p.system,catalogueCode(p.system,p.code)),items=groups.get(key)||[];items.push(p);groups.set(key,items);}
 return [...groups.values()].map(items=>{
  const preferred=catalogueCode(items[0].system,items[0].code),base=items.find(p=>profileCodeKey(p.code)===profileCodeKey(preferred))||items[0];
  const ordered=[...items.filter(p=>p!==base),base],roles=[...new Set(items.flatMap(p=>p.roles||[p.role]).filter(r=>r&&r!=='other'))];
  const known=items.find(p=>p.role_verified&&p.role!=='other'),named=items.find(p=>p.catalogue_name&&!/^(Frame|Sash|Profile|Glazing|Trim|Screen)( Profile)?$/i.test(p.catalogue_name));
  const properties=Object.assign({},...ordered.map(p=>p.properties)),property_sources=Object.assign({},...ordered.map(p=>p.property_sources));
  const evidence=[...new Map(items.flatMap(p=>p.evidence||[]).map(e=>[[e.sha256,e.page,e.classification].join('|'),e])).values()];
  const aliases=[...new Set(items.flatMap(p=>[p.code,...(p.aliases||[])])).values()].filter(c=>profileCodeKey(c)!==profileCodeKey(base.code));
  return {...base,aliases,alias_ids:items.map(p=>p.id),alias_evidence:register.pairs.filter(p=>p.system===base.system&&items.some(item=>profileCodeKey(item.code)===profileCodeKey(p.alias))),
   role:base.role_verified?base.role:known?.role||base.role,roles:roles.length?roles:['other'],role_verified:items.some(p=>p.role_verified),code_verified:items.some(p=>p.code_verified),
   catalogue_code:base.code,catalogue_name:named?.catalogue_name||base.catalogue_name,label:named?.catalogue_name||base.label,
   brief_ar:named?.brief_ar||known?.brief_ar||base.brief_ar,ar:named?.brief_ar||known?.ar||base.ar,brief_en:known?.brief_en||base.brief_en,
   properties,property_sources,features:Object.assign({},...ordered.map(p=>p.features)),calculation:Object.assign({},...ordered.map(p=>p.calculation)),evidence};
 });
}
