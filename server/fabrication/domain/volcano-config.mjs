const slim='Volcano Slim family 2026';
const tv='Volcano TV200';
const anox='Volcano TV200 Anox';
const v44='Volcano 44';
const v70='Volcano 70';
const v120='Volcano 120';
const sources={
  [slim]:'Aluminum-Catalouges\\Dawlia 21\\Slim Catalogue 2026 .pdf',
  [tv]:'Aluminum-Catalouges\\Dawlia 21\\Catalogs\\TV 200 SLIDING.pdf',
  [anox]:'Aluminum-Catalouges\\Dawlia 21\\Catalogs\\TV 200 ANOX SLIDING.pdf',
  [v44]:'Aluminum-Catalouges\\Dawlia 21\\Catalogs\\VOLCANO 44.pdf',
  [v70]:'Aluminum-Catalouges\\Dawlia 21\\Catalogs\\volcano 70.pdf',
  [v120]:'Aluminum-Catalouges\\Dawlia 21\\Catalogs\\volcano 120.pdf',
};

const profile=(code,en,ar,extra={})=>({code,en,ar,...extra});
const narrow=profile('DW 12312/A','Square interlock','قطاع تعشيق مربع');
const curved=profile('DW 12313/A','Curved interlock','قطاع تعشيق منحني');
const tvOptions=(code2,code3)=>({
  frames:[
    profile(code2,'2-track frame','حلق مسارين',{tracks:2,leaves:[2,4],face:52.7}),
    profile(code3,'3-track frame','حلق ثلاثة مسارات',{tracks:3,leaves:[3],face:52.7}),
  ],
  leaves:[profile('TV 2200','Thermally broken sash','قطاع ضلفة بعازل حراري',{face:90})],
  middles:[narrow,curved],
  bars:[],
  blades:[],
  leafCounts:[2,3,4],
});

const classicSystems={
  [v70]:{frame:['DW 70100','DW 70109'],leaf:'DW 70200',middle:['DW 70312','DW 70313','DW 70314'],
    rollers:['ALC 21100','ALC 21101'],caps:['ALC 25100','ALC 25101'],heightDeduction:74,glassHeight:180,
    layouts:{2:{page:24,head:[-7,-27],glass:218,middles:2},3:{page:26,head:[54,42],glass:261,middles:4},4:{page:25,head:[52,6],glass:370,middles:4}}},
  [v120]:{frame:['DW 12100','DW 12109'],leaf:'DW 12200/A',middle:['DW 12312/A','DW 12313/A','DW 12314/A'],
    rollers:['ALC 31100','ALC 31101'],caps:['ALC 35100','ALC 35101'],heightDeduction:85,glassHeight:234,
    layouts:{2:{page:24,head:[-5,-21],glass:296,middles:2},3:{page:26,head:[70,35],glass:362,middles:4},4:{page:25,head:[66,35],glass:520,middles:4}}},
};
const classicOptions=(system,g)=>({
  source:sources[system],
  frames:[
    profile(g.frame[0],'2-track sliding frame','حلق جرار مسارين',{tracks:2,leaves:[2,4],locator:'PDF pp. 24–25'}),
    profile(g.frame[1],'3-track sliding frame','حلق جرار ثلاثة مسارات',{tracks:3,leaves:[3],locator:'PDF p. 26'}),
  ],
  leaves:[profile(g.leaf,'Sliding sash','قطاع ضلفة جرار',{locator:'PDF pp. 24–26'})],
  middles:[profile(g.middle[0],'Flat interlock','قطاع تعشيق عدل'),profile(g.middle[1],'Curved interlock','قطاع تعشيق منحني')],
  bars:[],blades:[],leafCounts:[2,3,4],
});

