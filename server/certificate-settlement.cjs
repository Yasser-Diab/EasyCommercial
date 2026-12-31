const {toMinor,money,fullValueMinor} = require('./certificate-valuation.cjs');
const cents = value => toMinor(value) ?? 0;
const total = (rows,key) => rows.reduce((sum,row)=>sum+cents(row[key]),0);
const category = row => row.category || row.kind;
const movement = row => cents(row.current ?? row.amount ?? row.value);

function componentRows(input) {
  const balances = new Map();
  function append(rows,prior) {
    const occurrences=new Map();
    for (const row of rows) {
      if (category(row)==='advance_recovery') continue;
      const key=JSON.stringify([category(row),row.label||row.name||'',row.basis||'',row.rate==null?'':Number(row.rate)]);
      const index=occurrences.get(key)||0;
      occurrences.set(key,index+1);
      const id=key+':'+index;
      const record=balances.get(id)||{row,previous:0,current:0};
      if (prior) record.previous+=movement(row);
      else {
        record.row=row;
        record.active=true;
        record.current=movement(row);
        if(!input.component_history?.length) {
          record.previous=row.previous!=null?cents(row.previous):row.cumulative!=null?cents(row.cumulative)-record.current:0;
        }
      }
      balances.set(id,record);
    }
  }
  append(input.totals?.components||[],false);
  for(const period of input.component_history||[]) append(period,true);
  return [...balances.values()].filter(r=>r.active||r.previous).map(({row,previous,current,active})=>({
    ...row,previous:money(previous),current:money(current),cumulative:money(previous+current),
    base:active?row.base:null,basis_value:active?row.basis_value:null,
  }));
}

function settlement(input,t,locale,precision,historical) {
  const tr=(ar,en)=>locale==='ar'?ar:en;
  const x=input.totals||{}, components=componentRows(input);
  const rateFormat=new Intl.NumberFormat('en-US',{minimumFractionDigits:precision,maximumFractionDigits:precision});
  function component(row,key=category(row),title=row.label||row.name||t[key]||t.other_rule) {
    const rateText=row.rate==null||row.rate===''?'':rateFormat.format(Number(row.rate))+'%';
    return {key,title,rateText,label:[rateText,title].filter(Boolean).join(' '),
      basis:t[row.basis==='work'?'gross':row.basis]||'',basisValue:row.basis_value??row.base??null,
      previous:row.previous,current:row.current,cumulative:row.cumulative};
  }
  const triplet=(previous,current,cumulative=previous+current)=>({previous:money(previous),current:money(current),cumulative:money(cumulative)});
  const rows=[];
  const add=(key,values,label=t[key])=>rows.push({key,label,...values});
  const work=triplet(cents(x.previous),cents(x.current),cents(x.cumulative??x.current));
  add('settled_work',work);
  const vat=components.filter(r=>category(r)==='vat');
  rows.push(...vat.map(row=>component(row)));
  const gross=Object.fromEntries(['previous','current','cumulative'].map(key=>[key,money(cents(work[key])+total(vat,key))]));
  if (vat.length) add('gross_with_vat',{...gross,subtotal:true},tr('إجمالي قيمة الأعمال شامل الضريبة','Total work including VAT'));
  rows.push(...components.filter(r=>category(r)!=='vat').map(row=>component(row)));
  const recovery=(x.components||[]).find(row=>category(row)==='advance_recovery');
  const currentRecovery=cents(x.advance_recovery??(recovery?-Number(recovery.amount):0));
  const allRecovery=x.cumulative_advance_recovery==null?currentRecovery:cents(x.cumulative_advance_recovery);
  const released=cents(x.reversed_advance_recovery),currentReleased=cents(x.current_reversed_advance_recovery);
  const advances=cents(x.advance_receipts);
  if(historical && advances) {
    add('advance_receipts',triplet(-cents(x.previous_advance_receipts),-cents(x.current_advance_receipts),-advances));
  } else if (currentRecovery||allRecovery||advances||recovery) {
    rows.push(component({...recovery,...triplet(currentRecovery-allRecovery,-currentRecovery)},'advance_recovery',t.advance_recovery));
  }
  if (released||currentReleased) add('reversed_advance_recovery',triplet(released-currentReleased,currentReleased));
  const collected=cents(x.ordinary_collections), currentCash=cents(x.current_collections);
  const previousCash=x.previous_collections==null?collected-currentCash:cents(x.previous_collections);
  const due=x.cumulative_payable==null?null:cents(x.cumulative_payable);
  const change=x.current_payable==null?null:cents(x.current_payable);
  const previous=due!=null && change!=null ? due-change : null;
  const entitlement=x.current_earned!=null?cents(x.current_earned):change==null?null:change+currentCash-currentReleased;
  // Do not silently attribute an unitemized legacy balance to VAT.
  if(x.previous_earned!=null && x.current_earned!=null) {
    const movements=rows.filter(row=>!row.subtotal);
    const missingBefore=cents(x.previous_earned)+released-currentReleased-total(movements,'previous');
    const missingNow=cents(x.current_earned)+currentReleased-total(movements,'current');
    if(missingBefore||missingNow) add('other_balance',triplet(missingBefore,missingNow),tr('تسويات أخرى مسجلة','Other recorded adjustments'));
  }
  if (x.ordinary_collections!=null && (!historical||collected||currentCash||previousCash))
    add('ordinary_collections',{...triplet(-previousCash,-currentCash,-collected),basis:t['collection_'+input.rule_settings?.collections_basis]||''});
  if (due!=null) add('balance',{previous:previous==null?null:money(previous),current:change==null?null:money(change),cumulative:money(due),emphasis:true},
    tr('صافي الرصيد بعد التحصيلات','Balance after collections'));
  const bridge=[];
  if(previous!=null) {
    const brought=input.prior_payable==null?previous:cents(input.prior_payable);
    bridge.push({key:'previous_due',label:t.previous_due,value:money(brought)});
    if(brought!==previous) bridge.push({key:'prior_adjustment',label:tr('تسوية رصيد الفترات السابقة','Prior balance adjustment'),value:money(previous-brought)});
  }
  if(entitlement!=null)bridge.push({key:'current_payable',label:t.current_payable,value:money(entitlement)});
  if(currentReleased)bridge.push({key:'released',label:t.reversed_advance_recovery,value:money(currentReleased)});
  if(currentCash)bridge.push({key:'period_collections',label:tr('تحصيلات الفترة','Period collections'),value:-money(currentCash)});
  if(due!=null)bridge.push({key:'cumulative_payable',label:due<0?t.cumulative_credit:t.cumulative_payable,value:money(Math.abs(due)),final:true});
  const advancesInfo=[];
  if(!historical && (advances||allRecovery||x.advance_remaining)) {
    advancesInfo.push([t.advance_receipts,money(advances)],[tr('إجمالي الاسترداد بعد التسويات','Net recovery to date'),money(allRecovery-released)]);
    if(x.advance_remaining!=null)advancesInfo.push([t.advance_remaining,Number(x.advance_remaining)]);
  }
  return {rows,bridge,advancesInfo,gross:gross.cumulative,collections:money(collected),due:due==null?null:money(due)};
}

