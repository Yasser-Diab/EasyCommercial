export const tangoSource='Aluminum-Catalouges\\TANGO 60 Catalogue.pdf';

const item=(code,en,ar,fields={})=>({code,en,ar,...fields});
const frame=(code,en,ar,tracks,page,fields={})=>item(code,en,ar,{tracks,source:tangoSource,locator:'PDF p. '+page,face:46,catalogueOnly:true,...fields});
const integrated=(rise,plain,fields={})=>({integrated:true,rise,allowance:2*rise,plain,...fields});
const trim=(code,rise,rounded)=>item(code,
  (rounded?'Rounded ':'Straight ')+rise+' mm clip-on perimeter bar',
  (rounded?'بار بومبيه منفصل ':'بار عدل منفصل ')+rise+' مم',
  {rise,allowance:rise===30?60:108,frames:['TG 6028','TG 6038'],source:tangoSource,locator:'PDF pp. 14–17, 19'});

export const tangoGuidedParts={
  source:tangoSource,pack:'TAN',leafCounts:[2,3,4,6],sashFace:67,supportsScreen:true,
  frames:[
    frame('TG 6028','2-track frame without bar','حلق مسارين بدون بار',2,6,{catalogueOnly:false,leaves:[2,3,4]}),
    frame('TG 6020','2-track frame with rounded integrated bar and screen guide','حلق مسارين بدليل سلك وبار مدمج منحني',2,3,integrated(30,'TG 6028',{screen:true,catalogueOnly:false,leaves:[2]})),
    frame('TG 6038','3-track frame without bar','حلق ثلاثة مسارات بدون بار',3,10,{catalogueOnly:false,leaves:[3,6]}),
    frame('TG 6012','Narrow 2-track frame with straight integrated bar','حلق ضيق بمسارين وبار مدمج عدل',2,8,integrated(30,'TG 6027')),
    frame('TG 6013','Narrow 2-track frame with screen guide and 30 mm bar','حلق ضيق بمسارين ودليل سلك وبار ٣٠ مم',2,3,integrated(30,null,{screen:true})),
    frame('TG 6015','Narrow 2-track frame with screen guide and 54 mm bar','حلق ضيق بمسارين ودليل سلك وبار ٥٤ مم',2,3,integrated(54,null,{screen:true})),
    frame('TG 6019.3','2-track frame with internal screen guide and curved bar','حلق مسارين بدليل سلك داخلي وبار منحني',2,3,integrated(54,'TG 6029',{screen:true})),
    frame('TG 6022','2-track frame with 30 mm straight integrated bar','حلق مسارين ببار مدمج عدل ٣٠ مم',2,8,integrated(30,'TG 6028')),
    frame('TG 6023','2-track frame with screen guide, without bar','حلق مسارين بدليل سلك بدون بار',2,7,{screen:true}),
    frame('TG 6023-9','Light 2-track frame with screen guide, without bar','حلق خفيف بمسارين ودليل سلك بدون بار',2,7,{screen:true}),
    frame('TG 6024','2-track frame with screen guide and 30 mm straight bar','حلق مسارين بدليل سلك وبار عدل ٣٠ مم',2,4,integrated(30,'TG 6023',{screen:true})),
    frame('TG 6025','2-track frame with screen guide and 54 mm straight bar','حلق مسارين بدليل سلك وبار عدل ٥٤ مم',2,4,integrated(54,'TG 6023',{screen:true})),
    frame('TG 6025.2','2-track frame with screen guide and 54 mm curved bar','حلق مسارين بدليل سلك وبار منحني ٥٤ مم',2,4,integrated(54,'TG 6023',{screen:true})),
    frame('TG 6026','2-track frame with 54 mm straight integrated bar','حلق مسارين ببار مدمج عدل ٥٤ مم',2,8,integrated(54,'TG 6028')),
    frame('TG 6027','Narrow 2-track frame without bar','حلق ضيق بمسارين بدون بار',2,6),
    frame('TG 6029','2-track frame with internal screen guide, without bar','حلق مسارين بدليل سلك داخلي بدون بار',2,7,{screen:true,rail:true}),
    frame('TG 6030','Narrow 2-track frame with separate rails','حلق ضيق بمسارين وسكك منفصلة',2,6,{rail:true}),
    frame('TG 6031','2-track frame with separate rails','حلق مسارين بسكك منفصلة',2,6,{rail:true}),
    frame('TG 6032.2','2-track frame with 30 mm curved integrated bar','حلق مسارين ببار مدمج منحني ٣٠ مم',2,9,integrated(30,'TG 6031',{rail:true})),
    frame('TG 6033.2','2-track frame with 54 mm curved integrated bar','حلق مسارين ببار مدمج منحني ٥٤ مم',2,9,integrated(54,'TG 6031',{rail:true})),
    frame('TG 6033.3','2-track frame with 54 mm straight integrated bar','حلق مسارين ببار مدمج عدل ٥٤ مم',2,9,integrated(54,'TG 6031',{rail:true})),
    frame('TG 6035','2-track frame with screen guide and separate rails','حلق مسارين بدليل سلك وسكك منفصلة',2,7,{screen:true,rail:true}),
    frame('TG 6036.2','2-track frame with screen guide and 30 mm curved bar','حلق مسارين بدليل سلك وبار منحني ٣٠ مم',2,5,integrated(30,'TG 6035',{screen:true,rail:true})),
    frame('TG 6037.2','2-track frame with screen guide and 54 mm curved bar','حلق مسارين بدليل سلك وبار منحني ٥٤ مم',2,5,integrated(54,'TG 6035',{screen:true,rail:true})),
    frame('TG 6037.3','2-track frame with screen guide, separate rails and 54 mm curved bar','حلق مسارين بدليل سلك وسكك منفصلة وبار منحني ٥٤ مم',2,5,integrated(54,'TG 6035',{screen:true,rail:true})),
    frame('TG 6039','3-track frame with separate rails','حلق ثلاثة مسارات بسكك منفصلة',3,10,{rail:true}),
    frame('TG 6082','3-track frame with two screen guides, without bar','حلق ثلاثة مسارات بدليلي سلك بدون بار',3,11,{screen:true}),
    frame('TG 6083','3-track frame with two screen guides and integrated bar','حلق ثلاثة مسارات بدليلي سلك وبار مدمج',3,11,integrated(30,'TG 6082',{screen:true})),
  ],
  leaves:[
    item('TG 6040','Single-glazed sliding sash','قطاع ضلفة للزجاج المفرد',{face:67,locator:'PDF pp. 12, 14–19'}),
    item('TG 6040.3','Curved single-glazed sliding sash','قطاع ضلفة منحني للزجاج المفرد',{face:67,catalogueOnly:true,locator:'PDF p. 12'}),
    item('TG 6042','Double-glazed sliding sash','قطاع ضلفة للزجاج المزدوج',{face:67,catalogueOnly:true,locator:'PDF p. 12'}),
    item('TG 6042.1','Double-glazed sliding sash with finger pull','قطاع ضلفة للزجاج المزدوج بمقبض',{face:67,catalogueOnly:true,locator:'PDF p. 12'}),
  ],
  bars:[trim('SH 8083',30,false),trim('SH 8083.2',30,true),trim('SH 8085',50,false),trim('SH 8085.2',50,true)],
  blades:[
    item('TG 6050','Sliding interlock blade','سكينة تعشيق',{locator:'PDF pp. 13–19'}),
    item('TG 6055','Rounded sliding interlock blade','سكينة تعشيق منحنيّة',{catalogueOnly:true,locator:'PDF p. 13'}),
  ],
  fixed:[item('TG 6045','Lower fixed frame','حلق الثابت السفلي',{locator:'PDF pp. 13–14',glassDeduction:78})],
  middles:[item('TG 6095','Meeting profile','قطاع التقابل',{locator:'PDF pp. 13, 16, 18–19'}),
    item('TG 6070','Single-glazed sash transom','قاطع للضلفة المفردة',{locator:'PDF pp. 13, 17'})],
  screens:[
    item('K 2227','Tango 60 screen sash','ضلفة سلك',{frames:['TG 6028','TG 6020'],leaf:'TG 6040',leaves:[2],fixed:'below',defaultCount:1,min:1,max:1,locator:'PDF p. 14'}),
    item('K 2227','Tango 60 screen sash','ضلفة سلك',{frames:['TG 6028'],leaf:'TG 6040',leaves:[4],fixed:'none',defaultCount:2,min:2,max:2,locator:'PDF p. 18'}),
  ],
};
