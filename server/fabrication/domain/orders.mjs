import {calculate, parseFormula, measureNames} from './formula.mjs';
import {configurationFor, describe, normalizeOpening} from './openings.mjs';
import {familyName,partGroup} from './locale.mjs';

export function recipeHeader(recipe) {
  const {items, ...metadata} = recipe;
  const parts=items.filter(row=>row[0]==='Profile'&&row[2]).map(row=>({code:row[2],en:row[1],ar:row[16],
    role:partGroup({type:row[0],name:row[1],group:row[15]})}));
  return {...metadata, system:familyName(recipe.system), count:items.length, parts:[...new Map(parts.map(x=>[x.role+'|'+x.code,x])).values()],
    configuration:recipe.configuration||configurationFor(recipe)};

}

const cleanText = value => String(value ?? '').trim();
const types = new Set(['Profile','Glazing','Accessory','Reference']);
export function validateRecipe(input) {
  const g = {...input};
  for (const k of ['id','cat','system','desc','descAr','basis','basisAr','req','src','loc','note','limits']) g[k] = cleanText(g[k]).slice(0,2000);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(g.id) || !g.cat || !g.system || !g.desc || !g.basis || !g.src) throw new Error('Set a unique recipe ID, category, system, layout, measurement basis and source');
  const req = g.req.split(',').map(v=>v.trim()).filter(Boolean);
  if (req.some(v=> !['W','H',...measureNames].includes(v))) throw new Error('Unknown required measurement');
  if (!Array.isArray(g.items) || g.items.length < 1 || g.items.length > 300) throw new Error('Add 1 to 300 recipe lines');
  g.items = g.items.map((row, i) => {
    if (!Array.isArray(row) || !types.has(row[0]) || !cleanText(row[1])) throw new Error('Set part type and name at row ' + (i+1));
    const [type, name, code, first, second, quantity, angle, src, loc, note, status, unit, datum, assembly, compatible, group, nameAr, nameEn] = row;
    for (const expression of [first,second,quantity]) if (typeof expression==='string' && expression.trim()) parseFormula(expression);
    const qty = typeof quantity==='number' ? quantity : cleanText(quantity) || null;
    if (typeof qty==='number' && (!(qty>0)||!Number.isFinite(qty))) throw new Error('Invalid quantity at row ' + (i+1));
    if (!first && type==='Profile') throw new Error('Profile length is required at row ' + (i+1));
    if ((!first || !second) && type==='Glazing') throw new Error('Both glass dimensions are required at row ' + (i+1));
    return [type,cleanText(name),cleanText(code),cleanText(first),cleanText(second),qty,cleanText(angle),
      cleanText(src)||g.src,cleanText(loc)||g.loc,cleanText(note),cleanText(status)||'Custom rule',cleanText(unit),cleanText(datum),cleanText(assembly),cleanText(compatible),cleanText(group),cleanText(nameAr),cleanText(nameEn)];
  });
  g.st = 'Custom rule';
  const inferred=configurationFor(g);
  g.configuration={...inferred,...input.configuration,...(!input.configuration?.mechanism?{mechanism:inferred.mechanism}:{})};
  return g;
}