export const volcanoGuidedParts={
  [slim]:{
    source:sources[slim],
    frames:[
      profile('VS-10152','2 moving tracks + screen track','مساران للضلف ومسار للسلك',{tracks:2,leaves:[2,4],face:41}),
      profile('VS-10158','3 moving tracks + screen track','ثلاثة مسارات للضلف ومسار للسلك',{tracks:3,leaves:[3],face:41}),
      profile('VS-10157','4 moving tracks','أربعة مسارات للضلف',{tracks:4,leaves:[4],face:41}),
    ],
    leaves:[profile('VS-10200','Slim sliding sash','قطاع ضلفة جرار سليم',{face:78.5})],
    middles:[],
    bars:[profile('DW-120302','50 mm flat architrave','برواز مسطح 50 مم',{
      rise:50,allowance:50,frames:['VS-10152','VS-10158','VS-10157'],
    })],
    blades:[],
    leafCounts:[2,3,4],supportsScreen:true,
  },
  [tv]:{...tvOptions('TV 2100','TV 2102'),source:sources[tv]},
  [anox]:{...tvOptions('TV 2300','TV 2302'),source:sources[anox]},
  [v70]:classicOptions(v70,classicSystems[v70]),
  [v120]:classicOptions(v120,classicSystems[v120]),
  [v44]:{
    source:sources[v44],
    frames:[profile('DW 44100','Casement window frame','حلق شباك مفصلي',{face:47.2,leaves:[1,2]})],
    leaves:[profile('DW 44200','Casement sash','قطاع ضلفة مفصلية',{face:63.1})],
    middles:[],
    bars:[],
    blades:[],
    leafCounts:[1,2],
  },
};

export function glassThickness(spec) {
  const text=String(spec||'').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16));
  const makeup=text.match(/(?:^|\s)(\d+(?:\s*\+\s*\d+){1,3})(?:\s|$|mm|مم)/i);
  if(makeup)return makeup[1].split('+').reduce((sum,n)=>sum+Number(n),0);
  const explicit=text.match(/(\d+(?:[.,]\d+)?)\s*(?:mm\b|مم)/i);
  return explicit?Number(explicit[1].replace(',','.')):null;
}
const slimGlazing=new Map([[6,['MG-111','MG-121']],[21,['MG-121','MG-121']],[24,['MG-120','MG-120']]]);
volcanoGuidedParts[slim].glazingThicknesses=[...slimGlazing.keys()];

const slimInterlockA=profile('VS-10312','Slim middle stile','قائم أوسط سليم');
const slimInterlockB=profile('VS-10316','Slim middle stile with handle','قائم أوسط سليم بمقبض');
const slimMeetingA=profile('VS-10314','Left meeting stile','قائم التلاقي الأيسر');
const slimMeetingB=profile('VS-10315','Right meeting stile','قائم التلاقي الأيمن');
const slimLayouts={
  2:{page:59,section:41,rail:'(W-47)/2',glass:[[184,2]],middles:1,screen:'(W-150)/2'},
  3:{page:63,section:43,rail:'(W-35.4)/3',glass:[[240,2],[70,1]],middles:2},
  4:{page:69,section:46,rail:'(W-23)/4',glass:[[300,2],[71,2]],middles:3},
};
const slimTwoTrackFour={
  page:65,section:44,rail:'(W-60)/4',glass:[[336,2],[100,2]],
  middles:4,meeting:true,adaptor:[['(W-380)/4',4],['(W-60)/4',4],['H-220',8]],
};
const tvLayouts={
  2:{pages:[32,33],rail:[-5,-21],glass:[312,324],middles:2},
  3:{pages:[34,35],rail:[70,35],glass:[385,425],middles:4},
  4:{pages:[36,null],rail:[66,35],glass:[540,580],middles:4},
};

const sided={top:['Top','علوي'],bottom:['Bottom','سفلي'],left:['Left','يسار'],right:['Right','يمين']};
const adjacent={top:['left','right'],bottom:['left','right'],left:['top','bottom'],right:['top','bottom']};

function componentRows(system,page){
  const src=sources[system];
  const cutLoc='PDF p. '+page;
  const profile=(group,key,en,ar,code,length,count,angle,datum)=>[
    'Profile',en,code,length,'',count,angle,src,cutLoc,'','Catalogue table','mm',datum,'','',group,ar,en,key,
  ];
  const glass=(key,en,ar,width,height,count)=>[
    'Glazing',en,'',width,height,count,'',src,cutLoc,'','Catalogue table','mm × mm','','','','leafGlass',ar,en,key,
  ];
  return {profile,glass};
}

