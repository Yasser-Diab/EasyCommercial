export function stockSettings(input={}){
  const take=(text,base,limit,zero=false)=>{
    const n=text==null||text===''?base:Number(text);
    if(!Number.isFinite(n)||n<(zero?0:1)||n>limit)throw new Error('Enter valid stock, kerf and trim lengths');
    return Math.round(n*1000);
  };
  const stock=take(input.stock,6000,100000);
  const kerf=take(input.kerf,3,100,true);
  const endTrim=take(input.endTrim,0,10000,true);
  const reuse=take(input.reuse,250,100000,true);
  if(stock<=endTrim*2||stock-endTrim*2<=kerf)throw new Error('Stock is shorter than usable length');
  return {stock,kerf,endTrim,reuse};
}

function bestFit(pieces, capacity) {
  const bars=[];
  for(const piece of pieces){
    let best=null;
    for(const bar of bars){
      if(bar.left>=piece.use&&(!best||bar.left<best.left))best=bar;
    }
    if(!best){best={left:capacity,cuts:[]};bars.push(best);}
    best.left-=piece.use;
    best.cuts.push(piece);
  }
  return bars;
}
// A repeated frame/leaf often needs only two lengths, even for hundreds
// of openings. Solve these orders by remaining counts, keeping individual
// identities for reconstruction. A fixed work limit bounds server latency.
function repeatedLengths(pieces,capacity,reuse){
  const large=pieces[0].use,small=pieces.at(-1).use;
  if(pieces.some(p=>p.use!==large&&p.use!==small))return null;
  const split=pieces.findIndex(p=>p.use!==large);
  const a=split<0?pieces.length:split,b=pieces.length-a,stride=b+1;
  const size=(a+1)*stride;
  if(size>120000)return null;
  const patterns=[];
  for(let x=Math.min(a,Math.floor(capacity/large));x>=0;x--){
    for(let y=Math.min(b,Math.floor((capacity-x*large)/small));y>=0;y--){
      if(!x&&!y)continue;
      const left=capacity-x*large-y*small;
      patterns.push({x,y,left,loss:left<reuse?left:0,offset:x*stride+y});
      if(patterns.length*size>2500000)return null;
    }
  }
  const count=new Int32Array(size),loss=new Float64Array(size),choice=new Int32Array(size);
  for(let i=0;i<=a;i++)for(let j=0;j<=b;j++){
    const index=i*stride+j;
    if(!index)continue;
    count[index]=pieces.length+1;
    for(let k=0;k<patterns.length;k++){
      const p=patterns[k];
      if(i<p.x||j<p.y)continue;
      const prev=index-p.offset,bars=count[prev]+1,scrap=loss[prev]+p.loss;
      if(bars<count[index]||bars===count[index]&&scrap<loss[index]){
        count[index]=bars;loss[index]=scrap;choice[index]=k;
      }
    }
  }
  const bars=[];
  for(let index=size-1,i=0,j=a;index>0;){
    const p=patterns[choice[index]];
    bars.push({left:p.left,cuts:pieces.slice(i,i+p.x).concat(pieces.slice(j,j+p.y))});
    i+=p.x;j+=p.y;index-=p.offset;
  }
  return {bars,optimal:true};
}

function improve(pieces,capacity,initial) {
  const lower=Math.ceil(pieces.reduce((a,b)=>a+b.use,0)/capacity);
  if(initial.length===lower)return {bars:initial,optimal:true};
  if(pieces.length>38)return {bars:initial,optimal:false};
  let budget=95000;
  for(let wanted=lower;wanted<initial.length;wanted++){
    const bins=Array.from({length:wanted},()=>({left:capacity,cuts:[]}));
    function place(i) {
      if(i===pieces.length)return true;
      if(--budget<0)return false;
      const piece=pieces[i], seen=new Set();
      for(const bar of bins){
        if(bar.left<piece.use||seen.has(bar.left))continue;
        seen.add(bar.left);bar.left-=piece.use;bar.cuts.push(piece);
        if(place(i+1))return true;
        bar.left+=piece.use;bar.cuts.pop();
        if(bar.left===capacity||budget<0)break;
      }
      return false;
    }
    if(place(0))return {bars:bins.filter(b=>b.cuts.length),optimal:true};
    if(budget<0)return {bars:initial,optimal:false};
  }
  return {bars:initial,optimal:true};
}

