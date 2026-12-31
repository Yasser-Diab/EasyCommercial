// This layer only sums already-valued measures and signed movements.
const {toMinor}=require('../certificate-valuation.cjs');
const periods=['previous','current','cumulative'];
const key=s=>JSON.stringify([s.id,s.name,Number(s.percent)]);
const total=(items,field)=>periods.includes(field)?
  items.reduce((n,x)=>n+toMinor(x[field]),0)/100:Number(items.reduce((n,x)=>n+x[field],0).toFixed(10));
function collect(group){
  const buckets=new Map();
  for(const line of group)for(const s of line.stage_results||[]){
    if(!buckets.has(key(s)))buckets.set(key(s),[]);
    buckets.get(key(s)).push(s);
  }
  return Array.from(buckets.values(),items=>{
    const row={...items[0]};
    for(const p of periods)for(const suffix of ['','_qty','_measured'])row[p+suffix]=total(items,p+suffix);
    return row;
  });
}


// Both renderers consume this matrix. Coordinates refer to physical data
// columns, so a stage pair always moves and repeats as a single group.
function headerRows(cols,options){
  if(!cols.some(col=>col.stageGroup))return null;
  const name=options.names||(!options.weights&&!options.labels);
  const depth=Number(name)+Number(options.weights)+Number(options.labels);
  const rows=Array.from({length:depth},()=>[]);
  for(let i=0;i<cols.length;){
    const col=cols[i],g=col.stageGroup;
    if(!g){
      rows[0].push({start:i,span:1,depth,label:col.label,align:col.align});
      i++;
      continue;
    }
    let span=1;
    while(cols[i+span]?.stageGroup===g)span++;
    let y=0;
    if(name)rows[y++].push({start:i,span,label:g.name});
    if(options.weights){
      if(span===2&&options.rate){
        rows[y].push({start:i,span:1,label:g.rate});
        rows[y].push({start:i+1,span:1,label:g.percent,percent:g.weight});
      }else rows[y].push({start:i,span,label:g.percent,percent:g.weight});
      y++;
    }
    if(options.labels)for(let j=i;j<i+span;j++)rows[y].push({start:j,span:1,label:cols[j].label});
    i+=span;
  }
  return rows;
}
function tables(base,kind,{c,flags,tr,title,fmt,setup,currency}){
  const {cols,rows}=base;
  const lines=rows.filter(row=>row.values?.stage_results).map(row=>row.values);
  if(!lines.length||!flags.stages||c.columns[kind].stage?.hidden)return [base];
  const cover=kind==='cover',detail=kind==='detail';
  const period=cover||detail?'cumulative':c.stagePeriod;
  const totals=collect(lines),custom=new Map(c.stageColumns.map((x,i)=>[x.id,{...x,i}]));
  const order=s=>custom.get(s.id)?.i??Infinity;
  const active=new Set();
  if(!c.zeroStages)for(const row of lines)for(const s of row.stage_results)if(s[period+'_qty']||s[period])active.add(key(s));
  const stages=totals.filter(s=>!custom.get(s.id)?.hidden&&(c.zeroStages||active.has(key(s))))
    .sort((a,b)=>order(a)-order(b));
  if(!stages.length)return [base];
  const stageLabel=s=>s.name+' · '+fmt(s.percent,12)+'%';
  const h=c.stageHeader;
  // A physical count drives entry. Printed stages use the line's priced
  // measurement. Only put a unit in the heading when it fits every row.
  const unitOf=row=>row.unit||(row.mode==='lump'?tr('مقطوعية','Lump sum'):'');
  const units=new Set(lines.map(unitOf));
  const singleUnit=units.size===1;
  const sharedUnit=singleUnit?unitOf(lines[0]):'';
  const unitHeading=h.units&&h.labels&&!h.qtyText&&sharedUnit;
  const inlineUnit=h.units&&!unitHeading;
  const modeLabel={count:h.countText||tr('العدد','Count'),measured:unitHeading||h.qtyText||tr('الكمية','Qty.'),value:h.valueText||tr('القيمة','Value')};
  const label=tr(...({previous:['السابق','Previous'],current:['الحالي','Current'],cumulative:['التراكمي','To date']})[period]);
  const choice=cover?c.coverStageDisplay:detail?c.detailStageDisplay:c.stageDisplay;
  const groups=stages.map((s,i)=>{
    const mode=kind==='summary'?custom.get(s.id)?.display||choice:choice;
    const measures=mode==='both'?['measured','value']:mode==='countValue'?['count','value']:[mode];
    const stageGroup={name:s.name,percent:fmt(s.percent,12)+'%',weight:Number(s.percent),rate:h.rateText||tr('النسبة','Rate')};
    return measures.map(m=>({key:'paidStage'+i+'_'+m,id:key(s),mode:m,stageGroup,
      kind:m==='value'?'money':'number',label:modeLabel[m],inlineUnit:m==='measured'&&inlineUnit,
      weight:m==='value'||(m==='measured'&&inlineUnit)?16:11,align:'center'}));
  });
  const dynamic=groups.flat();
  const field=mode=>period+(mode==='count'?'_qty':mode==='measured'?'_measured':'');
  for(const row of lines){
    if(inlineUnit)row.stageUnit=unitOf(row);
    const lookup=new Map(row.stage_results.map(s=>[key(s),s]));
    for(const col of dynamic){
      const s=lookup.get(col.id);
      if(!s||(!c.zeroStages&&!s[period+'_qty']&&!s[period]))continue;
      row[col.key]=s[field(col.mode)];
    }
  }
  const totalRow=rows.find(r=>r.style==='total');
  if(totalRow&&inlineUnit&&singleUnit)totalRow.values.stageUnit=sharedUnit;
  if(totalRow)for(const [i,group] of groups.entries())for(const col of group){
    if(col.mode==='value'||singleUnit)totalRow.values[col.key]=stages[i][field(col.mode)];
  }
  const room=setup.width-setup.margins.left-setup.margins.right;
  const limit=Math.max(5,Math.floor(room/(detail?14:cover?19:16)));
  const result=[];
  const place=block=>result.push({...block,headerRows:headerRows(block.cols,h),
    stagePeriod:h.period?tr('مراحل الدفع','Payment stages')+' · '+label:''});
  if(cols.length+dynamic.length<=limit){
    const next=cols.slice(),at=next.findIndex(x=>['previous_progress','current_progress','cumulative_progress','current','previous'].includes(x.key));
    next.splice(at<0?next.length:at,0,...dynamic);
    place({...base,cols:next});
  }else{
    const identity=cols.filter(x=>['work_type','work_item','description','quantity','billed_quantity','building_unit','floor_apartment','unit'].includes(x.key)).slice(0,3);
    const serial={key:'stageRow',kind:'number',label:'#',weight:6,align:'center'};
    let n=0;
    for(const row of rows)if(!row.style)row.values.stageRow=++n;
    result.push({...base,cols:[serial,...cols]});
    for(let i=0;i<groups.length;){
      const start=i,band=[serial,...identity];
      do{band.push(...groups[i++]);}while(i<groups.length&&band.length+groups[i].length<=limit);
      place({title:tr('مراحل الدفع','Payment stages')+' · '+(start+1)+'–'+i,
        cols:band,rows:rows.filter(r=>!r.style||r.style==='group'||r.style==='total')});
    }
  }
  if(cover&&c.showStageNotes)for(const s of stages)if(s.note)result.push({note:stageLabel(s)+' — '+s.note});
  if(kind==='summary'&&c.stageHistory){
    const columns=[{key:'label',label:tr('مرحلة الدفع','Payment stage'),align:'start',weight:25}];
    for(const p of periods){
      const stageGroup={name:title(p)};
      columns.push({key:p+(c.stageHistoryCount?'_qty':'_measured'),stageGroup,
        label:c.stageHistoryCount?modeLabel.count:modeLabel.measured,inlineUnit:!c.stageHistoryCount&&inlineUnit,
        kind:'number',align:'center',weight:10},
        {key:p,stageGroup,label:currency,kind:'money',align:'center',weight:16});
    }
    const history=[];
    for(const unit of units){
      const byStage=new Map(collect(lines.filter(r=>unitOf(r)===unit)).map(s=>[key(s),s]));
      for(const s of stages){
        const row=byStage.get(key(s));
        if(row)history.push({values:{...row,stageUnit:unit,label:stageLabel(s)+(!singleUnit&&unit&&(c.stageHistoryCount||!inlineUnit)?' · '+unit:'')}});
      }
    }
    result.push({cols:columns,headerRows:headerRows(columns,{names:true,weights:false,labels:h.labels}),
      title:tr('حركة مراحل الدفع','Stage movements'),rows:history});
  }
  return result;
}
module.exports={tables,collect};