const fixedNumber = value => Number(value.toFixed(6));
export function evaluateOpening(input, recipe, options = {}) {
  const o = normalizeOpening(input);
  const issues = [];
  if (!o.width || !o.height || !o.quantity) issues.push('Enter width, height and opening quantity');
  if (!o.composition.mechanism) issues.push('Choose the actual opening composition');
  if (!recipe) return {opening:o, description:describe(o,{system:o.selection?.system},options.lang), lines:[], issues:[...issues,...(options.extraIssues?.length?options.extraIssues:['Select the exact profile system and recipe'])]};
  if (!o.verifiedBasis) issues.push('Confirm the width/height measurement basis for this recipe');
  const cfg = recipe.configuration || configurationFor(recipe);
  const c = o.composition;
  if (cfg.mechanism && c.mechanism!==cfg.mechanism) issues.push('Opening mechanism differs from the recipe');
  if (cfg.leaves!==null && typeof cfg.leaves==='number' && c.leaves!==cfg.leaves) issues.push('Leaf count differs from the recipe');
  if (['hinged','pivot'].includes(c.mechanism)&&c.leaves>2&&!c.handing) issues.push('Confirm hinge and swing on each leaf');
  if (cfg.swing && (cfg.swing!==c.swing||c.handing?.some(x=>x.direction!==cfg.swing))) issues.push('Opening direction differs from the recipe');
  if (cfg.hasFixed && !Object.keys(c.fixed).length) issues.push('Set the fixed panel location and dimensions');
  if (cfg.arch && !c.arch) issues.push('Set the arch rise for this recipe');
  const values = {...o.inputs, W:o.width, H:o.height, N:c.leaves};
  for (const v of recipe.req.split(',').map(x=>x.trim()).filter(Boolean)) if (!Number.isFinite(values[v])) issues.push('Required measurement '+v+' is missing');
  const lines = [];
  for (const [i,r] of recipe.items.entries()) {
    const [type,name,rawCode,f1,f2,qty,angle,src,loc,note,status,unit,datum,assembly,compatible,group,nameAr,nameEn,stableId] = r;
    const key = stableId || String(i);
    if (o.excluded?.[key]) {
      lines.push({key, type, name, code:rawCode, status:'Excluded', note:o.excluded[key], source:src, locator:loc, issues:[], excluded:true});
      continue;
    }
    const line = {key, type, name, code:o.codeOverrides[key]||rawCode, angle:o.angleOverrides?.[key]||angle,
      group,nameAr,nameEn,basis:recipe.basis, source:src, locator:loc, note, status, datum:o.cutDatumOverrides?.[key]||datum||'', assembly:o.assemblyOverrides?.[key]||assembly||'', compatible:compatible||'', formula:f1, formula2:f2, qtyRule:qty,
      unit:unit || (type==='Glazing'?'mm × mm':f1?'mm':'pcs'), issues:[]};
    const value = expression=>{
      if (!expression) return null;
      try {
        const n = calculate(String(expression), values);
        if (n <= 0) throw new Error('Result must be greater than zero');
        return fixedNumber(n);
      } catch(error) { line.issues.push(error.message); return null; }
    };
    line.first = value(f1);
    line.second = value(f2);
    line.quantity = qty===null||qty===''?null:value(qty);
    if (line.quantity!=null&&type!=='Accessory'&&!Number.isInteger(line.quantity)) line.issues.push('Piece quantity must be a whole number');
    line.total = line.quantity==null||!o.quantity ? null : fixedNumber(line.quantity * o.quantity);
    if (line.first!=null&&line.total!=null&&type==='Accessory') line.totalLength=fixedNumber(line.first*line.total);
    if (/^Review$|conflict/i.test(status) && !o.rowReviewed?.[key]&&!options.workshopReviewed) line.issues.push('Verify the catalogue/workshop variant');
    if (type==='Profile' && (!line.angle || !/^\s*\d{1,3}(?:\.\d+)?°?\s*\/\s*\d{1,3}(?:\.\d+)?°?\s*$/.test(line.angle))&&!options.workshopReviewed) line.issues.push('Record both end angles and resolve the cut hand');
    if (['Profile','Accessory'].includes(type) && (!line.code || /\bXX\b|\s\/\s|\bor\b/i.test(line.code))&&!options.workshopReviewed) line.issues.push('Select the exact orderable code');
    if (type==='Profile' && !line.datum&&!options.workshopReviewed) line.issues.push('Set the length measurement datum');
    if (type==='Profile' && line.first==null) line.issues.push('Profile length is missing');
    if (type==='Glazing' && (line.first==null||line.second==null)) line.issues.push('Two glass dimensions are required');
    if (['Profile','Accessory','Glazing'].includes(type) && line.quantity==null) line.issues.push('Set a valid quantity in the recipe');
    lines.push(line);
  }
  if (!lines.some(x=>x.type==='Profile'&&!x.excluded) && c.mechanism!=='shutter') issues.push('This recipe has no complete profile cut list');
  if (c.arch && (!o.frame?.height && !o.height || c.arch >= (o.frame?.height || o.height || 0))) issues.push('Arch rise exceeds frame height');
  for (const line of lines) if (line.issues.length) issues.push(line.name+' · '+line.issues.join(', '));
  issues.push(...(options.extraIssues||[]));
  if (!o.shopReview?.trim()) issues.push('Record who verified the chosen revision against a source drawing or workshop order');
  return {opening:o, recipe:{id:recipe.id, version:recipe.version||1, system:recipe.system, basis:recipe.basis, basisAr:recipe.basisAr, req:recipe.req, source:recipe.src, locator:recipe.loc},
    description:describe(o,recipe,options.lang), issues, lines};
}

export function accessoryTakeoff(results) {
  const groups = new Map();
  for (const {opening,lines} of results) {
    for (const line of lines) {
      if (line.type!=='Accessory'||line.excluded) continue;
      const disposition=opening.accessoryScope?.[line.key]||'factory';
      const shared=opening.sharedAccessory?.[line.key]?.trim();
      const entry={...line, tag:opening.tag, disposition, openingId:opening.id, tags:[opening.tag]};
      if (!shared) { groups.set(opening.id+'|'+line.key,entry); continue; }
      const key='shared|'+shared;
      const prior=groups.get(key);
      if (!prior) { groups.set(key,{...entry,shared}); continue; }
      if (prior.code!==line.code||prior.unit!==line.unit||prior.disposition!==disposition||prior.total!==line.total||prior.totalLength!==line.totalLength) {
        prior.issues=[...prior.issues,'Shared accessory group has conflicting codes, values or units'];
      }
      if (!prior.tags.includes(opening.tag)) prior.tags.push(opening.tag);
    }
  }
  return [...groups.values()];
}