function frameRows(make,code){
  return [
    make('frame','frame-width','Frame horizontal','رأس الحلق',code,'W',2,'45 / 45','Long point'),
    make('frame','frame-height','Frame vertical','قائم الحلق',code,'H',2,'45 / 45','Long point'),
  ];
}

function trimRows(make,s,allowance){
  const sides=Object.keys(sided).filter(side=>s.sides?.includes(side));
  return sides.map(side=>{
    const n=adjacent[side].filter(edge=>sides.includes(edge)).length;
    const axis=['top','bottom'].includes(side)?'W':'H';
    const total=n*allowance+Number(s.barSideAdjustments?.[side]||0);
    const formula=total?axis+(total<0?'':'+')+total:axis;
    const [en,ar]=sided[side];
    const a=sides.includes(adjacent[side][0])?'45':'90';
    const b=sides.includes(adjacent[side][1])?'45':'90';
    return make('trim','architrave-'+side,en+' flat architrave','برواز مسطح '+ar,s.bar,formula,1,a+' / '+b,n?'Long point':'Square');
  });
}

function slimRecipe(o,frame,leaf){
  const s=o.selection, n=Number(o.composition.leaves);
  const layout=n===4&&frame.tracks===2?slimTwoTrackFour:slimLayouts[n];
  const {profile:cut,glass}=componentRows(slim,layout.page);
  const rows=[
    ...frameRows(cut,frame.code),
    cut('leaf','sash-rail-edge','Outside sash rail','رأس الضلفة الطرفية',leaf.code,layout.rail,4,'45 / 90','Long point'),
    ...(n>2?[cut('leaf','sash-rail-middle','Middle sash rail','رأس الضلفة الوسطى',leaf.code,layout.rail,2*n-4,'90 / 90','Square')]:[]),
    cut('leaf','sash-stile-edge','Outside sash stile','قائم الضلفة الطرفية',leaf.code,'H-63',2,'45 / 45','Long point'),
    ...(layout.meeting?[slimInterlockA]:[slimInterlockA,slimInterlockB]).map(item=>
      cut('middle','middle-'+item.code,item.en,item.ar,item.code,'H-93',layout.middles,'90 / 90','Square')),
    ...(layout.meeting?[slimMeetingA,slimMeetingB].map(item=>
      cut('middle','meeting-'+item.code,item.en,item.ar,item.code,'H-93',1,'90 / 90','Square')):[]),
    ...(layout.adaptor||[]).map(([length,count],i)=>
      cut('leaf','adaptor-'+i,i===2?'Vertical glazing adaptor':'Horizontal glazing adaptor',
        i===2?'مهايئ زجاج رأسي':'مهايئ زجاج أفقي','VS-10317',length,count,'90 / 90','Square')),
    ...layout.glass.map(([deduction,qty],i)=>glass('glass-'+i,i?'Middle sash glass':'Outside sash glass',i?'زجاج الضلف الوسطى':'زجاج الضلف الطرفية',
      '(W-'+deduction+')/'+n,'H-185',qty)),
  ];
  const issues=[],issueIds=[];
  const issue=(id,message)=>{issues.push(message);issueIds.push(id);};
  const trim=volcanoGuidedParts[slim].bars.find(part=>part.code===s.bar&&part.frames.includes(frame.code));
  const barRise=s.barRise??trim?.rise??null;
  const barAllowance=s.barAllowance??barRise;
  if(s.screen&&layout.screen){
    rows.push(
      cut('screen','screen-rail','Screen sash rail','رأس ضلفة السلك','VS-10403',layout.screen,2,'90 / 90','Square'),
      cut('screen','screen-stile','Screen sash stile','قائم ضلفة السلك','VS-10404','H-63',2,'90 / 90','Square'),
      cut('screen','screen-cover-rail','Screen rail cover','غطاء رأس ضلفة السلك','MC-2281',layout.screen,2,'90 / 90','Square'),
      cut('screen','screen-cover-stile','Screen stile cover','غطاء قائم ضلفة السلك','MC-2281','H-63',2,'90 / 90','Square'),
    );
  } else if(s.screen) issue('screen','No verified screen cut list for this combination');
  if(s.sides?.length){
    if(trim)rows.push(...trimRows(cut,s,barAllowance));
    else issue('barSelection','Choose a separate perimeter bar to match the selected sides');
  }
  if(!['47012','47013'].includes(s.roller))issue('roller','Choose a roller for the calculated sash weight');
  const specifiedThickness=glassThickness(o.glass);
  const thickness=s.glazingThickness??specifiedThickness;
  const gasketCodes=slimGlazing.get(thickness);
  if(s.glazingThickness&&specifiedThickness&&s.glazingThickness!==specifiedThickness)
    issue('glazingThicknessMismatch','The selected gasket thickness differs from the glass specification');
  if(!gasketCodes)issue('glazingThickness','Choose the catalogue glass thickness for the sash gaskets');
  rows.push(...slimAccessoryRows(o,layout.page+1,layout,gasketCodes));
  return {recipe:recipe(slim,'VS26-P'+layout.page,layout.page,n,rows,layout.section),issues,issueIds,calculated:{barRise,barAllowance,glazingThickness:thickness}};
}

