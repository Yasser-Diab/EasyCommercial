const mini='P.S. Mini / 6600';
const big='P.S. Big / 9600';
const jumboSource='Aluminum-Catalouges\\Jumbo 100 Catalogue.pdf';
const miniSource='Aluminum-Catalouges\\كتالوجات الوميتال  PS6600-min.pdf';
const bigSource='Aluminum-Catalouges\\كتالوجات قطاعات الوميتال ps 9600.pdf';
export const psFixedSource='EL HANDASIA(Output Folder)\\ديارنا ع 1_207_PS Mini_2026-11-14.xlsm';
export const psSubframeSource='https://www.alusina.com/catalogue';

const part=(code,en,ar,fields={})=>({code,en,ar,...fields});
const frame=(code,en,ar,tracks,locator,fields={})=>part(code,en,ar,{tracks,locator,...fields});
const bars=(code,en,ar,rise,allowance,frames,locator)=>part(code,en,ar,{rise,allowance,frames,locator});
const single=(code,locator)=>part(code,'Leaf for single glazing','قطاع ضلفة للزجاج المفرد',{locator});
const double=(code,locator)=>part(code,'Leaf for insulating glass','قطاع ضلفة للزجاج المزدوج',{locator});
const blade=(code,locator)=>part(code,'Sliding interlock blade','سكينة تعشيق للضلفة',{locator});
const subframes=[
  part('2214','Square box 40 × 40 mm','علبة عدل ٤٠ × ٤٠ مم',{face:40}),
  part('2214/A','Single-wall square box 40 × 40 mm','علبة عدل مفردة ٤٠ × ٤٠ مم',{face:40}),
  part('2212','Square box 30 × 30 mm','علبة عدل ٣٠ × ٣٠ مم',{face:30}),
  part('AV25','Single-wall square box 30 × 30 mm','علبة عدل مفردة ٣٠ × ٣٠ مم',{face:30}),
  part('AV571','Rounded box 40 × 40 mm','علبة دوران مفردة ٤٠ × ٤٠ مم',{face:40}),
  part('MG-120','Rounded plain box 40 × 40 mm','علبة دوران سادة ٤٠ × ٤٠ مم',{face:40}),
  part('2324','Rectangular box 80 × 20 mm','علبة ٨٠ × ٢٠ مم'),
  part('2321','Rectangular box 100 × 20 mm','علبة ١٠٠ × ٢٠ مم'),
  part('2333','Rectangular box 80 × 40 mm','علبة ٨٠ × ٤٠ مم'),
  part('AV-57','Rectangular box 40 × 20 mm','علبة ٤٠ × ٢٠ مم'),
].map(x=>({...x,source:psSubframeSource,allowance:0}));

