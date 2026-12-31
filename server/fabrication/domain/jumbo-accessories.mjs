const source='Aluminum-Catalouges\\Jumbo 100 Catalogue.pdf';
const items=[
  ['320','Jumbo assembly corner','كورنة تجميع جامبو','pcs','J 1028,J 1039,J 1040'],
  ['310','Fixed frame corner','كورنة الحلق الثابت','pcs','SH 8045'],
  ['570','Sash assembly angle','زاوية تجميع الضلفة','pcs','J 1040'],
  ['572','Screen assembly angle','زاوية تجميع السلك','pcs','K 2227'],
  ['574','Perimeter bar assembly angle','زاوية تجميع البار','pcs','SH 8063,SH 8064.2,SH 8085,SH 8085.2,SH 8086.2'],
  ['3295','Jumbo roller kit','طقم عجل جامبو','set','J 1040'],
  ['3331','Jumbo leaf stopper','مصد ضلفة جامبو','pcs','J 1028,J 1039,J 1040'],
  ['3395','Dust preventer','مانع أتربة','pcs','J 1028,J 1039'],
  ['3495','Interlock blade cover','غطاء سكينة التعشيق','pcs','J 1050'],
  ['3496','Anti-lift device','مانع رفع الضلفة','pcs','J 1040'],
  ['3497','Leaf guide','دليل حركة الضلفة','pcs','J 1040'],
  ['3510','Drain outlet cover','غطاء تصريف مياه','pcs','J 1028,J 1039'],
  ['GT 111','4-channel gasket','كاوتش ٤ خطوط','mm','J 1028,J 1039,J 1040'],
  ['GT 124','Glass gasket','كاوتش الزجاج','mm','J 1040'],
  ['GT 142','Interlock gasket','كاوتش سكينة التعشيق','mm','J 1050'],
  ['F 710','10 × 7 mm pile weatherstrip','فرش ١٠ × ٧ مم','mm','J 1040'],
  ['550','Perimeter bar clip','كلبس البار','pcs','SH 8063,SH 8064.2,SH 8085,SH 8085.2,SH 8086.2'],
];

export const jumboAccessories=items.map(([code,name,nameAr,unit,compatible])=>({system:'JUMBO',code,name,nameAr,unit,compatible,
  source,locator:'PDF pp. 17–21'}));

const schedules={
  2:{page:17,roller:1,stopper:4,dust:2,lift:2,glass:'4*W+4*H',pile:'4*W+8*H1'},
  3:{page:18,roller:2,stopper:4,dust:4,lift:2,glass:'2*W+6*H',pile:'4*W+12*H'},
  4:{page:20,roller:2,stopper:6,dust:4,lift:4,glass:'2*W+8*H',pile:'4*W+14*H'},
  6:{page:21,roller:3,stopper:6,dust:8,lift:3,glass:'2*W+12*H',pile:'4*W+22*H'},
};
export function jumboAccessoryLines(opening,{barEdges=[],barLengths={},sashHeight='',movingHeight='',fixedBelow=false}={}) {
  const n=opening.composition.leaves;
  const config=schedules[n];
  if(!config)return [];
  const {page,roller,stopper,dust,lift,glass,pile}=config;
  const locator=`PDF p. ${page}`;
  const byCode=new Map(items.map(row=>[row[0],row]));
  const row=(code,length,quantity)=>{
    const [,name,nameAr,unit,compatible]=byCode.get(code);
    return ['Accessory',name,code,length,'',quantity,'',source,locator,'','Catalogue formula',unit,'','',compatible,'',nameAr,name,'jumbo|'+code];
  };
  const rows=[row('320','',4+4*n),row('570','',8*n),row('3295','',roller),row('3331','',stopper),row('3395','',dust),row('3495','',2*n),
    row('3496','',lift),row('3497','',2*n),row('3510','',2),row('GT 111',glass,1),row('GT 124',glass,1),row('GT 142',`(${sashHeight})*N`,1),
    row('F 710',pile.replace(/\bH1\b/g,fixedBelow?`(${movingHeight})`:'H'),1)];
  if(fixedBelow)rows.push(row('310','',4));
  if(opening.selection.screen)rows.push(row('572','',n===2?8:n===6?12:4));
  const joints=barEdges.reduce((count,side)=>count+((side==='top'||side==='bottom')?['left','right'].filter(x=>barEdges.includes(x)).length:0),0);
  if(joints)rows.push(row('574','',joints));
  const totalBarLength=Object.values(barLengths).reduce((total,length)=>total+length,0);
  if(totalBarLength>0)rows.push(row('550','',Math.ceil(totalBarLength/300)));
  return rows;
}
