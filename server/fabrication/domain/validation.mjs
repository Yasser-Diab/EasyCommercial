const fieldsByCode={
  profileSelection:'frame',frameLeafBasis:'frame',frameLeafFit:'frame',barSelection:'bar',barCompatibility:'bar',
  barAllowance:'bar',archedBar:'arch',archedHead:'arch',archSpringLine:'arch',separateTrackCuts:'frame',
  screen:'screenProfile',screenRule:'screenProfile',screenProfile:'screenProfile',screenCount:'screenCount',
  unsupportedCombination:'system',roller:'details',glazingThickness:'glass',glazingThicknessMismatch:'glass',
  fixedLayout:'fixed',fixedProfile:'fixed',fixedDeduction:'fixed',subframeProfile:'subframe',bladeSelection:'blade',bladeQuantity:'blade',
};
const fieldsByMessage=[
  [/missing.*(spring|arch)|springline|arch rise/i,'arch'],
  [/opening tag|tags must be unique/i,'tag'],
  [/width, height and opening quantity/i,'width'],
  [/leaf count/i,'leaves'],
  [/composition|mechanism|system and recipe|no verified calculation/i,'system'],
  [/frame and leaf|frame and sash/i,'frame'],
  [/glazing thickness|glass thickness/i,'glass'],
  [/screen/i,'screenProfile'],
  [/perimeter bar|separate bar/i,'bar'],
  [/fixed panel/i,'fixed'],
  [/handing|hinge and swing|direction differs/i,'direction'],
];

export function openingDiagnostics(result, configuration=[]){
  const {opening,lines,issues}=result;
  const toRecord=(message,code,field,part)=>({openingId:opening.id,tag:opening.tag,code,field,message,...(part?{part}:{} )});
  const fallbackField=message=>{
    if(message==='Enter width, height and opening quantity')return !opening.width?'width':!opening.height?'height':'quantity';
    return fieldsByMessage.find(([pattern])=>pattern.test(message))?.[1]||'details';
  };
  const parts=new Map(lines.filter(x=>x.issues?.length).map(x=>[x.name+' · '+x.issues.join(', '),x]));
  const configByMessage=new Map(configuration.map(({code,message})=>[message,code]));
  return issues.flatMap(message=>{
    const part=parts.get(message);
    if(part)return part.issues.map(issue=>toRecord(issue,'part','details',
      {key:part.key,name:part.name,nameAr:part.nameAr,nameEn:part.nameEn,type:part.type,code:part.code,group:part.group}));
    const code=configByMessage.get(message)||'opening';
    return [toRecord(message,code,fieldsByCode[code]||fallbackField(message))];
  });
}

export function drawingDiagnostics(result){
  return (result.drawingViews?.inside?.warnings||[]).map(message=>({openingId:result.opening.id,tag:result.opening.tag,
    field:/arch/i.test(message)?'arch':'details',code:'drawing',message}));
}