function tvRecipe(o,frame,leaf){
  const s=o.selection, system=s.system, n=Number(o.composition.leaves);
  const layout=tvLayouts[n];
  const middle=volcanoGuidedParts[system].middles.find(p=>p.code===s.middle);
  if(!middle)return {recipe:null,issues:['Choose the middle interlock profile'],issueIds:['middle']};
  const variant=middle===narrow?0:1;
  const page=system===anox?(n===4?35+variant:layout.pages[variant]-1):layout.pages[variant];
  if(!page)return unsupported();
  const {profile:cut,glass}=componentRows(system,page);
  const a=layout.rail[variant],rail='(W'+(a<0?'':'+')+a+')/'+n;
  const rows=[
    ...frameRows(cut,frame.code),
    cut('leaf','sash-rail','Sash horizontal','رأس الضلفة',leaf.code,rail,2*n,'45 / 45','Long point'),
    cut('leaf','sash-stile','Sash vertical','قائم الضلفة',leaf.code,'H-85',2*n,'45 / 45','Long point'),
    cut('middle','middle-'+middle.code,middle.en,middle.ar,middle.code,'H-85',layout.middles,'90 / 90','Square'),
    ...(n===4?[cut('middle','meeting','Central meeting stile','قائم التلاقي','DW 12314/A','H-85',1,'90 / 90','Square')]:[]),
    glass('glass','Sash glass','زجاج الضلف','(W-'+layout.glass[variant]+')/'+n,'H-236',n),
  ];
  const issues=s.sides?.length||s.screen?['No verified calculation for this combination']:[];
  return {recipe:recipe(system,(system===anox?'TV200A-P':'TV200-P')+page,page,n,rows),issues};
}

function classicRecipe(o,frame,leaf){
  const s=o.selection, n=Number(o.composition.leaves), config=classicSystems[s.system], layout=config.layouts[n];
  const middle=s.middle||config.middle[0], variant=config.middle.indexOf(middle);
  if(variant<0||variant>1)return unsupported();
  const {profile:cut,glass}=componentRows(s.system,layout.page);
  const offset=layout.head[variant], head='(W'+(offset<0?'':'+')+offset+')/'+n, stile='H-'+config.heightDeduction;
  const rows=[
    ...frameRows(cut,frame.code),
    cut('leaf','sash-rail','Sash horizontal','رأس الضلفة',leaf.code,head,2*n,'45 / 45','Long point'),
    cut('leaf','sash-stile','Sash vertical','قائم الضلفة',leaf.code,stile,2*n,'45 / 45','Long point'),
    cut('middle','interlock',variant?'Curved interlock':'Flat interlock',variant?'قطاع تعشيق منحني':'قطاع تعشيق عدل',middle,stile,layout.middles,'90 / 90','Square'),
    ...(n===4?[cut('middle','meeting','Central meeting stile','قائم التلاقي',config.middle[2],stile,1,'90 / 90','Square')]:[]),
    ...(variant===0?[glass('glass','Sash glass','زجاج الضلف','(W-'+layout.glass+')/'+n,'H-'+config.glassHeight,n)]:[]),
  ];
  const issues=[];
  if(variant)issues.push('The curved interlock needs a verified glass deduction');
  if(s.sides?.length||s.screen)issues.push('No verified calculation for this combination');
  const roller=volcanoGuidedParts[s.system].rollers.find(p=>p.code===s.roller);
  if(roller)rows.push(['Accessory',roller.en,roller.code,'','',2*n,'',sources[s.system],roller.locator,'','Catalogue table','pcs',
    '','',leaf.code,'',roller.ar,roller.en,'hardware-'+roller.code]);
  else issues.push('Choose a roller for the calculated sash weight');
  return {recipe:recipe(s.system,'V'+(s.system===v70?'70':'120')+'-P'+layout.page+(variant?'-C':''),layout.page,n,rows),
    issues,calculated:{middle}};
}

