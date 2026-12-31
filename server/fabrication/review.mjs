import {createHash} from 'node:crypto';
export const reviewFingerprint=rows=>createHash('sha256').update(JSON.stringify(rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!['shopReview','verifiedBasis','cutting_done','assembly_done','cutting_person','assembly_person','source_changed','cut_allowance_legacy'].includes(key)).sort(([a],[b])=>a.localeCompare(b)))))).digest('hex');
export function orderReview(input,rows=[],user){
 const text=v=>String(v||'').trim().slice(0,200),legacyNames=[...new Set(rows.map(r=>text(r.shopReview)).filter(Boolean))];
 if(!input)return {prepared_by:text(user?.display_name||user?.username),reviewed_by:legacyNames.join(' / '),status:rows.length&&rows.every(r=>r.verifiedBasis&&text(r.shopReview))&&legacyNames.length>0?'reviewed':'pending',fingerprint:reviewFingerprint(rows)};
 const fingerprint=reviewFingerprint(rows);
 return {prepared_by:text(input.prepared_by||user?.display_name||user?.username),reviewed_by:text(input.reviewed_by),status:input.status==='reviewed'&&text(input.reviewed_by)&&(!input.fingerprint||input.fingerprint===fingerprint)&&rows.every(r=>r.verifiedBasis!==false)?'reviewed':'pending',fingerprint};
}
export function reviewRows(rows,review){return review?rows.map(row=>({...row,shopReview:review.reviewed_by||review.prepared_by||'Order review',verifiedBasis:true})):rows;}