// Secondary objective at fixed stock count. Never change the kerf allowance
// or substitute a different material. All comparisons are integer microns.
function reduceScrap(bars,reuse){
  if(!reuse)return;
  const waste=left=>left<reuse?left:0;
  let budget=150000;
  for(const a of bars){
    if(!waste(a.left))continue;
    let best=null,gain=0;
    search:for(const b of bars){
      if(a===b)continue;
      const old=waste(a.left)+waste(b.left);
      for(const [i,x] of a.cuts.entries())for(const [j,y] of b.cuts.entries()){
        if(--budget<0)break search;
        const delta=x.use-y.use,left=a.left+delta,right=b.left-delta;
        if(left<0||right<0)continue;
        const improvement=old-waste(left)-waste(right);
        if(improvement>gain){gain=improvement;best={b,i,j,left,right};}
        if(improvement===old)break search;
      }
    }
    if(best){
      const {b,i,j,left,right}=best;
      [a.cuts[i],b.cuts[j]]=[b.cuts[j],a.cuts[i]];
      a.left=left;b.left=right;
    }
    if(budget<0)break;
  }
}

export function optimizeCuts(results, settings={}) {
  const groups=new Map(), unplaced=[];
  for(const {opening,lines} of results)for(const line of lines){
    if(line.type!=='Profile'||line.excluded)continue;
    const code=String(line.code||'').trim().toUpperCase();
    const key=JSON.stringify([opening.selection?.system,code,line.profile_id,line.profile_revision,line.cut_method,String(opening.color||'').trim().toUpperCase()]);
    const mark={opening:String(opening.tag||''),openingId:opening.id,name:line.name,direction:line.keyName||line.name,code,length:line.first,quantity:line.total,angle:line.angle||''};
    if(!code||/\bXX\b|\s\/\s/i.test(code)||!(line.first>0)||!Number.isSafeInteger(line.total)||line.total<1){
      unplaced.push({...mark,reason:'incomplete'});continue;
    }
    const group=groups.get(key)||{code,revision:line.profile_revision,method:line.cut_method,finish:opening.color||'',parts:[],count:0};
    group.count+=line.total;group.parts.push(mark);groups.set(key,group);
  }
  const entries=[];
  for(const group of groups.values()){
    const override=Object.fromEntries(Object.entries(settings.profiles?.[group.code]||{}).filter(([,v])=>v!==''&&v!=null));
    const config=stockSettings({...settings,...override});
    const capacity=config.stock-config.endTrim*2;
    const pieces=[];
    for(const part of group.parts){
      const size=Math.round(part.length*1000), use=size+config.kerf;
      if(!Number.isSafeInteger(size)||size<1){unplaced.push({...part,reason:'incomplete'});continue;}
      if(use>capacity){unplaced.push({...part,reason:'tooLong'});continue;}
      if(pieces.length+part.quantity>20000)throw new Error('Split the order into lots of up to 20,000 cuts per profile and finish');
      for(let i=0;i<part.quantity;i++)pieces.push({...part,size,use});
    }
    pieces.sort((a,b)=>b.use-a.use||a.opening.localeCompare(b.opening));
    if(!pieces.length)continue;
    const exact=repeatedLengths(pieces,capacity,config.reuse);
    const {bars,optimal}=exact||improve(pieces,capacity,bestFit(pieces,capacity));
    if(!exact)reduceScrap(bars,config.reuse);
    const mm=x=>x/1000;
    const plan=bars.map((b,i)=>({number:i+1,cuts:b.cuts.map(x=>({...x,length:mm(x.size)})),rest:mm(b.left),
      kerf:mm(b.cuts.length*config.kerf),trim:mm(2*config.endTrim),reusable:b.left>=config.reuse&&b.left>0}));
    entries.push({...group,optimal,stock:mm(config.stock),reuse:mm(config.reuse),kerf:mm(config.kerf),endTrim:mm(config.endTrim),plan,
      scrap:plan.reduce((sum,b)=>sum+b.kerf+b.trim+(b.reusable?0:b.rest),0),
      remnant:plan.reduce((sum,b)=>sum+(b.reusable?b.rest:0),0)});
  }
  return {entries,unplaced};
}
