// Storage keys remain stable for issued orders. Presentation keeps supplier
// names and codes intact and treats a translated role as a separate brief.
export const systemCatalogueNames={'Sonata hinged':'Sonata 45','P.S Mini hinged':'PS 4800','P.S Big hinged':'PS 5600','P.S. Mini / 6600':'PS 6600','P.S. Big / 9600':'PS 9600','JUMBO':'Jumbo 100','TANGO':'Tango 60','Kito 20 flyscreen':'Kito 20','Alumil M7000 BARCODE':'SMARTIA BARCODE M7000-CLADDING'};
export const catalogueSystemName=name=>systemCatalogueNames[name]||name||'';
export const systemCollection=name=>/shared profiles|fire-rated systems|\/ M4|P100 \/ P200|AC50 \/ AC52/.test(name||'');
const expression=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export const presentSystemNames=html=>Object.entries(systemCatalogueNames).reduce((text,[key,name])=>text.replace(new RegExp('(?<=>)'+expression(key)+'(?=\\s*(?:<|·|—|$))','g'),name),html);
export function profileChoiceLabel(profile,locale='en'){
 const name=profile.catalogue_name||profile.label||'',brief=locale==='ar'?profile.brief_ar||profile.ar||'':profile.brief_en||'';
 return [profile.catalogue_code||profile.code,name&&name!==(profile.catalogue_code||profile.code)?name:'',brief&&brief!==name?brief:''].filter(Boolean).join(' · ');
}
