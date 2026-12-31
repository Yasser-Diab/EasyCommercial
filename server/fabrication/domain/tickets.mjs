import {componentAssemblies} from '../summary-components.mjs';
import {partGroup} from './locale.mjs';
import {nonFrameBasis} from './geometry.mjs';
import {describe} from './openings.mjs';

export const ticketKinds=['frame','leaf','subframe'];
export const maxTicketBatch=2400;
const dims=(width,height)=>width>0&&height>0?[width,height]:null;

function partEnvelope(lines){
  const all=(pattern)=>[...new Set(lines.filter(x=>x.first>0&&pattern.test(x.keyName||x.name)).map(x=>x.first))];
  const horizontal=all(/\b(width|horizontal|top|bottom|head|sill|rail)\b/i);
  const vertical=all(/\b(height|vertical|left|right|jamb)\b/i);
  if(horizontal.length===1&&vertical.length===1)return dims(horizontal[0],vertical[0]);
  if(lines.length===1&&lines[0].second>0)return dims(lines[0].first,lines[0].second);
  return null;
}
function leafNumber(value){
  return Number(String(value||'').match(/(?:leaf|sash|ضلفة)\s*(\d+)/i)?.[1])||0;
}
function paneGroup(g){
  const groups=[];
  for(const r of g.lines){
    if(r.excluded||r.type!=='Glazing')continue;
    const type=partGroup(r);
    groups.push({label:r.name,group:type,width:r.first,height:r.second,quantity:r.quantity,
      total:r.total,spec:r.glass_spec||g.opening.glass||'',leaf:leafNumber(r.assembly),tag:g.opening.tag,
      role:r.keyName||r.name,curved:/arch|radius|raked|قوس|دوران/i.test(r.name),assembly:r.assembly});
  }
  return groups;
}

function ticketInventory(result,shipping){
  const o=result.opening;
  if(!o.width||!o.height||!o.quantity||!o.composition.mechanism)return null;
  const grouped={frame:[],leaf:[],subframe:[],fixed:[]};
  for(const l of result.lines){
    if(l.type!=='Profile'||l.excluded)continue;
    const group=partGroup(l);
    if(group in grouped)grouped[group].push(l);
  }
  const openingSize=dims(o.width,o.height);
  const movingFrame=result.calculated?.movingFrame;
  const frameSize=dims(movingFrame?.width,movingFrame?.height)||dims(o.frame?.width,o.frame?.height)||dims(o.inputs?.W4,o.inputs?.H4)||
    (o.verifiedBasis&&result.recipe?.basis&&!nonFrameBasis(result.recipe)?openingSize:null);
  const subframeSize=partEnvelope(grouped.subframe);
  const hasCut=group=>grouped[group].some(part=>part.first>0);
  const leaves=result.recipe&&hasCut('leaf')&&o.composition.mechanism!=='fixed'&&o.composition.mechanism!=='shutter'?o.composition.leaves:0;
  const panes=paneGroup(result).filter(p=>p.group==='leafGlass');
  const each=Array.from({length:leaves},(_,i)=>{
    const number=i+1;
    const exact=grouped.leaf.filter(part=>leafNumber(part.assembly)===number);
    const mixedSizes=grouped.leaf.some(p=>leafNumber(p.assembly));
    const envelope=partEnvelope(exact.length?exact:mixedSizes?[]:grouped.leaf);
    const outside=number===1||number===leaves;
    const known=panes.filter(p=>p.leaf===number||(!p.leaf&&(/outside sash glass/i.test(p.role)&&outside||/middle sash glass/i.test(p.role)&&!outside)))
      .map(p=>p.leaf?p:{...p,quantity:1});
    const shared=panes.filter(p=>!p.leaf&&!/outside sash glass|middle sash glass/i.test(p.role)&&Number.isInteger(p.quantity/leaves)&&p.quantity>=leaves);
    return {envelope,panes:[...known.map(p=>({size:dims(p.width,p.height),count:p.quantity})),
      ...shared.map(p=>({size:dims(p.width,p.height),count:p.quantity/leaves}))].filter(p=>p.size)};
  });
  const leafSets=new Map();
  for(const leaf of each){
    if(!leaf.envelope)continue;
    const key=JSON.stringify([leaf.envelope,leaf.panes]);
    const group=leafSets.get(key)||{size:leaf.envelope,count:0,glass:leaf.panes};
    group.count++;
    leafSets.set(key,group);
  }
  const fixedPanels=[];
  const calculated=result.calculated?.fixedPanels||{};
  for(const side of ['top','bottom','left','right']){
    const measured=calculated[side];
    const sideParts=grouped.fixed.filter(part=>part.assembly===side||new RegExp('^'+side+'\\b','i').test(part.name));
    const size=dims(measured?.width,measured?.height)||partEnvelope(sideParts);
    if(size)fixedPanels.push({side,size,count:1,glass:dims(measured?.glassWidth,measured?.glassHeight)});
  }
  if(!fixedPanels.length&&grouped.fixed.length){
    const size=partEnvelope(grouped.fixed);
    if(size)fixedPanels.push({side:'',size,count:1,glass:null});
  }
  const components={};
  if(shipping)for(const kind of ['blade','screen','fixed']){
    // A divider extrusion is not a fixed panel. Use the panel geometry here.
    const units=kind==='blade'?result.lines.filter(l=>!l.excluded&&l.type==='Profile'&&partGroup(l)==='blade').map(l=>({count:l.quantity,width:l.first}))
      :kind==='fixed'&&!result.layout?.parts?fixedPanels.map(p=>({count:p.count,width:p.size[0],height:p.size[1]}))
      :componentAssemblies(result,kind);
    const members=[];
    for(const a of units){
      if(!(a.width>0)||kind!=='blade'&&!(a.height>0))continue;
      if(!Number.isSafeInteger(a.count)||a.count<1||a.count+members.length>1000)throw Object.assign(new Error('Review shipping component quantities'),{status:422});
      for(let i=0;i<a.count;i++)members.push(kind==='blade'?[a.width]:[a.width,a.height]);
    }
    components[kind]=members;
  }
  return {components,result,openingSize,frameSize,subframeSize,leaves,each,leafSets:[...leafSets.values()],fixedPanels,
    hasFrame:hasCut('frame'),hasSubframe:hasCut('subframe')};
}

