export const bilingual=(lang,en,ar)=>lang==='ar'?ar:en;
export const categories={
  Sliding:'جرار',Hinged:'مفصلي',Folding:'طي',Fixed:'ثابت',Arched:'أقواس','Curtain Walls':'واجهات ستارية',
  Partitions:'قواطع','Pivot & Entry':'أبواب محورية ومداخل','Shutters & Screens':'شيش وسلك',
  'Shading & Louvers':'تظليل ولوفر','Railings & Canopies':'درابزين ومظلات',
  'Frameless & Specialty':'أنظمة زجاجية وخاصة','Cladding & Stock':'كسوة وقطاعات خام',
};

export function familyName(raw=''){
  if(/^P\.?S\.?[\s-]*(6600|Mini(?: sliding)?)$/i.test(raw.trim()))return 'P.S. Mini / 6600';
  if(/^P\.?S\.?[\s-]*(9600|Big(?: sliding)?)$/i.test(raw.trim()))return 'P.S. Big / 9600';
  if(/^P\.?S\.?[\s-]*4800(?: workshop)?$/i.test(raw.trim()))return 'P.S 4800 workshop';
  if(/^TANGO(?:\s*60)?$/i.test(raw.trim()))return 'TANGO';
  if(/^JUMBO(?:\s*100)?$/i.test(raw.trim()))return 'JUMBO';
  if(/^SONATA(?:\s*(?:45|hinged))?$/i.test(raw.trim()))return 'Sonata hinged';
  if(/^Alumil S500 ECLIPSE$/i.test(raw.trim()))return 'Alumil S500';
  return raw;
}
const officialNames={
  'P.S. Mini / 6600':'PS-6600','P.S. Big / 9600':'PS-9600',
  'P.S 4800':'PS-4800','P.S 4800 workshop':'PS-4800','P.S 5600':'PS-5600','P.S 100':'PS-100','P.S 200':'PS-200',
  TANGO:'TANGO 60',JUMBO:'JUMBO 100',
  'Sonata 45':'SONATA 45',
  'Sonata hinged':'SONATA 45','Alto 70':'ALTO 70','Nano 55':'NANO 55','Volta 40':'VOLTA 40',
  'Samba 40':'SAMBA 40','Panorama 52':'PANORAMA 52','Panorama 62':'PANORAMA 62',
  'Acasia 42':'ACASIA 42','Acasia 50':'ACASIA 50','Ramak 80':'RAMAK 80',
  'Tendu 120':'TENDU 120','Tendu Slim Plus':'TENDU SLIM PLUS',
  'VAYRO Lumière SW50A':'VAYRO LUMIÈRE SW50A','VAYRO Glide SD90S':'VAYRO GLIDE SD90S',
  'VAYRO Horizon SD60S':'VAYRO HORIZON SD60S','VAYRO Passage HD60S':'VAYRO PASSAGE HD60S',
  'VAYRO Passage HW50S':'VAYRO PASSAGE HW50S',
  'Volcano Slim family 2026':'VOLCANO SLIM','Volcano TV200 Anox':'VOLCANO TV200 ANOX',
  'Alumil S700':'ALUMIL SUPREME S700','Alumil S650 PHOS':'ALUMIL SUPREME S650 PHOS',
  'Alumil S650 ECLIPSE':'ALUMIL SUPREME S650 ECLIPSE','Alumil S500':'ALUMIL SUPREME S500 ECLIPSE',
  'Alumil S500 ECLIPSE':'ALUMIL SUPREME S500 ECLIPSE',
  'Alumil M14600':'ALUMIL SMARTIA M14600','Alumil M19800':'ALUMIL SMARTIA M19800',
  'Alumil M9800':'ALUMIL SMARTIA M9800','Alumil S440':'ALUMIL SMARTIA S440',
  'Alumil M9200':'ALUMIL M9200 EXCLUSIVE','Alumil M15000':'ALUMIL M15000 PRESTIGE',
  'Alumil M12000 Premier sliding':'ALUMIL M12000 PREMIER','Alumil M900':'ALUMIL M900 AERO',
  'Alumil M3':'ALUMIL M3 SOLAR SEMI STRUCTURAL','Alumil M4':'ALUMIL M4 SOLAR STRUCTURAL',
  'Alumil M6':'ALUMIL M6 SOLAR STANDARD','Alumil M7000 BARCODE':'ALUMIL SMARTIA BARCODE M7000',
};
export function systemName(raw=''){
  const name=familyName(raw);
  return officialNames[name]||name;
}
export const partGroups = [
  ['frame','Frames','الحلوق'],['fixed','Fixed parts','الثوابت'],['leaf','Leaves','الضلف'],
  ['leafGlass','Leaf glass','زجاج الضلف'],['fixedGlass','Fixed glass','زجاج الثوابت'],
  ['middle','Middle profiles','القطاعات الوسطية'],['blade','Leaf blades','السكاكين'],['trim','Perimeter bars','البرور'],['subframe','Subframes','العلب'],
  ['bead','Glazing beads','الباكتات'],['screen','Screens','السلك'],['other','Other parts','أجزاء إضافية'],
];
export function partGroup(line){
  const t=String(line.name||'').toLowerCase();
  if(line.group && partGroups.some(([id])=>id===line.group))return line.group;
  if(line.type==='Glazing')return /fixed|sid(e|e light)|toplight|fanlight|transom|ثابت/.test(t)?'fixedGlass':'leafGlass';
  if(/sub.?frame|علب/.test(t))return 'subframe';
  if(/\btrim\b|perimeter bar|برور/.test(t) && !/integrated bar/.test(t))return 'trim';
  if(/screen|flyscreen|سلك/.test(t))return 'screen';
  if(/frame clip|shared connector/.test(t))return 'other';
  if(/glazing bead|bead|باكت|بغداد/.test(t))return 'bead';
  if(/blade|interlock|\bhook\b|سكين|سكاكين/.test(t))return 'blade';
  if(/meeting (?:profile|stile|member)|middle (?:profile|stile|member)/.test(t))return 'middle';
  if(/fixed|mullion|transom|sidelight|ثابت|قاطع/.test(t))return 'fixed';
  if(/sash|leaf|stile|hinge|ضلفة/.test(t))return 'leaf';
  if(/frame|threshold|track|jamb|head|sill|guide|حلق/.test(t))return 'frame';
  return 'other';
}
const exact={
  'Frame width':'عرض الحلق','Frame height':'ارتفاع الحلق','Top frame width':'طول الحلق العلوي','Bottom frame width':'طول الحلق السفلي',
  'Sash width':'عرض الضلفة','Sash height':'ارتفاع الضلفة','Glass':'الزجاج','Glazing':'الزجاج','Sash glass':'زجاج الضلف',
  'Glazing bead width':'عرض باكتة الزجاج','Glazing bead height':'ارتفاع باكتة الزجاج','Crimp nail cleat 15×18':'زاوية كبس 15×18',
  'Vertical sash gasket':'جلدة الضلفة الرأسية','Roller':'رول','Folding door hinge':'مفصلة باب طي',
  'Glazing gasket total':'إجمالي جلدة الزجاج','Horizontal pile total':'إجمالي الفرش الأفقي',
  'Vertical pile source tally':'إجمالي الفرش الرأسي','Subframe height':'ارتفاع العلبة','Subframe width':'عرض العلبة',
  'Low threshold width':'طول العتبة المنخفضة','Add on profile width':'طول القطاع الإضافي',
};
export const partTypes={Profile:['Profile','قطاع'],Accessory:['Accessory','إكسسوار'],Glazing:['Glazing','زجاج'],Reference:['Reference','مرجع']};
export function partName(line,lang){
  const value=line.name||'';
  if(lang!=='ar') return line.nameEn||(/[\u0600-\u06ff]/.test(value)?value.replace(/[\u0600-\u06ff]+/g,'').trim()||'Workshop part':value);
  if(line.nameAr)return line.nameAr;
  if(exact[value])return exact[value];
  if(/[\u0600-\u06ff]/.test(value)&&!/[a-z]{3}/i.test(value))return value;
  const x=value.toLowerCase();
  const dir=/horizontal|width|\brail\b/.test(x)?' أفقي':/vertical|height|jamb/.test(x)?' رأسي':'';
  const at=/\btop\b|\bupper\b/.test(x)?' علوي':/\bbottom\b|\blower\b/.test(x)?' سفلي':/\bleft\b/.test(x)?' أيسر':/\bright\b/.test(x)?' أيمن':'';
  if(line.type==='Accessory'){
    const kinds=[[/gasket|seal|rubber/,'جلدة إحكام'],[/pile|brush|weatherstrip/,'فرش'],[/roller|wheel/,'رول'],[/hinge/,'مفصلة'],
      [/stopper|bumper|stop/,'مصد'],[/lock|keeper|bolt|catch/,'قفل أو ملحق قفل'],[/handle/,'مقبض'],[/cleat|corner/,'زاوية تجميع'],
      [/end cap|\bcap\b|cover/,'غطاء نهاية'],[/screw|fasten/,'مسمار تثبيت'],[/setting block|wedge|bridge/,'قطعة تثبيت الزجاج'],
      [/remote|receiver/,'وحدة تحكم'],[/valve|drain/,'صمام تصريف'],[/rail|guide/,'دليل حركة'],[/connector|coupling/,'وصلة'],[/spacer/,'فاصل']];
    const name=kinds.find(([pattern])=>pattern.test(x))?.[1]||'إكسسوار';
    const size=value.match(/\b\d+(?:[.\d]*)(?:\s*[x×]\s*\d+(?:[.\d]*))+/)?.[0]?.replace(/x/g,'×');
    return name+at+dir+(size?' '+size:'');
  }
  if(line.type==='Reference')return 'قياس مرجعي'+dir+at;
  const groups={frame:'قطاع الحلق',fixed:'قطاع الثابت',leaf:'قطاع الضلفة',leafGlass:'زجاج الضلف',fixedGlass:'زجاج الثوابت',
    middle:'قطاع وسطي',blade:'سكينة الضلفة',trim:'بار محيطي',subframe:'قطاع العلبة',bead:'باكتة الزجاج',screen:'قطاع السلك',other:'قطاع إضافي'};
  return groups[partGroup(line)]+at+dir;
}

