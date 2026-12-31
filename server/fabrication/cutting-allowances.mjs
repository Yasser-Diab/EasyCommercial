import {createRequire} from 'node:module';
import {profileFor} from './domain/profile-links.mjs';
import {partGroup} from './domain/locale.mjs';
const require=createRequire(import.meta.url),{fail,str,encode}=require('../certificate-access.cjs');
const methodKey=v=>String(v||'45/45').replace(/[°\s]/g,'');
export function cuttingDefault(db,system,frame,method='45/45'){const found=db.get('SELECT * FROM ops_fabrication_cut_defaults WHERE system=? AND frame=? AND method=?',[system,frame,methodKey(method)]);return found?JSON.parse(found.data):null;}
export function saveCuttingDefault(db,body,user,profiles){const p=profileFor(profiles,body.system,body.frame),method=methodKey(body.method);if(!p||p.role!=='frame'||!/^\d{1,3}(?:\.\d+)?\/\d{1,3}(?:\.\d+)?$/.test(method))fail(400,'Choose a frame and cut method');const data={system:p.system,frame:p.code,method};for(const k of ['horizontal_mm','vertical_mm']){const n=Number(body[k]);if(!Number.isFinite(n)||n<0||n>2000)fail(400,'Enter valid cutting allowances in mm');data[k]=n;}db.run('INSERT INTO ops_fabrication_cut_defaults(system,frame,method,data,updated_by) VALUES(?,?,?,?,?) ON CONFLICT(system,frame,method) DO UPDATE SET data=excluded.data,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP',[p.system,p.code,method,encode(data),user.id]);require('../project-operations/core.cjs').record(db,user,null,'frame_cutting_default_saved',null,data);return data;}
export function freezeCuttingDefault(db,row,profiles){if(row.cut_allowance_legacy||row.frame_cut_extra_horizontal_mm!=null||row.frame_cut_extra_vertical_mm!=null)return row;const p=profileFor(profiles,row.system,row.frame),method=row.design?.frame_joint==='butt'?'90/90':row.frame_cut_method||'45/45',d=p&&cuttingDefault(db,p.system,p.code,method);return d?{...row,frame_cut_method:method,frame_cut_extra_horizontal_mm:d.horizontal_mm,frame_cut_extra_vertical_mm:d.vertical_mm}:row;}
export function applyFrameCuts(result,row){
 result.frame_cutting={horizontal_mm:null,vertical_mm:null};
 for(const p of result.lines||[]){if(p.excluded||p.type!=='Profile'||partGroup(p)!=='frame')continue;const horizontal=/horizontal|width|rail|head/i.test(p.keyName||p.name||''),vertical=/vertical|height|jamb|stile/i.test(p.keyName||p.name||'');if(!horizontal&&!vertical)continue;const axis=horizontal?'horizontal':'vertical',assembly=result.opening.design?Number(p.first):horizontal?Number(result.opening.width):Number(result.opening.height),extra=methodKey(p.angle)===methodKey(row.frame_cut_method|| (result.opening.design?.frame_joint==='butt'?'90/90':'45/45'))?row['frame_cut_extra_'+axis+'_mm']:null;p.assembly_first=assembly;
  if(extra!=null&&extra!==''){const n=Number(extra);if(!Number.isFinite(n)||n<0||n>2000){result.issues.push('Enter a valid frame cutting allowance');continue;}p.first=assembly+n;if(p.totalLength!=null)p.totalLength=p.first*p.total;}
  result.frame_cutting[axis+'_mm']=Math.max(0,p.first-assembly);
 }
 return result;
}