const shippingTypes=[...ticketKinds,'screen','fixed','blade'];
const selectedTypes=requested=>requested==='shipping'?shippingTypes:requested==='all'?ticketKinds:ticketKinds.filter(type=>type===requested);
function unitsPerOpening(entry,type) {
  if(type in entry.components)return entry.components[type].length;
  return type==='leaf'?entry.leaves:type==='frame'?Number(entry.hasFrame):Number(entry.hasSubframe);
}

function ticketInventorySummary(snapshot,requested) {
  const types=selectedTypes(requested);
  const inventory=snapshot.results.map(r=>ticketInventory(r,requested==='shipping')).filter(Boolean);
  const totals=Object.fromEntries((requested==='shipping'?shippingTypes:ticketKinds).map(type=>[type,inventory.reduce((sum,entry)=>
    sum+entry.result.opening.quantity*unitsPerOpening(entry,type),0)]));
  const eligible=new Set(inventory.filter(entry=>types.some(type=>unitsPerOpening(entry,type)>0)).map(entry=>entry.result.opening.id));
  const unresolved=snapshot.results.filter(r=>!eligible.has(r.opening.id)&&r.issues?.length).map(r=>({tag:r.opening.tag,id:r.opening.id}));
  return {types,inventory,totals,total:types.reduce((sum,type)=>sum+totals[type],0),unresolved};
}

export function ticketSummary(snapshot,requested='all'){
  const {total,totals,unresolved}=ticketInventorySummary(snapshot,requested);
  return {total,totals,unresolved,maxBatch:maxTicketBatch};
}

function ticketRange(total,{from,to}={}){
  const explicitRange=[from,to].some(value=>value!=null&&value!=='');
  const start=from!=null&&from!==''?Number(from):1;
  const end=to!=null&&to!==''?Number(to):total;
  if(explicitRange&&(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>total)){
    throw Object.assign(new Error('Enter a ticket range within the available labels.'),{code:'invalidTicketRange'});
  }
  return {start,end};
}

