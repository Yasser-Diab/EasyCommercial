// Stable catalogue additions: existing system IDs and issued specifications stay intact.
const isAccessory=value=>(typeof value==='string'?value:value?.category||value?.specification?.category)==='accessories';
const isShutter=(category,system)=>category==='roller_shutters'||category==='louvers'&&['louvers-8','louvers-9','louvers-10'].includes(typeof system==='string'?system:system?.id);
const field=(key,ar,en,type='text',extra={})=>({key,ar,en,type,...extra});
const motor={key:'shutter_operation',values:['Motorized','Motorized with manual override']};
const manual={key:'shutter_operation',values:['Manual','Motorized with manual override']};
const radio={key:'shutter_control',values:['Remote','Remote and wall switch']};
const shutterFields=[
 field('shutter_operation','آلية تشغيل الشيش','Shutter operation','text',{options:['Motorized','Manual','Motorized with manual override']}),
 field('motor_brand','ماركة الموتور','Motor brand','text',{options:['Rosa®','ASA®','Somfy®'],showWhen:motor}),
 field('motor_model','موديل / كود الموتور','Motor model / code','text',{showWhen:motor}),
 field('motor_origin','بلد منشأ الموتور','Motor country of origin','text',{options:['Italy','France','Germany','Other'],showWhen:motor}),
 field('motor_torque_nm','عزم الموتور (نيوتن متر)','Motor torque (Nm)','number',{showWhen:motor}),
 field('motor_side','جهة الموتور من الداخل','Motor side viewed from inside','text',{options:['Right','Left'],showWhen:motor}),
 field('manual_mechanism','طريقة التشغيل اليدوي','Manual mechanism','text',{options:['Tape','Crank'],showWhen:manual}),
 field('shutter_control','طريقة التحكم بالموتور','Motor control','text',{options:['Remote','Wall switch','Remote and wall switch'],showWhen:motor}),
 field('receiver_type','نوع الرسيفر','Receiver type','text',{options:['Integrated','External'],showWhen:radio}),
 field('remote_channels','عدد قنوات الريموت (CH)','Remote channels (CH)','number',{showWhen:radio,options:[1,2,3,4]}),
 field('remote_count','عدد الريموتات لكل فتحة','Remotes per opening','number',{showWhen:radio}),
 field('switch_count','عدد المفاتيح لكل فتحة','Switches per opening','number',{showWhen:{key:'shutter_control',values:['Wall switch','Remote and wall switch']}}),
 field('receiver_count','عدد الرسيفرات المنفصلة لكل فتحة','Loose receivers per opening','number',{showWhen:{key:'receiver_type',values:['External']}}),
 field('shutter_slat','نوع / مقاس شريحة الحصيرة','Shutter slat type / size'),
 field('shutter_box','نوع / مقاس الصندوق','Shutter box type / size'),
 field('shutter_axle','نوع / قطر المحور','Axle type / diameter'),
 field('hanger_count','عدد العلاقات لكل فتحة','Hangers per opening','number'),
 field('hanger_spec','نوع العلاقات','Hanger specification'),
 field('guide_count','عدد قطع المسارات لكل فتحة','Guide pieces per opening','number'),
 field('guide_spec','نوع / كود المسارات','Guide specification / code'),
 field('guide_left_length_mm','طول المسار الشمال من الداخل (مم)','Left guide length from inside (mm)','number'),
 field('guide_right_length_mm','طول المسار اليمين من الداخل (مم)','Right guide length from inside (mm)','number'),
 field('end_count','عدد النهايات لكل فتحة','End pieces per opening','number'),
 field('end_spec','نوع النهايات','End piece specification'),
];
const categories=[
 {id:'flyscreens',ar:'سلك مستقل',en:'Standalone flyscreens',fields:[
   field('screen_material','خامة السلك','Mesh material','text',{options:['Fiberglass','Other']}),
   field('screen_configuration','تفصيلة السلك','Screen detail')
 ],systems:[{id:'screen-fixed',ar:'ثابت',en:'Fixed',tags:['screen']},
   {id:'screen-sliding',ar:'جرار',en:'Sliding',tags:['screen']},
   {id:'screen-inset',ar:'ضلفة داخل ضلفة مفصلية',en:'Leaf inside hinged leaf',tags:['screen']}]},

 {id:'roller_shutters',ar:'الشيش الحصيرة / الشاتر',en:'Rolling shutters',fields:shutterFields,systems:[
  {id:'roller-shutter-motor',ar:'شيش حصيرة بموتور',en:'Motorized rolling shutter',tags:['roller_shutter'],defaults:{shutter_operation:'Motorized'}},
  {id:'roller-shutter-manual',ar:'شيش حصيرة يدوي',en:'Manual rolling shutter',tags:['roller_shutter'],defaults:{shutter_operation:'Manual'}},
  {id:'roller-shutter-override',ar:'شيش حصيرة بموتور وتشغيل يدوي للطوارئ',en:'Motorized shutter with manual override',tags:['roller_shutter'],defaults:{shutter_operation:'Motorized with manual override'}},
 ]},
 {id:'accessories',ar:'الإكسسوارات',en:'Accessories',hidden_common:['width_mm','height_mm','depth_mm','profile','color','finish','infill','glass_thickness','glass_color','glazing','coating_direction'],
  systems:[{id:'accessories-supply-install',ar:'توريد وتركيب إكسسوارات',en:'Accessory supply and installation',tags:['accessory']}],fields:[
   field('supplier_code','كود المورد','Supplier code'),field('accessory_unit','الوحدة','Unit','text',{options:['Pcs','Pair','lm','Set']}),
   field('accessory_spec','مواصفات الإكسسوار','Accessory specification'),
  ]},
];
function hingedSystems(category){
 const word=category==='windows'?'شباك':'باب',en=category==='windows'?'window':'door',result=[];
 const arrangements=[['plain','','',0],['top',' مع ثابت علوي',' with top fixed panel',1],['bottom',' مع ثابت سفلي',' with bottom fixed panel',1],['right',' مع ثابت يمين',' with right sidelight',1],['left',' مع ثابت شمال',' with left sidelight',1],['sides',' مع ثابتين جانبيين',' with two sidelights',2],['top-right',' مع ثابت علوي ويمين',' with top and right fixed panels',2],['top-left',' مع ثابت علوي وشمال',' with top and left fixed panels',2],['top-sides',' مع ثابت علوي وجانبين',' with top and two side fixed panels',3],['top-bottom',' مع ثابت علوي وسفلي',' with top and bottom fixed panels',2]];
 for(const leaves of [1,2])for(const [key,ar,suffix,fixed] of arrangements)result.push({id:category+'-hinged-'+leaves+'-'+key,ar:word+' مفصلي '+(leaves===1?'ضلفة واحدة':'ضلفتين')+ar,en:(leaves===1?'Single-leaf':'Double-leaf')+' hinged '+en+suffix,tags:['hinged',...(fixed?['fixed_panel']:[])],defaults:{leaves,fixed_panels:fixed,...(fixed?{fixed_position:({top:'Upper',bottom:'Lower',right:'Right',left:'Left',sides:'Both sides','top-right':'Upper and right','top-left':'Upper and left','top-sides':'Upper and both sides','top-bottom':'Upper and lower'})[key]||ar.trim()}: {})}});
 return result;
}
function extend(category){const extra=['windows','doors'].includes(category.id)?hingedSystems(category.id):[];return {...category,systems:[...category.systems,...extra,...(extra.length?['sliding','hinged','fixed'].map((tag,i)=>({
 id:'hd-route-'+category.id+'-'+tag,ar:'HD · '+['جرار','مفصلي','ثابت'][i],en:'HD · '+['Sliding','Hinged','Fixed'][i],tags:[tag],hdOnly:true})):[])].map(system=>isShutter(category.id,system)?{...system,tags:[...new Set([...(system.tags||[]),'roller_shutter'])],defaults:{shutter_operation:system.id==='louvers-8'?'Manual':'Motorized',...system.defaults}}:system)};}
function visible(field,data){const key=field.showWhen?.key;if(['shutter_control','receiver_type'].includes(key)&&!motor.values.includes(data.shutter_operation))return false;if(key==='receiver_type'&&!radio.values.includes(data.shutter_control))return false;return !field.showWhen||field.showWhen.values.includes(data[field.showWhen.key]);}
function applicable(category,stage){return !isAccessory(category)||stage==='pre_shipment';}
module.exports={categories,shutterFields,isAccessory,isShutter,extend,visible,applicable};
