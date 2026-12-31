import {tangoSource} from './tango-profiles.mjs';

const stock=[
  ['310','Fixed frame corner','كورنة الحلق الثابت','pcs','TG 6045'],
  ['325','Tango assembly corner','كورنة تجميع TANGO 60','pcs','TG 6028,TG 6020,TG 6038,TG 6040'],
  ['3601','Screen assembly kit','طقم تجميع السلك','set','K 2227'],
  ['570','Sash assembly angle','زاوية تجميع الضلفة','pcs','TG 6040'],
  ['573','Screen alignment angle','زاوية تجميع السلك','pcs','K 2227'],
  ['574','Bar assembly angle','زاوية تجميع البار','pcs','SH 8083,SH 8083.2,SH 8085,SH 8085.2'],
  ['3266','Tango roller','عجل TANGO 60','pcs','TG 6040'],
  ['3365','Dust stop','مانع أتربة','pcs','TG 6028,TG 6038,TG 6040'],
  ['3465','Interlock end cap','غطاء نهاية السكينة','pcs','TG 6050'],
  ['3466','Tango leaf stopper','مصد ضلفة TANGO 60','pcs','TG 6040'],
  ['3510','Drain outlet cover','غطاء تصريف مياه','pcs','TG 6028,TG 6038'],
  ['GT 0116','3-line gasket','جلدة ٣ خطوط','mm','TG 6028,TG 6038,TG 6040'],
  ['GT 0122','Glass gasket','جلدة الزجاج','mm','TG 6040,TG 6045'],
  ['GT 0181','Screen spline','جلدة السلك','mm','K 2227'],
  ['GT 0152','Perimeter bar gasket','جلدة البار','mm','SH 8083,SH 8083.2,SH 8085,SH 8085.2'],
  ['550','Perimeter bar clip','كلبس البار','pcs','SH 8083,SH 8083.2,SH 8085,SH 8085.2'],
  ['WS 7×7 R','7 × 7 mm weather pile','فرش ٧ × ٧ مم','mm','TG 6040'],
  ['WS 5×10','5 × 10 mm screen weather pile','فرش سلك ٥ × ١٠ مم','mm','K 2227'],
];
export const tangoAccessories=stock.map(([code,name,nameAr,unit,compatible])=>({system:'TANGO',code,name,nameAr,unit,compatible,
  source:tangoSource,locator:'PDF pp. 20–24'}));

// Counts and gross procurement lengths are transcribed independently from the
// catalogue accessory schedules; they do not come from extrusion piece counts.
const layouts={
  2:{page:20,corners:12,rollers:4,dust:2,caps:4,stoppers:4,gasket:'4*W+4*H',pile:'4*W+6*H1',screenAngles:8},
  3:{page:21,corners:16,rollers:8,dust:4,caps:8,stoppers:4,gasket:'2*W+6*H',pile:'4*W+8*H',screenAngles:8},
  4:{page:23,corners:20,rollers:8,dust:4,caps:8,stoppers:6,gasket:'2*W+8*H',pile:'4*W+10*H',screenAngles:8},
  6:{page:24,corners:32,rollers:12,dust:8,caps:16,stoppers:6,gasket:'4*W+12*H',pile:'4*W+14*H',screenAngles:12},
};
export function tangoAccessoryLines(o,{below=false,movingHeight,barEdges=[],barLengths={},screen,tracks,meeting=false}={}){
  const n=Number(o.composition.leaves),base=layouts[n];
  if(!base)return [];
  const layout={...base};
  if(n===3&&meeting)Object.assign(layout,{dust:2,caps:4,stoppers:6});
  if(n===3&&tracks===3)Object.assign(layout,{page:22,corners:20,gasket:'4*W+6*H',screenAngles:12});
  const byCode=new Map(stock.map(item=>[item[0],item]));
  const row=(code,length,quantity)=>{
    const [,name,nameAr,unit,compatible]=byCode.get(code);
    return ['Accessory',name,code,length,'',quantity,'',tangoSource,'PDF p. '+layout.page,'','Catalogue table',unit,'','',compatible,'',nameAr,name,'tango|hardware|'+code];
  };
  const rows=[row('325','',layout.corners),row('570','',8*n),row('3266','',layout.rollers),row('3365','',layout.dust),
    row('3465','',layout.caps),row('3466','',layout.stoppers),row('3510','',2)];
  const gasket=n===2&&!below?'2*W+4*H':layout.gasket;
  rows.push(row('GT 0116',gasket,1),row('GT 0122',gasket,1),row('WS 7×7 R',layout.pile.replace(/\bH1\b/g,'('+movingHeight+')'),1));
  if(below)rows.push(row('310','',4));
  if(screen){
    rows.push(row('3601','',screen.count),row('573','',n===2?8:layout.screenAngles),
      row('GT 0181',n===2?'W+2*('+movingHeight+')':'W+4*H',1),row('WS 5×10',n===2?'2*W+4*('+movingHeight+')':'4*W+8*H',1));
  }
  const joints=barEdges.filter(side=>side==='top'||side==='bottom').reduce((sum,side)=>sum+['left','right'].filter(x=>barEdges.includes(x)).length,0);
  if(joints)rows.push(row('574','',joints*(below?2:1)));
  const length=Object.values(barLengths).reduce((sum,value)=>sum+value,0);
  if(length>0){rows.push(row('550','',Math.ceil(length/300)));if(n===2)rows.push(row('GT 0152',String(length),1));}
  return rows;
}
