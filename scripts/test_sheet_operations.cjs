const {start}=require('./sheet-test-harness.cjs'),assert=require('node:assert/strict');
start(`import {Worksheet} from '/src/project-operations/HendasaGrid.jsx';
import Shipment from '/src/project-operations/ShipmentGrid.jsx';
import Inspect from '/src/inspections/InspectionGrid.jsx';
import Specs from '/src/project-operations/SpecificationGrid.jsx';
import '/src/styles.css';import '/src/project-operations/hendasa-studio.css';import '/src/inspections/inspections.css';
const t=(a,b)=>a;
const three=[1,2,3].map((id)=>({id:String(id),tag:id===1?'W07':'A',description:'X'}));
const cat={categories:[{id:'windows',fields:[],systems:[]}],dependencies:{},conditional:{},common:['tag','quantity','width_mm','height_mm','profile','color','infill','trim_type','trim_size_cm'].map(key=>({key,ar:key,en:key,type:'text'}))};
const specRows=three.map(r=>({...r,commercial:{description:'item'},technical:{tag:r.tag},category:'windows',active:true}));
const parts=three.map(r=>({...r,part_id:r.id,kind:'frames',remaining:12,unit:'No.'}));
function App(){
 const [doc,setDoc]=React.useState({metadata:{},items:three.map(r=>({...r,openingCode:r.tag,quantity:1,dimensions:{width:1500,height:2000}}))});
 const [rows,set]=React.useState(three), [amounts,amount]=React.useState({1:'4',2:'2'});
 const [active,show]=React.useState('');window.inspect=rows;window.doc=doc;window.am=amounts;window.show=show;
 return <div>
 {active==='i'&&<Inspect t={t} rows={rows} columns={[{key:'tag',en:'Tag',ar:'Tag'}]} onChange={set}/>}
 {active==='h'&&<div className="hd-studio"><Worksheet doc={doc} t={t} update={setDoc}/></div>}
 {active==='l'&&<Shipment parts={parts} t={t} amounts={amounts} onChange={amount}/>}
 {active==='s'&&<Specs items={specRows} catalogue={cat} t={t} uiLanguage="ar" can={()=>true} request={async()=>({})} path="/api/mock" ctx={{}}/>}
 </div>
}
createRoot(document.querySelector('#root')).render(<App/>);`,async(p)=>{
 await p.waitForFunction(()=>window.show);
 for(const name of ['s','i','h','l']){
   await p.evaluate(name=>window.show(name),name);
   await p.waitForTimeout(220);
   const k=name==='l'?5:name==='s'?1:0;
   const get=()=>p.evaluate(n=>n==='h'?window.doc.items[1].openingCode:n==='i'?window.inspect[1].tag:n==='l'?window.am[2]:document.querySelector('[data-sr="1"][data-sc="1"]')?.innerText,name);
   let target=p.locator('[data-sr="1"][data-sc="'+k+'"]').first();
   await target.waitFor({timeout:2300});
   let orig=await get();
   const td=target,handle=target.locator('.ec-sheet-grip');
   await td.scrollIntoViewIfNeeded();
   const a=await handle.boundingBox(),b=await td.boundingBox();
   assert.ok(a&&Math.abs(a.x-b.x)<2&&Math.abs(a.y+a.height-b.y-b.height)<2,JSON.stringify({name,a,b}));
   assert.ok(await handle.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.left+2,r.bottom-2)===el}),name+' corner must accept the pointer');
   if(name==='h')target=target.locator('input');
   await target.click();
   await p.waitForTimeout(90);
   console.log(name,'selected',await p.locator('[data-sr][aria-selected=true]').count(),'can fill',await p.locator('[data-tool=down]').isEnabled());
   await p.locator('[data-tool=down]').click({timeout:1400});
   await p.waitForTimeout(170);console.log(name,'after',await get());
   assert.equal(String(await get()),name==='l'?'4':'W07');
   const gear=p.locator('.ec-sheet-settings');
   await gear.waitFor({timeout:1800});
   const icon=await gear.boundingBox(),rect=await td.boundingBox();
   assert.ok(icon.y>=rect.y+rect.height,JSON.stringify({name,icon,rect}));
   await gear.click();
   await p.getByRole('menuitemradio').last().click();await p.waitForTimeout(90);
   assert.equal(String(await get()),name==='l'?'5':'W08');
   await p.locator('[data-tool=undo]').click();await p.waitForTimeout(120);
   assert.equal(await get(),orig);console.log('undo ok');
   await target.click();
   let dialogs=0;
   const reject=dialog=>{dialogs++;return dialog.dismiss()};
   p.on('dialog',reject);
   await p.keyboard.press('Delete');await p.waitForTimeout(90);
   p.off('dialog',reject);
   assert.equal(dialogs,0,'Delete must only clear contents');
   assert.ok(['',undefined,null,0,'0','—'].includes(await get()),JSON.stringify([name,await get()]));
   assert.equal(await p.locator('[data-sr][data-sc="0"]').count(),3);
   await p.locator('[data-tool=undo]').click();await p.waitForTimeout(110);
   assert.equal(await get(),orig);
   console.log(name,'Delete & Undo ok');
 }
}).catch(e=>{console.error(e.stack.slice(0,530));process.exitCode=1})