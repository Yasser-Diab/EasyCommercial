export const leafOperations=[['casement','مفصلي جانبي','Side hung / casement'],['tilt','قلاب','Tilt'],['tilt-turn','فتح وقلب','Tilt and turn'],['tilt-before-turn','قلب ثم فتح','Tilt before turn']];
export const tiltMechanisms=[['45','قلاب 45°','45° mechanism'],['90','قلاب 90°','90° mechanism'],['arm-1','ذراع قلاب مرحلة واحدة','One-stage tilt arm'],['arm-2','ذراع قلاب مرحلتين','Two-stage tilt arm']];
export function leafOperation(value={}){
 const kind=value.kind||value.mechanism;
 const operation=kind==='tilt'?'tilt':kind==='hinged'?(value.leaf_operation||'casement'):kind;
 const tilt=operation==='tilt',arm=tilt&&['arm-1','arm-2'].includes(value.tilt_mechanism);
 return {operation,tilt,arm,hinges:tilt?arm:['casement','tilt-turn','tilt-before-turn','pivot'].includes(operation),handing:['casement','tilt-turn','tilt-before-turn','pivot'].includes(operation),tilt_direction:value.tilt_direction||'',tilt_mechanism:value.tilt_mechanism||''};
}
export function cleanLeafOperation(value={}){
 const next={...value},mode=leafOperation(value);
 if(value.leaf_operation&&!leafOperations.some(([id])=>id===value.leaf_operation))throw new Error('Choose a supported leaf operation');
 if(value.tilt_direction&&!['up','down'].includes(value.tilt_direction))throw new Error('Tilt direction must be up or down');
 if(value.tilt_mechanism&&!tiltMechanisms.some(([id])=>id===value.tilt_mechanism))throw new Error('Choose a supported tilt mechanism');
 if(mode.tilt){next.leaf_operation='tilt';delete next.hinge;delete next.swing;delete next.active;delete next.handing;}
 if(!['hinged','tilt'].includes(value.kind||value.mechanism)){delete next.leaf_operation;delete next.tilt_direction;delete next.tilt_mechanism;}
 return next;
}
export function leafOperationIssues(value={}){
 const mode=leafOperation(value),issues=[];
 if(mode.tilt&&!mode.tilt_direction)issues.push('Choose the tilt direction: up or down');
 if(mode.tilt&&!mode.tilt_mechanism)issues.push('Choose the tilt mechanism: 45°, 90°, one-stage arm or two-stage arm');
 return issues;
}
export function leafOperationDescription(value,locale='en'){
 const mode=leafOperation(value),t=(ar,en)=>locale==='ar'?ar:en,operation=leafOperations.find(([id])=>id===mode.operation);
 const result=[operation?t(operation[1],operation[2]):mode.operation];
 if(mode.tilt){const hardware=tiltMechanisms.find(([id])=>id===mode.tilt_mechanism);if(hardware)result.push(t(hardware[1],hardware[2]));if(mode.tilt_direction)result.push(t(mode.tilt_direction==='up'?'لأعلى':'لأسفل',mode.tilt_direction));}
 return result.filter(Boolean).join(' · ');
}
export const hingeHardware=part=>part.hardware_role==='hinge'||/\bhinges?\b|مفصل[اةات]*/i.test(part.name||part.label||'');
export function applyLeafOperation(result,value){
 const operations=value.design?[...new Map(result.lines.filter(p=>p.operating&&p.group==='leaf').map(p=>[JSON.stringify(operationFields(p.operating)),p.operating])).values()]:[];
 const mode=leafOperation(operations.length===1?operations[0]:value);if(!value.design)result.issues.push(...leafOperationIssues(value));
 result.opening.composition={...result.opening.composition,leaf_operation:mode.operation,...(mode.tilt?{tilt_direction:mode.tilt_direction,tilt_mechanism:mode.tilt_mechanism,hinges_required:mode.hinges}:{})};
 for(const part of result.lines){const selected=part.operating?leafOperation(part.operating):mode;if(selected.tilt&&!selected.hinges&&part.type==='Accessory'&&hingeHardware(part)){part.excluded=true;part.exclusion_reason='The selected 45° / 90° tilt mechanism does not require separate hinges';}}
 const needsHinges=operations.some(op=>leafOperation(op).arm)||!value.design&&mode.arm;
 if(needsHinges&&!result.lines.some(part=>part.type==='Accessory'&&!part.excluded&&hingeHardware(part)&&Number(part.total)>0))result.issues.push('Choose the hinges required by the selected tilt arm');
 return result;
}
export const operationFields=value=>Object.fromEntries(['kind','mechanism','leaf_operation','tilt_direction','tilt_mechanism','hinge','swing'].filter(key=>value[key]!=null).map(key=>[key,value[key]]));