export const psGuidedParts={
  [mini]:{
    frames:[
      frame('PS6600','2-track frame without bar','حلق مسارين بدون بار',2,'Catalogue pp. 3, 8, 12–13',{face:33}),
      frame('PS6601','2-track frame with built-in bar','حلق مسارين ببار مدمج',2,'Catalogue pp. 2, 7',{face:33,integrated:true,plain:'PS6600',rise:50,allowance:100}),
      frame('PS6620','3-track frame without bar','حلق ثلاثة مسارات بدون بار',3,'Catalogue pp. 3, 10',{face:33}),
      frame('PS6621','2 moving tracks + screen, built-in bar','حلق مسارين للضلف ومسار سلك ببار مدمج',2,'Catalogue p. 5',{face:33,integrated:true,plain:'PS6622',rise:50,allowance:100,screen:true}),
      frame('PS6622','2 moving tracks + screen, without bar','حلق مسارين للضلف ومسار سلك بدون بار',2,'Catalogue p. 4',{face:33,screen:true}),
      frame('PS6651','2 moving tracks + screen, rounded built-in bar','حلق مسارين للضلف ومسار سلك ببار مدمج منحني',2,'Catalogue p. 4',{face:33,integrated:true,plain:'PS6622',rise:50,allowance:100,screen:true}),
      frame('PS6652','2 moving tracks + screen, straight built-in bar','حلق مسارين للضلف ومسار سلك ببار مدمج عدل',2,'Catalogue p. 5',{face:33,integrated:true,plain:'PS6622',rise:50,allowance:100,screen:true}),
    ],
    leaves:[single('PS6602','Catalogue pp. 2, 7, 9–10'),double('PS6607','Catalogue pp. 3, 8, 12–13')],
    bars:[bars('PS5626','Clip-on perimeter bar','بار منفصل بالكلبس',63,100,['PS6600'],'Catalogue pp. 8, 12–13; profile dimension on PS9600 catalogue p. 4')],
    blades:[blade('PS6603','Catalogue pp. 2, 9, 12–13')],
    fixed:[part('PS6648','Small fixed frame','حلق ثابت صغير',{locator:'Catalogue p. 3',face:52,glassDeduction:75})],
    subframes,pack:'PSM',source:miniSource,
  },
  [big]:{
    frames:[
      frame('PS9601','2-track frame without bar','حلق مسارين بدون بار',2,'Catalogue pp. 2, 8, 12–13',{face:46.8}),
      frame('PS9020','3-track frame without bar','حلق ثلاثة مسارات بدون بار',3,'Catalogue pp. 3, 14',{face:33}),
      frame('PS9642','2 moving tracks + screen, rounded built-in bar','حلق مسارين للضلف ومسار سلك ببار مدمج منحني',2,'Catalogue p. 5',{face:46.8,integrated:true,plain:'PS9632',rise:55.2,allowance:108,screen:true}),
      frame('PS9652','2 moving tracks + screen, straight built-in bar','حلق مسارين للضلف ومسار سلك ببار مدمج عدل',2,'Catalogue p. 6',{face:46.8,integrated:true,plain:'PS9632',rise:55.2,allowance:108,screen:true}),
      frame('PS9631','Narrow 2-track frame without bar','حلق ضيق بمسارين بدون بار',2,'Catalogue p. 5',{face:46.8}),
      frame('PS9632','2 moving tracks + screen without bar','حلق مسارين للضلف ومسار سلك بدون بار',2,'Catalogue p. 2',{face:46.8,screen:true,cutBasis:'PS9601'}),
      frame('PS9633','Reduced-width frame with screen guide','حلق أضيق بدليل للسلك',2,'Catalogue p. 6',{face:46.7,screen:true}),
      frame('PS9621','2-track frame with separate running rails and screen guide','حلق مسارين بسكك منفصلة ودليل للسلك',2,'Catalogue pp. 7, 10',{face:46.8,screen:true,rail:true}),
      frame('PS9021','3-track base for separate running rails','حلق ثلاثة مسارات لسكك منفصلة',3,'Catalogue p. 7',{rail:true}),
    ],
    leaves:[single('PS9602','Catalogue pp. 2, 8–10, 12–14'),double('PS9607','Catalogue pp. 2, 10')],
    bars:[
      bars('PS9604','Rounded clip-on perimeter bar','بار بومبيه منفصل بالكلبس',68,110,['PS9601','PS9632'],'Catalogue pp. 2, 8, 12–13; PS9632 has the same frame/bar socket as PS9601'),
      bars('PS5626','Clip-on perimeter bar','بار منفصل بالكلبس',63,100,['PS9020'],'Catalogue p. 14'),
      bars('PS9623','Rounded clip-on bar for separate-track frame','بار بومبيه منفصل لحلق السكك المنفصلة',68,null,['PS9621'],'Catalogue pp. 3, 10'),
    ],
    blades:[blade('PS9603','Catalogue pp. 3, 9, 12–14')],
    fixed:[part('PS5606','Large fixed frame','حلق ثابت كبير',{face:53.5,locator:'Catalogue p. 4'}),part('PS6648','Small independent fixed frame','حلق ثابت صغير مستقل',{face:52,glassDeduction:75,source:miniSource,locator:'Catalogue p. 3'})],
    subframes,pack:'PSB',source:bigSource,
  },
  JUMBO:{
    frames:[
      frame('J 1028','2-track frame without bar or screen','حلق مسارين بدون بار أو سلك',2,'PDF pp. 3, 12–15',{face:42,leaves:[2,3,4]}),
      frame('J 1026','2-track frame with straight built-in bar','حلق مسارين ببار عدل مدمج',2,'PDF p. 6',{face:42,integrated:true,plain:'J 1028.9',rise:54,allowance:107,leaves:[2,4]}),
      frame('J 1026.2','2-track frame with rounded built-in bar','حلق مسارين ببار بومبيه مدمج',2,'PDF p. 6',{face:42,integrated:true,plain:'J 1028.9',rise:54,allowance:107,leaves:[2,4]}),
      frame('J 1028.9','Lightweight 2-track frame without bar','حلق مسارين خفيف بدون بار',2,'PDF p. 3',{face:42,leaves:[2,4]}),
      frame('J 1027','Narrow 2-track frame without bar','حلق مسارين ضيق بدون بار',2,'PDF p. 3',{face:42,leaves:[2,4]}),
      frame('J 1038','2-track frame for separate rails','حلق مسارين لسكك منفصلة',2,'PDF p. 3',{face:42,rail:true,leaves:[2,4]}),
      frame('J 1031','2-track frame with screen guide','حلق مسارين بسلك بدون بار',2,'PDF p. 5',{face:42,screen:true,leaves:[2,4]}),
      frame('J 1031.9','Lightweight 2-track frame with screen guide','حلق مسارين خفيف بسلك بدون بار',2,'PDF p. 5',{face:42,screen:true,leaves:[2,4]}),
      frame('J 1025','2-track frame with screen and straight bar','حلق مسارين بسلك وبار عدل مدمج',2,'PDF p. 7',{face:42,screen:true,integrated:true,plain:'J 1031.9',rise:54,allowance:107,leaves:[2,4]}),
      frame('J 1025.2','2-track frame with screen and curved bar','حلق مسارين بسلك وبار بومبيه مدمج',2,'PDF p. 7',{face:42,screen:true,integrated:true,plain:'J 1031.9',rise:54,allowance:107,leaves:[2,4]}),
      frame('J 1039','3-track frame with replaceable rails','حلق ثلاثة مسارات بسكك قابلة للاستبدال',3,'PDF pp. 4, 16',{face:42,leaves:[6]}),
    ],
    leaves:[single('J 1040','PDF pp. 9, 12–16'),single('J 1040.3','PDF p. 9'),single('J 1044','PDF p. 9'),
      part('J 1044.1','Single-glazing leaf with finger pull','قطاع ضلفة للزجاج المفرد بمقبض مدمج',{locator:'PDF p. 9'}),
      double('J 1042','PDF p. 10'),double('J 1043','PDF p. 10'),double('J 1045','PDF p. 10'),
      part('J 1045.1','Insulating-glass leaf with finger pull','قطاع ضلفة للزجاج المزدوج بمقبض مدمج',{locator:'PDF p. 10'})],
    bars:[
      bars('SH 8063','Straight 30 mm clip-on bar','بار عدل منفصل ٣٠ مم',30,60,['J 1028'],'PDF p. 12'),
      bars('SH 8064.2','Rounded 30 mm clip-on bar','بار بومبيه منفصل ٣٠ مم',30,60,['J 1028'],'PDF p. 12'),
      bars('SH 8085','Straight nominal 50 mm clip-on bar','بار عدل منفصل ٥٠ مم',50,108,['J 1028'],'PDF p. 12'),
      bars('SH 8085.2','Rounded nominal 50 mm clip-on bar','بار بومبيه منفصل ٥٠ مم',50,108,['J 1028'],'PDF p. 12'),
      bars('SH 8086.2','Rounded 70 mm clip-on bar','بار بومبيه منفصل ٧٠ مم',70,140,['J 1028'],'PDF p. 12'),
    ],
    blades:[blade('J 1050','PDF pp. 11–16'),part('J 1052','Curved sliding interlock blade','سكينة تعشيق منحنيّة',{locator:'PDF p. 11'})],
    fixed:[part('SH 8045','Jumbo fixed frame','حلق ثابت جامبو',{locator:'PDF p. 12',glassDeduction:78})],
    screens:[part('K 2227','Sliding screen sash','ضلفة سلك',{frames:['J 1028'],leaf:'J 1040',leaves:[2],fixed:'below',
      min:1,max:1,defaultCount:1,locator:'PDF p. 12'})],
    subframes,leafCounts:[2,3,4,6],pack:'JUM',source:jumboSource,sashFace:86,
  },
};
