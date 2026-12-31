import fs from 'node:fs';
import {familyName,partGroup} from './domain/locale.mjs';
import {catalogueSystemName} from './profile-names.mjs';
import {consolidateProfiles} from './profile-identities.mjs';
export const approvedCatalogue=JSON.parse(fs.readFileSync(new URL('./data/approved-catalogue-profiles.json',import.meta.url),'utf8'));
export const profileKnowledge=JSON.parse(fs.readFileSync(new URL('./data/profile-knowledge.json',import.meta.url),'utf8'));
const catalogueNames=JSON.parse(fs.readFileSync(new URL('./data/catalogue-names.json',import.meta.url),'utf8'));
const geometry=JSON.parse(fs.readFileSync(new URL('./data/catalogue-geometry.json',import.meta.url),'utf8'));
const indexedRoles=JSON.parse(fs.readFileSync(new URL('./data/catalogue-roles.json',import.meta.url),'utf8')).profiles;
const key=s=>String(s||'').trim().toUpperCase().replace(/[.\s_-]/g,'');
const aliases=new Map(Object.entries({
 'PS6600':'P.S. Mini / 6600','PSMINISLIDING':'P.S. Mini / 6600','PS9600':'P.S. Big / 9600','PSBIGSLIDING':'P.S. Big / 9600',
 'TANGO60':'TANGO','JUMBO100':'JUMBO','SONATA45':'Sonata hinged','SONATAHINGED':'Sonata hinged','PS4800(MINIPS)':'P.S Mini hinged','PS5600(BIGPS)':'P.S Big hinged',
 'VOLCANO44':'Volcano 44','VOLCANO55':'Volcano 55','VOLCANO70':'Volcano 70','VOLCANO120':'Volcano 120','VOLCANOSLIMANOX90':'Volcano TV200 Anox',
 'ALUMILM12000':'Alumil M12000 Premier sliding','ALUMILM14600':'Alumil M14600','ALUMILM900':'Alumil M900','ALUMILM9200':'Alumil M9200','ALUMILM940':'Alumil M940','ALUMILM9400':'Alumil M9400',
 'EGYMASE105':'Egymas E105','EGYMASE777':'Egymas E777','EGYMASE37':'Egymas E37','EGYMASE47':'Egymas E47','SAMBA40':'Samba 40','ROCK60':'Rock 60','TENDU120':'Tendu 120',
 'PS4800':'P.S Mini hinged','PS4800WORKSHOP':'P.S Mini hinged','PSMINIHINGED':'P.S Mini hinged','PS5600':'P.S Big hinged',
 'ACASIA42':'Acacia 42','ACASIA50':'Acacia 50','MERITS60':'Merit S60 / S80','MIRITS60':'Merit S60 / S80'
}));
const exactSystems=new Map(approvedCatalogue.systems.map(s=>[key(s.name),s.name]));
for(const s of approvedCatalogue.systems)exactSystems.set(key(catalogueSystemName(s.name)),s.name);
export const canonicalSystem=s=>exactSystems.get(key(s))||aliases.get(key(s))||familyName(String(s||'').trim());
// These compatibility export names now contain catalogue data only.
export const workshopSystems=approvedCatalogue.systems;
export const roles={frames:'frame',sashes:'leaf',wire_sashes:'screen',interlock:'blade',nose:'other',bars:'trim',beads:'bead',glazing_beads:'bead',mullions:'middle',transoms:'fixed',boxes:'subframe',fillers:'fixed',stops:'other'};
export const roleNames={frame:'حلق',leaf:'ضلفة',screen:'ضلفة سلك',blade:'سكينة',trim:'برور',bead:'باكتة',middle:'وسطي',fixed:'ثابت',subframe:'علبة',other:'قطاع إضافي',accessory:'إكسسوار'};
export function englishBrief(text,role){
 if(!/[\u0600-\u06ff]/.test(text||''))return text;
 const names={frame:'Frame',leaf:'Sash',screen:'Flyscreen sash',blade:'Interlock blade',trim:'Perimeter trim',bead:'Glazing bead',middle:'Meeting profile',fixed:'Fixed profile',subframe:'Subframe',other:'Additional profile'};
 const details=[];if(/بدون\s*بار/.test(text))details.push('without trim');else if(/ببار|بار/.test(text))details.push(/بومب|بومبي/.test(text)?'curved trim':'straight trim');
 if(/بسلك|مع سلك/.test(text))details.push('with flyscreen guide');if(/دبل/.test(text))details.push('double glazing');else if(/سنجل|سنكل/.test(text))details.push('single glazing');
 const size=text.match(/([\d.]+)\s*سم/);if(size)details.push(size[1]+' cm');
 return [names[role]||'Profile',...details].join(' · ');
}
// A brief Arabic description is generated only when a source has no Arabic
// caption. The supplier code is never translated or used to infer a formula.
export function arabicBrief(p){
 if(p.ar&&/[\u0600-\u06ff]/.test(p.ar)&&p.ar!=='قطاع كتالوج')return p.ar;
 let label=String(p.label||p.name||'');
 const common=[[/glazing gasket/i,'إجمالي كاوتش الزجاج'],[/horizontal pile/i,'إجمالي الفرش الأفقي'],[/vertical pile/i,'إجمالي الفرش الرأسي'],[/sash glass/i,'زجاج الضلفة'],[/fixed glass/i,'زجاج الثابت'],[/rollers?/i,'عجل الجرار'],[/hinges?/i,'مفصلات'],[/handles?/i,'مقابض'],[/corner cleat/i,'زوايا التجميع']];
 const exact=common.find(([pattern])=>pattern.test(label));if(exact)return exact[1];
 const words=[[/single[- ]glazed/gi,'زجاج مفرد'],[/double[- ]glazed/gi,'زجاج مزدوج'],[/casement/gi,'مفصلي'],[/sliding/gi,'جرار'],[/sash|leaf/gi,'ضلفة'],[/window|door/gi,'فتحة'],[/frame/gi,'حلق'],[/horizontal/gi,'أفقي'],[/vertical/gi,'رأسي'],[/curved/gi,'بومبيه'],[/straight|flat/gi,'عدل'],[/integrated bar/gi,'بار مدمج'],[/without bar/gi,'بدون بار'],[/with bar/gi,'ببار'],[/screen guide/gi,'مجرى سلك'],[/flyscreen|screen/gi,'سلك'],[/interlock/gi,'سكينة'],[/track/gi,'مجرى'],[/perimeter bar/gi,'برور'],[/glazing bead/gi,'باكتة زجاج'],[/fixed/gi,'ثابت'],[/mullion|transom/gi,'قاطع'],[/rounded/gi,'بومبيه'],[/narrow/gi,'ضيق'],[/wide/gi,'عريض'],[/with/gi,'مع'],[/without/gi,'بدون'],[/mm\b/gi,'مم']];
 for(const [pattern,value] of words)label=label.replace(pattern,value);
 // Do not display an untranslated English sentence as the Arabic brief.
 const brief=label.replace(/[A-Za-z][A-Za-z0-9 .'-]*/g,' ').replace(/\s+/g,' ').trim();
 return brief&&/[\u0600-\u06ff]/.test(brief)?brief:(roleNames[p.role||partGroup(p)]||'قطاع ألومنيوم');
}
export const workshopProfiles=consolidateProfiles(approvedCatalogue.profiles.map(p=>{
 const indexed=indexedRoles.find(r=>r.system===p.system&&key(r.code)===key(p.code));
 if(indexed&&!p.role_verified)p={...p,role:indexed.role,roles:[indexed.role],ar:roleNames[indexed.role],role_verified:true,code_verified:true,evidence:[...p.evidence,{...indexed,file:indexed.source,classification:'printed-row'}]};
 const knowledge=profileKnowledge.profiles[p.id]||{},role=p.role_verified?p.role:knowledge.role||p.role;
 const identity=catalogueNames.profiles.find(n=>n.system===p.system&&key(n.code)===key(p.code)),printed=identity?.name||((p.evidence||[]).some(e=>e.classification==='local-caption')&&!p.role_review?p.label:'');
 const catalogue_code=identity?.printed_code||p.code,catalogue_name=printed&&!/Catalogue profile|role not specified/i.test(printed)?printed:'',brief_ar=catalogue_name&&/[\u0600-\u06ff]/.test(catalogue_name)?catalogue_name:knowledge.ar||(!p.role_verified?(roleNames[role]||'قطاع ألومنيوم'):arabicBrief({...p,role,ar:p.ar}));
 return {...p,...knowledge,role,roles:[...new Set([...(p.roles||[]),...(knowledge.roles||[]),role])],role_verified:p.role_verified||!!knowledge.role,
  properties:{...p.properties,...knowledge.properties},label:catalogue_name||catalogue_code,ar:brief_ar,catalogue_name,catalogue_code,brief_ar,brief_en:englishBrief(p.label==='Catalogue profile - role not specified'?'قطاع':p.label,role),catalogue_name_evidence:identity||null,workshop_description:knowledge.ar||'',features:{...p.features,...knowledge.features},reference:false};
}).map(p=>{const checked=geometry.profiles.find(c=>c.system===p.system&&key(c.code)===key(p.code));if(!checked)return p;const proof={kind:'catalogue',file:geometry.source,sha256:geometry.sha256,page:checked.page,method:'visual-section-dimension'},properties={...p.properties,section_height_mm:checked.effective_face_mm,effective_face_mm:p.properties?.effective_face_mm??checked.effective_face_mm};if(checked.weight_per_meter!=null)properties.weight_per_meter=checked.weight_per_meter;return {...p,role:checked.role,roles:[checked.role],role_verified:true,code_verified:true,brief_ar:checked.brief_ar,ar:checked.brief_ar,properties,property_sources:{...p.property_sources,section_height_mm:proof,...(p.properties?.effective_face_mm==null?{effective_face_mm:proof}:{}),...(checked.weight_per_meter!=null?{weight_per_meter:proof}:{})}};}));
export function systemKind(name,category=''){
 const explicit=workshopSystems.find(s=>s.name===canonicalSystem(name));
 if(explicit)return explicit.kind;
 return ({Hinged:'hinged',Sliding:'sliding',Folding:'folding','Curtain Walls':'facade'})[category]||'other';
}
export function publicComponent(p,locale='en'){
 const {source,locator,...item}=p;
 return {...item,system:canonicalSystem(p.system),system_name:catalogueSystemName(p.system),label_en:p.label,label_ar:p.brief_ar||arabicBrief(p),label:p.type==='Profile'?(p.catalogue_name||p.catalogue_code||p.code):locale==='ar'?arabicBrief(p):p.label};
}
