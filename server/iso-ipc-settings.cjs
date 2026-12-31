const {str,fail,date}=require('./certificate-access.cjs');
const scale=1000000000000n;
const canonical=value=>{const fraction=String(value%scale).padStart(12,'0').replace(/0+$/,'');return String(value/scale)+(fraction?'.'+fraction:'');};
const moneyFields=['contract_value','vo_total','additional_vo_total','revised_contract_value','swi_value'];
const textFields=['owner_name','consultant_name','contractor_name','contract_duration','extension_duration','letter_recipient','letter_intro','cover_notes','distribution'];
function clean(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Enter valid ISO-IPC settings');const result={};
 for(const key of moneyFields){if(input[key]==null||input[key]==='')continue;const value=require('./certificate-valuation.cjs').decimal(input[key]);if(value===null||value<0n)fail(400,'Enter a valid non-negative contract amount');result[key]=canonical(value);}
 if(input.delivery_percent!=null&&input.delivery_percent!==''){const n=require('./certificate-valuation.cjs').decimal(input.delivery_percent);if(n===null||n<0n||n>100n*scale)fail(400,'Delivered-work percentage must be from 0 to 100');result.delivery_percent=canonical(n);}
 for(const key of textFields)if(input[key])result[key]=str(input[key],key==='distribution'||key.endsWith('notes')?5000:2000);
 for(const key of ['start_date','contract_end','revised_end'])if(input[key])result[key]=date(input[key]);
 result.logos={};for(const role of ['customer','project','consultant','contractor']){const value=input.logos?.[role];if(!value?.data_uri)continue;const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(value.data_uri);if(!match||match[2].length>7000000)fail(400,'Choose PNG, JPEG or WebP logos up to 5 MB');result.logos[role]={name:str(value.name,200),data_uri:value.data_uri};}
 if(Array.isArray(input.signatures))result.signatures=input.signatures.slice(0,40).map(p=>({name:str(p.name,200),title:str(p.title,200),side:['contractor','consultant','owner','finance'].includes(p.side)?p.side:'contractor'})).filter(p=>p.name||p.title);
 return result;
}
module.exports={clean,moneyFields,textFields};
