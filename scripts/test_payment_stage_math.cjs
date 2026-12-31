const assert=require('node:assert/strict');
const {calculateValuation,toMinor}=require('../server/certificate-valuation.cjs');
const {checkPlan}=require('../server/payment-stages.mjs');
const stages=[{id:'a',name:'A',percent:'33.33'},{id:'b',name:'B',percent:'33.33'},{id:'c',name:'C',percent:'33.34'}];
const plan=checkPlan({enabled:true,sequential:false,stages});
assert.deepEqual(plan.errors,[]);
assert.equal(checkPlan({enabled:true,stages:[{id:'one',name:'واحد',percent:'١٠٠'}]}).plan.stages[0].percent,'100');
const profile={settings:{payment_stages:plan.plan},rules:[]};
const ledger={ordinary_minor:0,period_ordinary_minor:0,advances:[]};
const data={mode:'count',description:'Line',identity:'x',id:'x',recognition:'cumulative',count:10,rate:.07};
const price=(quantities,before=null,extra={},correction=false)=>{
  const line={...data,...extra,stage_quantities:Object.fromEntries(stages.map((s,i)=>[s.id,quantities[i]]))};
  const result=calculateValuation([line],before,profile,ledger,{correction});
  assert.deepEqual(result.errors,[]);
  for(const field of ['previous','current','cumulative']){
    assert.equal(result.lines[0].stage_results.reduce((n,s)=>n+toMinor(s[field]),0),toMinor(result.totals[field]));
  }
  if(!correction)for(const s of result.lines[0].stage_results)assert.ok(s.current>=0);
  return result;
};
const original=price([4,1,2]);
assert.equal(price([4,1,0],original,{},true).totals.cumulative,.12);
for(let cents=1;cents<=50;cents++){
  const rate=cents/100;
  let last;
  for(let i=0;i<=10;i++)last=price([i,Math.floor(i/2),Math.floor(i/3)],last,{rate});
  const final=price([10,10,10],last,{rate});
  assert.equal(toMinor(final.totals.cumulative),cents*10);
  assert.equal(price([10,10,10],final,{rate}).totals.current,0);
  price([0,10,2],final,{rate},true);
}
assert.equal(price([1,1,1],null,{mode:'lump',agreed_amount:725}).totals.current,725);
assert.equal(price([1.25,1.25,1.25],null,{mode:'direct',unit:'kg',quantity:'2.5',rate:100}).totals.current,125);
assert.equal(price([1,1,1],null,{mode:'linear',width:50,count:1,dimension_unit:'cm',rate:120}).totals.current,60);
assert.equal(price([10,10,10],null,{mode:'area',width:27,height:41,dimension_unit:'cm',override_quantity:8,reason:'Contract',rate:210}).totals.current,1680);
console.log('Payment stage cents, repeated progress, corrections, decimal weights, units, lump sums and overrides passed');
