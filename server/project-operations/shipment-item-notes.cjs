const {fail}=require('../certificate-access.cjs');

const rowKey=part=>part.order_item_id?'opening:'+part.order_item_id:'general:'+part.part_id;
const manualKey=row=>row.component_parts?.length?rowKey(row.component_parts[0]):'general:'+row.id;

function validate(input,keys){
  if(input===undefined)return {};
  if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Enter valid shipment item notes');
  const valid=new Set(keys),entries=Object.entries(input);
  for(const [key,value]of entries){
    if(!valid.has(key))fail(400,'Choose an item from this shipment');
    if(value!==null&&typeof value!=='string'||String(value??'').length>2000)fail(400,'Item notes must be text of up to 2000 characters');
  }
  return Object.fromEntries(entries.map(([key,value])=>[key,String(value??'').trim()]));
}

function applyParts(parts,input){
  const notes=validate(input,parts.map(rowKey));
  return parts.map(part=>Object.hasOwn(notes,rowKey(part))?{...part,notes:notes[rowKey(part)]}:part);
}

function applyManualRows(rows,input,previous=[]){
  const notes=validate(input,rows.map(manualKey)),saved=new Map(previous.map(row=>[row.id,row]));
  return rows.map(row=>{
    const note=Object.hasOwn(notes,manualKey(row))?notes[manualKey(row)]:saved.has(row.id)?saved.get(row.id).notes||'':row.notes||'';
    return {...row,notes:note,...(row.component_parts?{component_parts:row.component_parts.map(part=>({...part,notes:note}))}:{})};
  });
}

// Manual rows can refer to different parts of one work-order opening.
function linkedNotes(lines,parts){
  const byId=new Map(parts.map(part=>[part.part_id,part])),notes=new Map();
  for(const line of lines){const part=byId.get(line.part_id);if(!part)continue;const key=rowKey(part);notes.set(key,[...new Set([...(notes.get(key)||[]),line.notes||''])]);}
  return Object.fromEntries([...notes].map(([key,values])=>[key,values.filter(Boolean).join('\n')]));
}

module.exports={rowKey,manualKey,validate,applyParts,applyManualRows,linkedNotes};
