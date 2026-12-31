const fs=require('node:fs'),path=require('node:path'),readline=require('node:readline'),JSZip=require('jszip');
async function main(){
 const {canonicalSystem,workshopProfiles}=await import('../server/fabrication/profile-library.mjs'),{workshopRecipe,presetHeader}=await import('../server/fabrication/workshop-presets.mjs'),{dimensionalRecipe}=await import('../server/fabrication/domain/dimensional-rules.mjs'),{evaluateOpening}=await import('../server/fabrication/domain/orders.mjs');
 const recipes=require('../server/fabrication/data/catalogue.json').recipes.filter(r=>r.st==='Workshop formula').map(r=>({...r,system:canonicalSystem(r.system)}));
 const reference={source_workbooks:0,cases:0,measurements:0,passed:0,mismatches:[],skipped:{},examples:[]};
 const skip=k=>reference.skipped[k]=(reference.skipped[k]||0)+1;
 for await(const line of readline.createInterface({input:fs.createReadStream('tmp/workshop-repair-209-reference/orders.jsonl')})){
  let book;try{book=JSON.parse(line);}catch{continue;}reference.source_workbooks++;
  let override;
  for(const record of book.inputs){const input=record.input,w=Number(input.D)*10,h=Number(input.E)*10,qty=Number(input.F);let system,leaves,mechanism,frame,leaf,style,sheet,targetRow,expected;
   if(typeof input.H==='string'){
    const label=input.H.replace(/\s/g,'').toUpperCase(),kind=label.includes('P.SMINI')?'PSM':label.includes('P.SBIG')?'PSB':label.includes('JUMBO')?'JUM':label.includes('TANGO')?'TAN':null;
    if(!kind){skip('other_system');continue;}leaves=Number(input.I);if(![2,3,4].includes(leaves)||input.K){skip('complex_sliding');continue;}
    const builtIn=String(input.J).includes('منه');
    system=({PSM:'P.S. Mini / 6600',PSB:'P.S. Big / 9600',JUM:'JUMBO',TAN:'TANGO'})[kind];mechanism='sliding';style=builtIn?'I':'S';
    frame=(builtIn?{PSM:'PS6601',PSB:'PS9642',JUM:'J1025',TAN:'TG6024'}:{PSM:'PS6600',PSB:'PS9601',JUM:'J1031',TAN:'TG6023'})[kind];leaf=({PSM:'PS6602',PSB:'PS9602',JUM:'J1040',TAN:'TG6040'})[kind];
    sheet=Object.entries(book.outputs).find(([name])=>name.toUpperCase().replace(/\s/g,'').includes(({PSM:'P.SMINI',PSB:'P.SBIG',JUM:'JUMBO',TAN:'TANGO'})[kind])&&/built.in.bar/i.test(name)===builtIn)?.[1];targetRow=record.row+(builtIn?1:0);
    if(!sheet||sheet[(builtIn?'AR':'AL')+targetRow]?.value!==Number(input.D)||sheet[(builtIn?'AQ':'AK')+targetRow]?.value!==Number(input.E)){skip('inactive_or_stale_cache');continue;}
    expected=[sheet[(builtIn?'AP':'AJ')+targetRow]?.value*10,sheet[(builtIn?'AO':'AI')+targetRow]?.value*10,sheet[(builtIn?'AJ':'AD')+targetRow]?.value*10,sheet[(builtIn?'AI':'AC')+targetRow]?.value*10];
   }else{
    leaves=Number(input.H);if(!['شباك','قلاب'].includes(input.G)||![1,2].includes(leaves)||input.J){skip('complex_hinged');continue;}
    sheet=book.outputs.Sonata;targetRow=record.row+1;if(!sheet||sheet['CI'+targetRow]?.value!==Number(input.D)||sheet['CH'+targetRow]?.value!==Number(input.E)){skip('inactive_or_other_hinged_system');continue;}
    system='Sonata hinged';mechanism='hinged';style='N';frame='SH4510';leaf='SH4522';
    expected=[sheet['CG'+targetRow]?.value*10,sheet['CF'+targetRow]?.value*10,sheet['CB'+targetRow]?.value*10,sheet['CA'+targetRow]?.value*10];
    if(override===undefined){try{const zip=await JSZip.loadAsync(fs.readFileSync(path.join('I:/Resources/EL HANDASIA(Output Folder)',book.file))),xml=await zip.file('xl/workbook.xml').async('string'),rels=await zip.file('xl/_rels/workbook.xml.rels').async('string'),sheetTag=[...xml.matchAll(/<sheet\b[^>]*>/g)].map(m=>m[0]).find(t=>t.includes('name="'+book.input_sheet+'"')),id=/r:id="([^"]+)"/.exec(sheetTag)?.[1],rel=[...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m=>m[0]).find(t=>t.includes('Id="'+id+'"')),target=/Target="([^"]+)"/.exec(rel)?.[1],raw=await zip.file('xl/'+target.replace(/^\/?xl\//,'')).async('string'),cell=/<c\b[^>]*r="S2"[^>]*>([\s\S]*?)<\/c>/.exec(raw)?.[1];override=Number(/<v>([^<]+)<\/v>/.exec(cell)?.[1])*10;}catch{override=null;}}
   }
   if(expected.some(n=>!Number.isFinite(n)||n<=0)){skip('empty_cache');continue;}
   const candidates=recipes.filter(r=>r.system===system),preset=candidates.find(r=>{const p=presetHeader(r);return p.mechanism===mechanism&&p.leaves===leaves&&!p.hasFixed&&!p.arch&&r.id.endsWith('-'+style)&&(!r.id.includes('-TILT-')||input.G==='قلاب');});
   if(!preset){skip('unmapped_layout');continue;}
   const row={system,frame,leaf,width:w,height:h,quantity:qty,leaves,mechanism,inputs:override>0?{A:override}:{},screenCount:0},r=dimensionalRecipe(workshopRecipe(preset,row),row,workshopProfiles),result=evaluateOpening({width:w,height:h,quantity:qty,verifiedBasis:true,inputs:row.inputs,selection:{system,frame,leaf},composition:{mechanism,leaves}},r.recipe);
   const horizontal=result.lines.find(l=>l.type==='Profile'&&/sash/i.test(l.name)&&/horizontal/i.test(l.name)),vertical=result.lines.find(l=>l.type==='Profile'&&/sash/i.test(l.name)&&/vertical/i.test(l.name)),glass=result.lines.find(l=>l.type==='Glazing'),actual=[horizontal?.first,vertical?.first,glass?.first,glass?.second];
   reference.cases++;reference.measurements+=4;if(actual.every((n,i)=>Math.abs(n-expected[i])<.001))reference.passed++;else reference.mismatches.push({file:book.file,row:record.row,system,leaves,expected_mm:expected,actual_mm:actual});
   if(reference.examples.length<6)reference.examples.push({file:book.file,row:record.row,system,expected_mm:expected,actual_mm:actual});
  }
 }
 fs.writeFileSync('tmp/workshop-repair-209-reference/comparison.json',JSON.stringify(reference,null,2));console.log(JSON.stringify({...reference,mismatches:reference.mismatches.length,examples:undefined}));if(reference.mismatches.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1;});
