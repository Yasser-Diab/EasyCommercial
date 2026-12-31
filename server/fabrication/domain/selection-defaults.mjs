// Defaults are actual catalogue choices. Selecting a system is an explicit
// manufacturing choice; invoice imports do not call this module.
export function defaultProfiles(family,leaves=2){
  const frame=family?.frames?.find(p=>!p.catalogueOnly&&!p.rail&&(!p.leaves||p.leaves.includes(leaves)));
  const leaf=family?.leaves?.find(p=>!p.catalogueOnly);
  return {frame:frame?.code||'',leaf:leaf?.code||'',sides:frame?.integrated?['top','bottom','left','right']:[]};
}
export function dependentSelection(family,pick,delta){
  const next={...pick,...delta};
  if(!next.frame&&delta.sides?.length){
    const defaults=defaultProfiles(family);
    next.frame=defaults.frame;next.leaf ||=defaults.leaf;
  }
  const frame=family?.frames?.find(p=>p.code===next.frame);
  if(!frame)return next;
  if(frame.integrated){next.bar='';return next;}
  const bars=(family.bars||[]).filter(p=>!p.frames||p.frames.includes(frame.code));
  if(next.sides?.length&&!bars.some(p=>p.code===next.bar)){
    next.bar=bars[0]?.code||'';next.barRise=null;next.barAllowance=null;
  }
  return next;
}

export function prepareDraftForEntry(job,guided){
  if(job.status==='issued')return job;
  let changed=false;
  const openings=job.openings.map(row=>{
    const pick=row.selection,family=guided[pick?.system];
    if(!family||!pick)return row;
    const frame=family.frames?.find(p=>p.code===pick.frame);
    const needsPair=!pick.frame||!pick.leaf;
    const needsBar=!pick.bar&&pick.sides?.length&&!frame?.integrated;
    if(!needsPair&&!needsBar)return row;
    const defaults=defaultProfiles(family,Number(row.composition?.leaves)||2);
    const selection=dependentSelection(family,pick,{frame:pick.frame||defaults.frame,leaf:pick.leaf||defaults.leaf});
    if(JSON.stringify(selection)===JSON.stringify(pick))return row;
    changed=true;return {...row,selection,shopReview:''};
  });
  return changed?{...job,openings}:job;
}
