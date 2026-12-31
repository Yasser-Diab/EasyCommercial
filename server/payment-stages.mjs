import {SCALE, decimal, numeric, divide, money, moneyMinorBig, toMinor, present, multiply, quantityAt, UNIT_FACTORS} from './certificate-math.mjs';

const hundred=100n*SCALE;
const text=(value,limit)=>String(value??'').trim().slice(0,limit);
const exact=v=>/^[+]?\d*(?:[.٫]\d{0,12})?$/u.test(String(v).trim().replace(/[٠-٩۰-۹]/g,'0'))?decimal(v):null;
export function checkPlan(raw) {
  const ids=new Set(),names=new Set(),errors=[];
  const enabled=raw?.enabled===true;
  const rows=Array.isArray(raw?.stages)?raw.stages:[];
  let total=0n;
  const stages=rows.map((row,i)=>{
    const id=text(row?.id,100),name=text(row?.name,100),percent=exact(row?.percent);
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||ids.has(id)||!name||names.has(name.toLowerCase())||!percent||percent<0n||percent>hundred)
      errors.push('Stage '+(i+1)+' needs a unique ID, name and a positive weight up to 100%');
    ids.add(id);names.add(name.toLowerCase());
    total+=percent||0n;
    const weight=percent?String(percent/SCALE)+'.'+String(percent%SCALE).padStart(12,'0'):'';
    return {id,name,percent:weight.replace(/\.?0+$/,''),note:text(row?.note,600)};
  });
  if(enabled&&total!==hundred)errors.push('Payment stage weights must total exactly 100%');
  return {plan:{enabled,sequential:raw?.sequential!==false,entry:raw?.entry==='quantity'?'quantity':'auto',stages},total:numeric(total),errors};
}

export function carryStages(before) {
  if(!before?.stage_results)return {};
  return {stage_movement:null,stage_results:before.stage_results.map(s=>({...s,
    previous_qty:s.cumulative_qty,current_qty:0,previous_measured:s.cumulative_measured,current_measured:0,
    previous:s.cumulative,current:0}))};
}

