export function availableBars(family,frameCode) {
  if(!frameCode||family?.frames?.find(frame=>frame.code===frameCode)?.integrated)return [];
  return (family?.bars||[]).filter(bar=>!bar.frames||bar.frames.includes(frameCode));
}

export function availableScreens(family,opening) {
  const {frame,leaf}=opening.selection||{};
  const c=opening.composition||{};
  if(c.arch||c.mechanism!=='sliding')return [];
  const fixed=Object.keys(c.fixed||{}).filter(side=>Number(c.fixed[side])>0);
  return (family?.screens||[]).filter(screen=>
    (!screen.frames||screen.frames.includes(frame))&&(!screen.leaf||screen.leaf===leaf)&&
    (!screen.leaves||screen.leaves.includes(Number(c.leaves)))&&
    (screen.fixed==='below'?fixed.length===1&&fixed[0]==='bottom':!fixed.length));
}

export function screenSelection(family,opening,issue) {
  const s=opening.selection||{};
  const explicit=s.screenCount!=null&&s.screenCount!=='';
  const requested=explicit?Number(s.screenCount)>0:s.screen===true||Boolean(s.screenProfile);
  if(!requested)return null;
  const options=availableScreens(family,opening);
  if(!options.length){
    issue('screenRule','No verified screen cut list for this combination');
    return null;
  }
  const option=s.screenProfile?options.find(screen=>screen.code===s.screenProfile):options.length===1?options[0]:null;
  if(!option){
    issue('screenProfile','Choose a screen sash profile supported by the selected frame');
    return null;
  }
  const count=explicit?Number(s.screenCount):option.defaultCount;
  if(!Number.isInteger(count)||count<option.min||count>option.max){
    issue('screenCount','Screen sash quantity is outside the verified schedule');
    return null;
  }
  return {...option,count};
}
