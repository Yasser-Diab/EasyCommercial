import {leafOperation} from './leaf-operation.mjs';
// The workbook is a calculation source. Its detail identifier stays internal;
// operators enter the same independent choices as on the original input sheet.
export function chooseWorkshopDetail(rows,row,frame={}){
 frame ||= {};
 if(!row.system||row.design||row.recipe_override||row.recipe_id&&!row.auto_recipe)return null;
 const mode=leafOperation(row),fixed=['top','bottom','left','right'].filter(side=>Number(row['fixed_'+side])>0);
 if(Number(row.arch)>0||fixed.some(side=>['left','right'].includes(side)))return null;
 const kind=row.mechanism==='fixed'?'FIXED':mode.tilt?'TILT':({door:'DOOR',balcony:'BALCONY'})[row.opening_type]||'WINDOW';
 const candidates=rows.filter(p=>p.system===row.system&&p.mechanism===row.mechanism&&p.leaves===Number(row.leaves));
 if(fixed.length===1&&!mode.tilt){const side=fixed[0].toUpperCase(),match=candidates.find(p=>p.id.includes('-FIX-'+side+'-')&&p.id.endsWith('-E'));return match?{...match,inputs:{...row.inputs,J:Number(row['fixed_'+fixed[0]])}}:null;}
 if(fixed.length)return null;
 const suffix=row.trim_style==='alternate'?'R':row.trim_style==='curved'?'P':row.trim_style==='plain'?'N':frame.features?.integrated_bar?'P':'N';
 if(row.mechanism==='sliding')return candidates.find(p=>!p.hasFixed&&!p.arch&&p.id.endsWith(frame.features?.integrated_bar?'-I':'-S'))||null;
 return candidates.find(p=>p.id.includes('-'+kind+'-')&&p.id.endsWith('-'+suffix))||null;
}