const errors=[
  [/^Ticket data needs a larger label\. Increase the ticket width or height\.$/, 'بيانات التيكيت تحتاج مقاساً أكبر لضمان قراءة رمز QR. زِد عرض التيكيت أو ارتفاعه.'],
  [/^The catalogue specifies (\d+) interlock blades for (\d+) leaves; confirm the blade arrangement$/, 'يحدد الكتالوج $1 سكينة تعشيق لعدد $2 ضلفة؛ راجع ترتيب السكاكين'],
  [/^The verified Tango fixed panel is below two sliding leaves$/, 'الثابت المعتمد في TANGO 60 يقع أسفل ضلفتين جرارتين'],
  [/^Choose a screen sash profile supported by the selected frame$/, 'اختر قطاع ضلفة سلك متوافقاً مع الحلق المحدد'],
  [/^Screen sash quantity is outside the verified schedule$/, 'عدد ضلف السلك خارج حدود التكوين المعتمد'],
  [/^Enter a ticket range within the available labels\.$/, 'أدخل نطاق تيكيتات ضمن العدد المتاح'],
  [/^Select a range of up to 2,400 tickets for this batch\.$/, 'اختر نطاقاً حتى 2400 تيكيت لهذه الدفعة'],
  [/^Choose a label 60–300 mm wide and 35–250 mm high\.$/, 'اختر عرضاً من 60 إلى 300 مم وارتفاعاً من 35 إلى 250 مم للتيكيت'],
  [/^Choose an installed printer and enter a preset name$/, 'اختر طابعة مثبتة وأدخل اسماً لإعداد الطباعة'],
  [/^Printer preset was not found$/, 'لم يتم العثور على إعداد الطابعة'],
  [/^The saved printer is unavailable\. Choose an installed printer\.$/, 'الطابعة المحفوظة غير متاحة. اختر طابعة مثبتة.'],
  [/^Print job failed$/, 'تعذرت الطباعة'],
  [/^Enter a screen sash quantity between 0 and 20$/, 'أدخل عدد ضلف السلك من 0 إلى 20'],
  [/^Resolve the highlighted opening details before issuing$/, 'استكمل بيانات الفتحات المحددة قبل الإصدار'],
  [/^No supported separate bar is listed for this frame$/, 'لا يوجد بار منفصل معتمد لهذا الحلق'],
  [/^No verified screen cut list for this combination$/, 'لا توجد حسابات معتمدة لضلفة السلك مع هذا الحلق والتكوين'],
  [/^No verified cutting deductions for the selected frame and leaf profiles$/, 'خصومات التقطيع غير معتمدة للحلق والضلفة المحددين'],
  [/^The PS6607 four-leaf catalogue schedule needs confirmation: the printed width does not close the assembly$/, 'تحتاج أبعاد PS6607 لأربع ضلف إلى تأكيد من المصنع؛ العرض المطبوع في الكتالوج لا يحقق غلق التجميعة'],
  [/^The catalogue cut lengths do not close the leaf assembly; confirm the meeting detail$/, 'أطوال القص المطبوعة في الكتالوج لا تحقق غلق الضلف؛ يلزم تأكيد تفصيلة التقابل'],
  [/^Enter the measured springline height for the arched opening$/, 'أدخل الارتفاع الفعلي حتى بداية القوس'],
  [/^No verified curved bar detail for this frame and arch$/, 'الحلق والقوس المحددان يحتاجان إلى تفصيلة معتمدة للبار المنحني'],
  [/^Result must be greater than zero$/, 'الناتج المحسوب يجب أن يكون أكبر من صفر'],
  [/^Enter (W|H|W[1-4]|H[1-4]|[JKA D])$/, 'أدخل القياس المطلوب $1'],
  [/^Choose a screen sash profile supported by the selected frame$/, 'اختر قطاع ضلفة سلك متوافقاً مع الحلق المحدد'],
  [/^No printable tickets for the selected openings$/, 'لا توجد تيكيتات صالحة للطباعة للفتحات المحددة'],
  [/^Choose between label and sheet ticket layout$/, 'اختر تيكيت منفرد أو ورقة تيكيتات'],
  [/^Ticket dimensions must be between .+$/, 'أبعاد التيكيت خارج النطاق المدعوم'],
  [/^Choose a valid ticket range$/, 'اختر نطاقاً صحيحاً للتيكيتات'],

  [/^The selected gasket thickness differs from the glass specification$/, 'سُمك الزجاج المحدد للجلدة لا يطابق مواصفة الزجاج'],
  [/^Choose the catalogue glass thickness for the sash gaskets$/, 'اختر سُمك الزجاج حسب الكتالوج لتحديد جلد الضلفة'],
  [/^This track or bar arrangement needs a verified cutting rule$/, 'توزيع المسارات أو البرور يحتاج إلى قاعدة تقطيع معتمدة'],
  [/^The curved interlock needs a verified glass deduction$/, 'قطاع التعشيق المنحني يحتاج إلى خصم زجاج معتمد'],
  [/^Register DXF sections for the joint at .+$/, 'سجّل مقاطع بصيغة DXF لتفصيلة التجميع'],
  [/^The catalogue verifies the Jumbo fixed panel below two sliding leaves$/, 'الكتالوج يحدد ثابتاً سفلياً أسفل ضلفتي جامبو جرار'],
  [/^Opening tags must be unique$/, 'يجب أن يكون رمز كل فتحة مختلفاً'],
  [/^Opening quantity must be a positive whole number$/, 'أدخل عدداً صحيحاً موجباً للفتحات'],
  [/^Enter a positive measurement in mm, cm or m$/, 'أدخل قياساً موجباً بالملليمتر أو السنتيمتر أو المتر'],
  [/^No verified cutting deductions for the selected frame and leaf profiles$/, 'خصومات القص غير معتمدة للحلق والضلفة المحددين'],

  [/^Choose mm, cm or m as the output unit$/, 'اختر الملليمتر أو السنتيمتر أو المتر لوحدة المخرجات'],
  [/^Choose the middle interlock profile$/, 'اختر قطاع التعشيق الوسطي'],
  [/^Choose a roller for the calculated sash weight$/, 'اختر الرول المناسب لوزن الضلفة المحسوب'],
  [/^No verified screen cut list for this combination$/, 'لا توجد قائمة تقطيع معتمدة لضلفة السلك لهذه التركيبة'],
  [/^Approve the cut allowance for the selected perimeter bar$/, 'حدد سماحية القطع للبار المحيطي'],
  [/^The separate running rail needs its own verified cut schedule$/, 'مسار الحركة المنفصل يحتاج إلى حسابات تقطيع معتمدة'],
  [/^The verified sliding calculation requires equal leaf widths$/, 'حساب هذه التركيبة يعتمد على تساوي عرض الضلف'],
  [/^Fixed panels exceed the available opening width or height$/, 'مقاسات الثوابت تتجاوز العرض أو الارتفاع المتاح'],
  [/^Select the fixed panel frame profile$/, 'اختر قطاع حلق الثابت'],
  [/^The selected fixed frame needs a verified glazing deduction$/, 'حلق الثابت المحدد يحتاج إلى خصم زجاج معتمد'],
  [/^Fixed panel dimensions are too small for its glass$/, 'مقاسات الثابت أصغر من خصم الزجاج المعتمد'],
  [/^Select a compatible leaf blade profile$/, 'اختر قطاع سكينة متوافقاً'],
  [/^The curved head needs a verified bend and glazing detail$/, 'القوس يحتاج إلى تفصيلة ثني وزجاج معتمدة'],
  [/^Select a catalogue subframe profile$/, 'اختر قطاع علبة من الكتالوج'],
  [/^Enter (W\d?|H\d?|[JKA D])$/, 'أدخل القياس $1'],
  [/^Opening tag is missing$/, 'أدخل رمز الفتحة'],
  [/^Enter width, height and opening quantity$/, 'أدخل العرض والارتفاع والعدد'],
  [/^Choose the actual opening composition$/, 'حدد تكوين الفتحة'],
  [/^Select the exact profile system and recipe$/, 'اختر النظام وأكمل اختيارات القطاعات'],
  [/^Confirm the width\/height measurement basis.*$/, 'أكد مرجع قياس العرض والارتفاع'],
  [/^Opening mechanism differs.*$/, 'نوع الفتح لا يطابق الإعداد المحدد'],
  [/^Leaf count differs.*$/, 'عدد الضلف لا يطابق الإعداد المحدد'],
  [/^Opening direction differs.*$/, 'اتجاه الفتح لا يطابق الإعداد المحدد'],
  [/^Set the fixed panel location and dimensions$/, 'حدد مكان الثابت وأبعاده'],
  [/^Set the arch rise.*$/, 'حدد ارتفاع القوس'],
  [/^Required measurement (.+) is missing$/, 'أدخل القياس المطلوب $1'],
  [/^Verify the catalogue\/workshop variant$/, 'راجع اختيار القطعة'],
  [/^Record both end angles.*$/, 'حدد زاويتي القطع واتجاههما'],
  [/^Select the exact orderable code$/, 'حدد القطعة المطلوبة من القائمة'],
  [/^Set the length measurement datum$/, 'اختر مرجع طول القطع'],
  [/^Profile length is missing$/, 'طول القطاع غير متاح'],
  [/^Two glass dimensions.*$/, 'حدد بعدي الزجاج'],
  [/^Set a valid quantity.*$/, 'حدد كمية صالحة للقطعة'],
  [/^This recipe has no complete profile cut list$/, 'تحتاج الفتحة إلى استكمال حسابات القطاعات'],
  [/^Record who verified.*$/, 'اعتمد إعدادات الفتحة قبل الإصدار'],
  [/^Enter opening dimensions and composition$/, 'أدخل الأبعاد وتكوين الفتحة'],
  [/^Confirm that displayed.*$/, 'أكد قياسات الإطار المرسوم'],
  [/^Register the cross-section and projected face for (.+)$/, 'أكمل تحديد المقطع والوجه للقطاع'],
  [/^Catalogue outline and labelled.*? for (.+)$/, 'تأكد من أبعاد المقطع $1'],
  [/^Enter both actual frame dimensions$/, 'أدخل عرض الحلق الفعلي وارتفاعه'],
  [/^Recipe uses.+$/, 'أدخل عرض الحلق الفعلي وارتفاعه'],
  [/^Review fabrication settings$/, 'راجع إعدادات التصنيع'],
  [/^No verified calculation for this combination$/, 'لا توجد حسابات معتمدة لهذه التركيبة'],
  [/^Select a compatible frame and leaf profile$/, 'اختر حلقاً وقطاع ضلفة متوافقين'],
  [/^Choose a separate perimeter bar to match the selected sides$/, 'اختر البار المنفصل للجوانب المحددة'],
  [/^Choose the subframe profile and its four finished lengths$/, 'اختر قطاع العلبة وأطوالها النهائية'],
  [/^Enter the verified sliding frame width and height.*$/, 'أدخل عرض حلق الجرار وارتفاعه داخل مجموعة الثابت'],
  [/^Choose the fixed panel profiles and verified sizes$/, 'اختر قطاعات الثابت ومقاساته المعتمدة'],
  [/^Several fits remain; choose the matching assembly detail$/, 'توجد عدة تركيبات متوافقة، اختر تفصيلة التجميع'],
  [/^Workshop sample$/, 'نموذج ورشة'],
  [/^Sample customer$/, 'عميل تجريبي'],
  [/^Export up to 2,400 tickets.*$/, 'صدّر حتى 2400 تيكيت في المرة. اختر نوعاً واحداً أو قسّم الأمر.'],
  [/^Drawing and hardware review$/, 'مراجعة الرسم والإكسسوارات'],
  [/^Ground floor$/, 'الدور الأرضي'],
  [/^New manufacturing order$/, 'أمر تصنيع جديد'],
  [/^File exceeds 12 MB$/, 'يتجاوز الملف 12 ميغابايت'],
  [/^Confirm the frame and leaf fit before fabrication$/, 'أكد توافق الحلق والضلفة قبل التصنيع'],
  [/^Verify the finished length of each separate bar.*$/, 'حدد الطول النهائي لكل بار منفصل'],
  [/^Enter the blade count and finished length$/, 'حدد عدد السكاكين وطولها النهائي'],
  [/^Enter valid stock, kerf and trim lengths$/, 'أدخل أطوالاً صالحة للعود والشفرة والتسوية'],
  [/^Stock is shorter than usable length$/, 'طول العود غير كافٍ بعد التسوية'],
  [/^Frame or arch is too small.*$/, 'مقاس الحلق أو القوس أصغر من القطاعات المحددة'],
  [/^Fixed transom heights exceed frame height$/, 'ارتفاعات الثوابت تتجاوز ارتفاع الحلق'],
  [/^Fixed sidelight widths exceed frame width$/, 'عروض الثوابت تتجاوز عرض الحلق'],
  [/^Choose a paper size and drawing view$/, 'اختر حجم الورق ومنظر الرسم'],
  [/^Shared accessory group has conflicting codes, values or units$/, 'توجد اختلافات في الكود أو الكمية أو الوحدة للمجموعة المشتركة'],
];
export function message(s,lang,fallback='راجع البيانات المطلوبة'){
  if(lang!=='ar'||!s)return s;
  if(/[\u0600-\u06ff]/.test(s)&&!/[A-Za-z]{4}/.test(s))return s;
  const found=errors.find(([p])=>p.test(s));
  return found?s.replace(...found):fallback;
}
export function jobText(s,lang){return message(s,lang,s);}
export function displayFinish(s,lang){
  if(lang!=='ar')return s;
  return String(s||'').replace(/Laminated safety glass/gi,'زجاج أمان مصفح').replace(/\bIGU\b/g,'زجاج عازل').replace(/\bmm\b/g,'مم');
}

export const unitName=(u,lang)=>lang!=='ar'?u:({'pcs':'قطعة','piece':'قطعة','pair':'زوج','set':'طقم','mm':'مم','mm × mm':'مم × مم','m':'م'}[u]||'وحدة');
export const datumName=(s,lang)=>lang!=='ar'?s:/long point/i.test(s)?'الرأس الطويل':/short point/i.test(s)?'الرأس القصير':/square/i.test(s)?'قطع قائم':s?'مرجع محدد':'';