function casementRecipe(o,frame,leaf){
  const n=Number(o.composition.leaves), single=n===1;
  if(o.composition.swing!=='inward'||o.composition.handing?.some(x=>x.direction==='outward')||o.selection.sides?.length||o.selection.screen)
    return unsupported();
  const page=single?28:29;
  const {profile:cut,glass}=componentRows(v44,page);
  const rows=[
    ...frameRows(cut,frame.code),
    cut('leaf','sash-rail','Sash horizontal','رأس الضلفة',leaf.code,single?'W-45':'(W-52)/2',2*n,'45 / 45','Long point'),
    cut('leaf','sash-stile','Sash vertical','قائم الضلفة',leaf.code,'H-45',2*n,'45 / 45','Long point'),
    ...(!single?[cut('middle','meeting','Central meeting stile','قائم التلاقي','DW 44204','H-104',1,'90 / 90','Square')]:[]),
    cut('bead','bead-rail','Horizontal glazing bead','باكتة زجاج أفقي','DW 44401',single?'W-132':'(W-303)/2',2*n,'90 / 90','Square'),
    cut('bead','bead-stile','Vertical glazing bead','باكتة زجاج رأسي','DW 44401','H-170',2*n,'90 / 90','Square'),
    glass('glass','Sash glass','زجاج الضلف',single?'W-142':'(W-245)/2','H-142',n),
  ];
  return {recipe:recipe(v44,'V44-CAS-'+n,page,n,rows,null,'hinged'),issues:[]};
}

function recipe(system,id,page,leaves,items,section,mechanism='sliding'){
  const hinged=mechanism==='hinged';
  return {
    id,version:2,cat:hinged?'Hinged':'Sliding',system,automaticBasis:true,
    desc:leaves+(hinged?' leaf inward-opening casement':' panel sliding assembly'),
    descAr:(hinged?'شباك مفصلي للداخل ':'تكوين جرار ')+leaves+' ضلفة',
    basis:'Overall frame width and height',basisAr:'العرض والارتفاع الخارجيان للحلق',
    req:'W,H',src:sources[system],loc:'PDF p. '+page+(section?' · sections p. '+section:''),st:'Catalogue table',
    configuration:{mechanism,leaves,hasFixed:false,arch:false,...(hinged?{swing:'inward'}:{})},items,
  };
}

const unsupported=()=>({recipe:null,issues:['No verified calculation for this combination'],issueIds:['unsupportedCombination']});
export function resolveVolcanoSelection(o){
  const s=o.selection, options=volcanoGuidedParts[s?.system];
  if(!options)return unsupported();
  const n=Number(o.composition.leaves);
  if(o.composition.mechanism!==(s.system===v44?'hinged':'sliding')||Number(o.composition.arch)>0||
    Object.values(o.composition.fixed||{}).some(v=>Number(v)>0)||s.subframe)return unsupported();
  const frame=options.frames.find(x=>x.code===s.frame),leaf=options.leaves.find(x=>x.code===s.leaf);
  if(!frame||!leaf)return {recipe:null,issues:['Select a compatible frame and leaf profile'],issueIds:['profileSelection']};
  if(!frame.leaves.includes(n))return unsupported();
  if(s.system===v44)return casementRecipe(o,frame,leaf);
  if(classicSystems[s.system])return classicRecipe(o,frame,leaf);
  return s.system===slim?slimRecipe(o,frame,leaf):tvRecipe(o,frame,leaf);
}

