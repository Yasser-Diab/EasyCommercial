import {SCALE,decimal,numeric,present} from './certificate-math.mjs';

const full = 100n * SCALE;

// The input is either a target or an addition, never both. Work in the
// valuation engine's decimal units so e.g. 66.67 + 33.33 closes exactly.
export function progressSplit(previous, entered, recognition) {
  const prior = decimal(previous ?? 0);
  const value = present(entered) ? decimal(entered) : full;
  if(prior === null || value === null) return null;
  const target = recognition === 'cumulative' ? value : prior + value;
  const limit = prior >= full ? 0n : full - prior;
  return {
    previous: numeric(prior), entered: numeric(value), remaining: numeric(limit),
    current: numeric(target-prior), cumulative: numeric(target),
    exceeds: target > full || value > full,
    canUseTarget: recognition !== 'cumulative' && present(entered) && value <= full && value >= prior && target > full,
  };
}

export function progressIssue(line,split) {
  const message = split?.canUseTarget
    ? 'Already certified '+split.previous+'%. Enter at most '+split.remaining+'% for this period or select Cumulative for a '+split.entered+'% target.'
    : 'Cumulative progress cannot exceed 100% of the work or its full value.';
  return {code:'CERT_PROGRESS_LIMIT',field:'progress',line_id:line.id,message};
}

export function checkGridProgress(row) {
  if(row.mode==='adjustment'||row.stage_results||row.stage_quantities||row.carried_forward||
    (row.mode==='lump'&&present(row.claim_amount)))return null;
  return progressSplit(row.previous_progress,row.progress,row.recognition);
}