function position(lines,finance,showActualArea,locale,showRemainingWork=false) {
  const tr=(ar,en)=>locale==='ar'?ar:en;
  const values=lines.map(line=>line.mode==='adjustment'?line.scope_minor:fullValueMinor(line));
  const full=values.length&&values.every(v=>v!=null)?values.reduce((sum,v)=>sum+v,0):null;
  const done=total(lines,'cumulative');
  const areas=lines.filter(line=>line.mode==='area');
  const actual=areas.length&&areas.every(line=>line.actual_area!=null)?areas.reduce((v,line)=>v+line.actual_area,0):null;
  const billed=areas.reduce((n,line)=>n+Number(line.billed_quantity||0),0);
  const summary=[];
  if(full!=null) {
    summary.push([tr('قيمة الأعمال المدرجة','Listed scope'),money(full)],
      [tr('قيمة الأعمال المنفذة','Work to date'),money(done)]);
    if(showRemainingWork)summary.push([tr('قيمة الأعمال المتبقية خارج المستخلصات','Value of work yet to be certified'),money(full-done)]);
    if(full>0) summary.push([tr('نسبة الإنجاز المالي','Financial progress'),done*100/full,'percent']);
  }
  const hasActual=showActualArea&&actual!=null;
  const hasBilled=areas.length>0&&areas.every(line=>line.billed_quantity!=null);
  if(hasActual)summary.push([hasBilled?tr('مساحة فعلية','Actual area'):tr('المساحة','Area'),actual,'area']);
  if(hasBilled){
    summary.push([hasActual?tr('مساحة محاسبية','Chargeable area'):tr('المساحة','Area'),billed,'area']);
  }
  return {summary,full:full==null?null:money(full),actual,billed,progress:full>0?done*100/full:null,
    collectedPercent:finance.gross>0 && finance.collections>0 && finance.due!=null && cents(finance.gross)===cents(finance.collections)+cents(finance.due)
      ?finance.collections/finance.gross*100:null};
}
module.exports={settlement,position};