// Each entered quantity is a target to date for ONE measured line. Never apply
// its count to the average price or area of a group of dissimilar openings.
export function valueStages(line, before, plan, billed, full, correction, complain) {
  const isDirect=line.mode==='direct';
  const raw=isDirect?line.quantity:line.mode==='lump'?1:present(line.count)?line.count:line.mode==='count'?line.quantity:1;
  const count=exact(raw);
  if(!count||count<0n||(!isDirect&&count%SCALE!==0n))
    complain(isDirect?'quantity':'count','Enter a positive total quantity and whole counts for individual pieces');
  const capacity=count>0n?count:SCALE;
  const basis=line.mode==='lump'?SCALE:billed??0n;
  const prior=new Map((before?.stage_results||[]).map(s=>[s.id,s]));
  const hadClaims=Array.from(prior.values()).some(s=>s.cumulative_qty>0);
  if(!prior.size&&before&&(before.cumulative||before.cumulative_progress))
    complain('identity','This item already has a direct claim. Continue with the original calculation mode.');
  if(hadClaims){
    if(plan.stages.length!==prior.size||plan.stages.some(s=>decimal(s.percent)!==decimal(prior.get(s.id)?.percent)))
      complain('identity','Restore the original stage IDs and weights for this certified item.');
    if(!correction&&(before.mode!==line.mode||before.stage_capacity!==numeric(capacity)||
      before.stage_basis!==numeric(basis)||before.stage_full!==numeric(full)||before.unit&&isDirect&&line.unit!==before.unit))
      complain('identity','Changing certified measurements or rates requires an authorized correction.');
  }
  const divisor=capacity*hundred, minorDivisor=divisor*(SCALE/100n);
  let previousLimit=capacity,weighted=0n,previousWeight=0n;
  const entries=plan.stages.map((stage,index)=>{
    const old=prior.get(stage.id),previous=decimal(old?.cumulative_qty)||0n;
    const value=line.stage_quantities?.[stage.id];
    const q=present(value)?exact(value):0n;
    const warn=message=>complain('stageInput_'+stage.id,stage.name+' · '+message);
    if(q===null||q<0n||q>capacity||(!isDirect&&q%SCALE!==0n))warn('Enter a valid completed quantity within the available total');
    const done=q>0n&&q<=capacity?q:0n;
    if(plan.sequential&&done>previousLimit)warn('Completed quantity exceeds the preceding stage');
    previousLimit=done;
    if(!correction&&done<previous)warn('Use an authorized correction to reduce certified quantities');
    const share=decimal(stage.percent)||0n;
    weighted+=share*done;
    previousWeight+=(decimal(old?.percent)||0n)*previous;
    const amount=full*share*done;
    const measured=numeric(divide(basis*done,capacity));
    const sameBasis=old&&before.stage_full===numeric(full)&&before.stage_capacity===numeric(capacity)&&
      before.stage_basis===numeric(basis)&&decimal(old.percent)===share;
    const locked=sameBasis&&done===previous;
    const floor=sameBasis&&done>=previous?BigInt(toMinor(old.cumulative)||0):0n;
    const base=amount/minorDivisor;
    return {index,locked,amount,floor,cents:locked||base<floor?floor:base,
      row:{...stage,previous_qty:numeric(previous),current_qty:numeric(done-previous),cumulative_qty:numeric(done),
      previous_measured:old?.cumulative_measured||0,current_measured:numeric((decimal(measured)||0n)-(decimal(old?.cumulative_measured)||0n)),
      cumulative_measured:measured,previous:old?.cumulative||0}};
  });
  // Settle the line once. Preserve unchanged penny allocations and avoid
  // reversing a stage when its quantity increased. An authorized reduction
  // can exhaust all changed stages, requiring a penny to move on another.
  const target=divide(full*weighted,minorDivisor);
  const difference=()=>target-entries.reduce((s,e)=>s+e.cents,0n);
  const priority=(a,b)=>Number(b.amount%minorDivisor-a.amount%minorDivisor)||a.index-b.index;
  const changed=entries.filter(e=>!e.locked&&e.amount>0n).sort(priority);
  let residual=difference();
  if(residual<0n)changed.reverse();
  // Valid rounding deltas cannot exceed the number of stages. Bound the
  // allocation even while previewing invalid changes to the measured basis.
  while(residual!==0n&&residual<=entries.length&&residual>=-entries.length){
    const start=residual;
    for(const e of changed){
      if(residual===0n)break;
      const step=residual>0n?1n:-1n;
      if(e.cents+step>=e.floor){e.cents+=step;residual-=step;}
    }
    if(start===residual)break;
  }
  if(residual!==0n&&correction&&target>=0n){
    for(const e of entries)e.cents=e.amount/minorDivisor;
    residual=difference();
    for(const e of [...entries].sort(priority))if(residual>0n){e.cents++;residual--;}
  }
  if(residual!==0n)complain('rate','Review the stage amounts and previous certificate before approval');
  const results=entries.map(({row,cents})=>({...row,cumulative:money(cents),current:money(cents-BigInt(toMinor(row.previous)||0))}));
  const adjusted=BigInt(toMinor(before?.stage_adjustment)||0);
  if(target+adjusted<0n||target+adjusted>moneyMinorBig(full))
    complain('progress','The claim including adjustments must stay within the contractual value');
  return {gross:divide(full*weighted,divisor)+adjusted*(SCALE/100n),settled:target+adjusted,
    completion:divide(weighted,capacity),previousProgress:before?.cumulative_progress??numeric(divide(previousWeight,capacity)),
    data:{stage_results:results,stage_capacity:numeric(capacity),stage_basis:numeric(basis),stage_full:numeric(full),
      stage_adjustment:money(adjusted)}};
}

// Draft preview uses the same fixed point units and rounding as the server.
// Approval always revalues from the authoritative profile and prior certificate.
export function previewStages(row,settings,plan) {
  const mode=row.mode,each=decimal(row.count)??SCALE;
  let basis=decimal(row.quantity);
  if(mode==='area'||mode==='linear'){
    const factor=UNIT_FACTORS[row.dimension_unit]||0n;
    const w=multiply(decimal(row.width)||0n,factor);
    const area=mode==='area'?multiply(w,multiply(decimal(row.height)||0n,factor)):w;
    const min=mode==='area'?decimal(settings.minimum_area)||0n:0n;
    basis=decimal(row.override_quantity)??multiply(area<min?min:area,each);
  }
  if(mode==='count')basis=decimal(row.count)??basis;
  const billed=quantityAt(basis||0n,mode==='count'?settings.count_precision??0:settings.quantity_precision??4);
  const full=mode==='lump'?decimal(row.agreed_amount)||0n:multiply(billed,decimal(row.rate)||0n);
  const previous=row.stage_results?.map(s=>({...s,cumulative:s.previous,cumulative_qty:s.previous_qty,cumulative_measured:s.previous_measured}));
  const before={...row,stage_results:previous,cumulative:row.previous,cumulative_progress:row.previous_progress};
  const quantities=Object.fromEntries(plan.stages.map(s=>[s.id,row['stageInput_'+s.id]??'']));
  const result=valueStages({...row,stage_quantities:quantities},before,plan,billed,full,true,()=>{});
  const progress=numeric(result.completion);
  return {...row,cumulative:money(result.settled),current:money(result.settled-BigInt(toMinor(row.previous)||0)),
    cumulative_progress:progress,current_progress:progress-(row.previous_progress||0),stage_results:result.data.stage_results};
}