// Download all labels without asking the operator to calculate batch ranges.
// Each PDF is bounded, while component sequence numbers retain order totals.
export function ticketBatchRanges(snapshot,requested='all',options={}){
  const {total}=ticketSummary(snapshot,requested);
  const {start,end}=ticketRange(total,options);
  if(!total)return [{}];
  const batches=[];
  for(let from=start;from<=end;from+=maxTicketBatch)batches.push({from,to:Math.min(end,from+maxTicketBatch-1)});
  return batches;
}

export function makeTickets(snapshot,requested='all',{from,to,lang}={}){
  const {types,inventory,totals,total}=ticketInventorySummary(snapshot,requested);
  const {start,end}=ticketRange(total,{from,to});
  if(end-start+1>maxTicketBatch){
    throw Object.assign(new Error('Select a range of up to 2,400 tickets for this batch.'),{code:'ticketBatchTooLarge'});
  }
  const groups={};
  let offset=0;
  for(const type of types){
    const cards=[];
    let preceding=0;
    for(const entry of inventory){
      const {result,openingSize,frameSize,subframeSize,each,leafSets,fixedPanels}=entry;
      const o=result.opening;
      const per=unitsPerOpening(entry,type);
      const count=o.quantity*per;
      const firstTicket=Math.max(0,start-offset-preceding-1);
      const endTicket=Math.min(count,end-offset-preceding);
      const description=lang&&o.composition.mechanism==='sliding'
        ?describe(o,result.recipe||{system:o.selection?.system},lang)
        :result.description;
      for(let index=firstTicket;index<endTicket;index++){
        const seq=preceding+index+1;
        const instance=Math.floor(index/per)+1, n=index%per+1;
        const draft=snapshot.job.status!=='issued';
        const leaf=type==='leaf'?each[n-1]:null;
        const serial=[snapshot.job.reference,'R'+snapshot.rev,type.toUpperCase(),String(seq).padStart(3,'0')].join('-');
        const qr={v:1,id:serial,openingId:o.id,type,sequence:seq,total:totals[type],customer:snapshot.job.customer||'',
          project:snapshot.job.project||'',tag:o.tag||undefined,unit:instance,units:o.quantity,openingMm:openingSize,frameMm:frameSize||undefined,
          leaf:type==='leaf'?n:undefined,leaves:type==='leaf'?per:undefined,leafMm:leaf?.envelope||undefined,
          glass:leaf?.panes?.map(p=>[...p.size,p.count]),subframeMm:type==='subframe'?subframeSize||undefined:undefined,
          ...(type==='frame'?{
            leafSetsMm:leafSets.map(g=>({size:g.size,count:g.count,glass:g.glass.map(p=>[...p.size,p.count])})),
            fixedPanelsMm:fixedPanels.map(p=>({side:p.side,size:p.size,count:p.count,...(p.glass?{glass:p.glass}:{})})),
          }:{}),
          description,draft};
        cards.push({serial,seq,member:entry.components[type]?n:null,memberSize:entry.components[type]?.[n-1],total:totals[type],type,tag:o.tag,unit:instance,units:o.quantity,openingSize,frameSize,
          leafSize:leaf?.envelope,glass:leaf?.panes||[],leaf:type==='leaf'?n:null,leaves:per,subframeSize,leafSets:type==='frame'?leafSets:[],fixedPanels:type==='frame'?fixedPanels:[],description,draft,qr});
      }
      preceding+=count;
    }
    if(cards.length)groups[type]=cards;
    offset+=totals[type];
  }
  return groups;
}

export function glassTakeoff(results){
  const groups=new Map();
  const pending=[];
  for(const r of results){
    const panes=paneGroup(r);
    if(!panes.length&&r.opening.glass)pending.push({label:'Glazing',group:'leafGlass',tag:r.opening.tag});
    for(const p of panes){
      if(!p.width||!p.height||!Number.isSafeInteger(p.total)||p.total<1){pending.push(p);continue;}
      const key=p.spec.trim();
      const group=groups.get(key)||{spec:key,members:[],count:0,area:0,curved:0};
      group.members.push(p);
      group.count+=p.total;
      if(p.curved)group.curved+=p.total;
      else group.area+=p.width*p.height*p.total/1000000;
      groups.set(key,group);
    }
  }
  return {groups:[...groups.values()],pending};
}