const hardware=[
  {code:'MG-150',en:'Architrave gasket',ar:'جلدة البرواز',unit:'mm',byPanel:['2*H+W','2*H+W','2*H+W'],linked:['DW-120302']},
  {code:'MG-170',en:'Track gap gasket',ar:'جلدة فراغ المسار',unit:'mm',byPanel:['6*H+3*W','8*H+4*W','8*H+4*W'],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'42600',en:'Frame corner',ar:'زاوية تجميع الحلق',unit:'pcs',byPanel:[8,8,8],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'42100',en:'Sash corner',ar:'زاوية تجميع الضلفة',unit:'pcs',byPanel:[4,4,4],linked:['VS-10200']},
  {code:'VS-10322',en:'Sash-to-interlock connector',ar:'وصلة الضلفة بالتعشيق',unit:'pcs',byPanel:[4,8,12],linked:['VS-10200','VS-10312','VS-10316']},
  {code:'48302',en:'Frame alignment plate',ar:'صفيحة ضبط الحلق',unit:'pcs',byPanel:[4,4,4],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'48241',en:'Architrave and sash alignment angle',ar:'زاوية ضبط البرواز والضلفة',unit:'pcs',byPanel:[12,12,12],linked:['VS-10200','DW-120302']},
  {code:'48579',en:'Slim interlock dust guard',ar:'مانع أتربة للتعشيق السليم',unit:'set',byPanel:[1,2,3],linked:['VS-10312','VS-10316']},
  {code:'48580',en:'Vibration damper',ar:'مخمد اهتزاز',unit:'set',byPanel:[1,1.5,2],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'48529',en:'Drain cover',ar:'غطاء تصريف المياه',unit:'set',byPanel:[1,1.5,2],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'47038',en:'Slim interlock cover cap',ar:'غطاء نهاية قطاع التعشيق',unit:'set',byPanel:[1,2,3],linked:['VS-10312','VS-10316']},
  {code:'48585',en:'Small-handle cover cap',ar:'غطاء نهاية المقبض الصغير',unit:'set',byPanel:[1,2,3],linked:['VS-10316']},
  {code:'300000-A050',en:'Automatic side lock',ar:'قفل جانبي أوتوماتيكي',unit:'pcs',byPanel:[1,1,2],linked:['VS-10200']},
  {code:'503086',en:'Side-lock keeper',ar:'مقابل القفل الجانبي',unit:'pcs',byPanel:[1,1,2],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'48541',en:'Large shock absorber',ar:'مصد صدمات كبير',unit:'set',byPanel:[1,1,2],linked:['VS-10152','VS-10158','VS-10157']},
  {code:'48047',en:'Brush 7 × 7',ar:'فرش 7 × 7',unit:'mm',byPanel:['6*W+6*H','6*W+6*H','6*W+6*H'],linked:['VS-10200']},
  {code:'48554',en:'Brush 7 × 5',ar:'فرش 7 × 5',unit:'mm',byPanel:['2*H','4*H','6*H'],linked:['VS-10312','VS-10316']},
  {code:'MG-130',en:'Interlock shock absorber gasket',ar:'جلدة امتصاص صدمات التعشيق',unit:'mm',byPanel:['2*H','4*H','6*H'],linked:['VS-10312','VS-10316']},
];

const screenHardware=[
  {code:'VS-10405',en:'Screen sash corner',ar:'زاوية ضلفة السلك',unit:'pcs',qty:4,linked:['VS-10403','VS-10404']},
  {code:'47035',en:'Screen roller',ar:'رول ضلفة السلك',unit:'set',qty:.5,linked:['VS-10403']},
  {code:'48015',en:'Brush 5 × 5',ar:'فرش 5 × 5',unit:'mm',perimeter:3,linked:['VS-10403','VS-10404']},
  {code:'MG-160',en:'Screen mesh gasket',ar:'جلدة تثبيت شبكة السلك',unit:'mm',perimeter:1,linked:['VS-10403','VS-10404']},
];

const classicHardware=Object.entries(classicSystems).flatMap(([system,g])=>{
  const page=system===v70?35:36;
  const parts=[
    ...g.rollers.map((code,i)=>({code,en:i?'Double roller':'Single roller',ar:i?'رول مزدوج':'رول مفرد',unit:'pcs',linked:[g.leaf],locator:'PDF p. '+page})),
    ...g.caps.map((code,i)=>({code,en:i?'Curved interlock cap set':'Flat interlock cap set',ar:i?'طقم غطاء التعشيق المنحني':'طقم غطاء التعشيق العدل',
      unit:'set',linked:[g.middle[i]],locator:'PDF p. '+(page-1)})),
  ].map(p=>({...p,system,source:sources[system]}));
  volcanoGuidedParts[system].rollers=parts.slice(0,2);
  return parts;
});

export const volcanoAccessories=[...classicHardware,...[
  ...hardware,...screenHardware,
  {code:'47012',en:'Slim Anox roller',ar:'رول سليم أنوكس',unit:'set',linked:['VS-10200']},
  {code:'47013',en:'Slim Anox roller',ar:'رول سليم أنوكس',unit:'set',linked:['VS-10200']},
  {code:'MG-111',en:'Outer gasket for 6 mm glass',ar:'جلدة خارجية لزجاج 6 مم',unit:'mm',linked:['VS-10200'],locator:'PDF p. 40'},
  {code:'MG-121',en:'Glazing gasket for single or 21 mm glass',ar:'جلدة زجاج للمفرد أو ٢١ مم',unit:'mm',linked:['VS-10200'],locator:'PDF pp. 40, 48'},
  {code:'MG-120',en:'Glazing gasket for 24 mm IGU',ar:'جلدة زجاج مزدوج 24 مم',unit:'mm',linked:['VS-10200'],locator:'PDF p. 48'},
  {code:'47039',en:'Four-sash meeting cover cap',ar:'غطاء تلاقي الأربع ضلف',unit:'set',linked:['VS-10314','VS-10315']},
  {code:'MG-131',en:'Meeting shock absorber gasket',ar:'جلدة مصد التلاقي',unit:'mm',linked:['VS-10314','VS-10315']},
].map(p=>({...p,system:slim,source:sources[slim]}))];

volcanoGuidedParts[slim].rollers=volcanoAccessories.filter(p=>['47012','47013'].includes(p.code));

function slimAccessoryRows(o,page,layout,gasketCodes){
  const s=o.selection, n=o.composition.leaves;
  const make=(p,measurement,quantity)=>['Accessory',p.en,p.code,measurement,'',quantity,'',sources[slim],p.locator||'PDF p. '+page,'','Catalogue table',
    p.unit,'','',p.linked.join(', '),'',p.ar,p.en,'hardware-'+p.code];
  const meetingRules={'MG-170':'6*H+3*W','48579':2,'47038':2,'48047':'6*W+7*H','48554':'4*H','MG-130':'4*H'};
  const rows=hardware.filter(p=>(p.code!=='MG-150'||s.sides?.length)&&!(layout.meeting&&p.code==='48585')).map(p=>{
    const rule=layout.meeting?(meetingRules[p.code]??p.byPanel[n-2]):p.byPanel[n-2];
    return make(p,p.unit==='mm'?rule:'',p.unit==='mm'?1:rule);
  });
  if(gasketCodes){
    const length='2*('+layout.rail+'+H-63)*N';
    for(const code of new Set(gasketCodes)){
      const gasket=volcanoAccessories.find(x=>x.system===slim&&x.code===code);
      const faces=gasketCodes.filter(c=>c===code).length;
      rows.push(make(gasket,length,faces));
    }
  }
  const roller=volcanoAccessories.find(x=>x.code===s.roller&&['47012','47013'].includes(x.code));
  if(roller)rows.push(make(roller,'',n/2));
  if(layout.meeting){
    rows.push(make(volcanoAccessories.find(p=>p.code==='47039'),'',1));
    rows.push(make(volcanoAccessories.find(p=>p.code==='MG-131'),'2*H',1));
  }
  if(s.screen&&layout.screen){
    rows.push(...screenHardware.map(p=>p.perimeter?make(p,p.perimeter+'*2*('+layout.screen+'+H-63)',1):make(p,'',p.qty)));
  }
  return rows;
}
