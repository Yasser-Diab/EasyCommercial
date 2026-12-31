"""Build catalogue-only profile records with exact file hashes and page evidence.

Workbook names, legacy imports and calculation-rule parts never enter this index.
Unknown roles remain unassigned. No deduction is inferred from a stock code.
"""
from pathlib import Path
from hashlib import sha256
from collections import Counter
import json,re,math,sys
import pymupdf as fitz

BASE=Path(__file__).resolve().parents[1]
ROOT=Path('I:/Resources/RightCatalouges')
WORK=BASE/'tmp/catalogue-rebuild-208'
DEST=BASE/'server/fabrication/data'
IMAGES=DEST/'catalogue-pages'
IMAGES.mkdir(exist_ok=True)
inventory=json.loads((WORK/'inventory.json').read_text('utf-8'))
legacy_inventory=WORK/'previous-library/catalogue-register.json'
# This is only a hash-to-filename crosswalk for existing calculation citations.
# No profile names, codes or roles are read from the retired profile datasets.
calculation_aliases={}
if legacy_inventory.exists():
 for s in json.loads(legacy_inventory.read_text('utf-8')).get('sources',[]):
  calculation_aliases.setdefault(s['sha256'],[]).append(s['source'])
role_names={'frame':('Frame profile','قطاع حلق'),'leaf':('Sash profile','قطاع ضلفة'),
 'screen':('Flyscreen profile','قطاع ضلفة سلك'),'blade':('Interlock profile','قطاع سكينة'),
 'trim':('Architrave profile','قطاع برور'),'bead':('Glazing bead','باكتة زجاج'),
 'middle':('Meeting profile','قطاع وسطي'),'fixed':('Fixed / divider profile','قطاع ثابت أو قاطع'),
 'subframe':('Subframe profile','قطاع علب'),'other':('Catalogue profile - role not specified','قطاع كتالوج - الوظيفة غير محددة')}
sections=[('ROCK',60,'Rock 60','hinged'),('SONATA',45,'Sonata hinged','hinged'),('VOLTA',40,'Volta 40','hinged'),
 ('SAMBA',40,'Samba 40','hinged'),('TENDU',120,'Tendu 120','sliding'),('JUMBO',100,'JUMBO','sliding'),
 ('TEMPO',84,'Tempo 84','sliding'),('CLASSIC',80,'Classic 80','sliding'),('ALTO',70,'Alto 70','sliding'),('TANGO',60,'TANGO','sliding'),('NANO',55,'Nano 55','sliding'),
 ('PANORAMA',62,'Panorama 62','facade'),('PANORAMA',52,'Panorama 52','facade'),
 ('ACACIA',50,'Acacia 50','other'),('ACACIA',42,'Acacia 42','other'),('RAMAK',80,'Ramak 80','other'),('EXPO',44,'Expo 44','other'),('KITO',20,'Kito 20 flyscreen','other')]
alumil={'812677645-m7700':('Alumil M7000 BARCODE','other'),'alumil_comfort_m9400':('Alumil M9400','hinged'),
 'catalogue-m3-comfort-alumil':('Alumil M3','facade'),'catalogue-m9200-comfort-alumil-12.15':('Alumil M9200','sliding'),
 'catalogue-m9400-comfort-alumil-08.19':('Alumil M9400','hinged'),'fire-rated':('Alumil fire-rated systems','other'),
 'm19800':('Alumil M19800','folding'),'m35':('Alumil M35','other'),'m7':('Alumil M7','facade'),
 'm9300':('Alumil M9300','other'),'m9800':('Alumil M9800','sliding'),'md61-pdf':('Alumil MD61','hinged'),
 'p100-p200':('Alumil P100 / P200','other'),'s350':('Alumil S350','sliding'),'s350lt':('Alumil S350 LT','sliding'),
 's440':('Alumil S440','sliding'),'s500':('Alumil S500','sliding'),'s560':('Alumil S560','sliding'),
 's560lt':('Alumil S560 LT','sliding'),'s650-eclipse':('Alumil S650 ECLIPSE','sliding'),
 's650':('Alumil S650 PHOS','sliding'),'s700-eclipse':('Alumil S700 ECLIPSE','sliding'),
 's700':('Alumil S700','sliding'),'sf85':('Alumil SF85','folding'),'smartia m45000':('Alumil M45000','sliding')}
def compact(s):return re.sub(r'[\s._-]','',str(s).upper())
def system_for(file,text,current=None):
 # Correct OCR substitutions in printed SYSTEM HEADINGS only. Stock codes are
 # kept exactly as extracted and never repaired with these substitutions.
 for wrong,right in [('ALT0','ALTO'),('JUMB0','JUMBO'),('NAN0','NANO'),('TANG0','TANGO'),('TEMP0','TEMPO'),('S0NATA','SONATA'),('KIT0','KITO')]:text=text.replace(wrong,right)
 stem=Path(file).stem.lower()
 if file.startswith('Alumil/'):
  if stem in alumil:return alumil[stem]
  return ('Alumil M3 / M4','facade') if 'M3' in Path(file).stem else ('Alumil M6','facade')
 if file.startswith('P.S Alsalam/'):
  m=re.search(r'PS[- ]*(\d+)',file,re.I);n=m[1] if m else ''
  return ({'6600':'P.S. Mini / 6600','9600':'P.S. Big / 9600','4800':'P.S Mini hinged','5600':'P.S Big hinged','100':'P.S 100','200':'P.S 200'}.get(n,'P.S '+n),'sliding' if n in ['6600','9600'] else 'facade' if n in ['100','200'] else 'hinged')
 if file.startswith('VAYRO Data/'):
  for token,name,kind in [('Glide_SD90S','VAYRO Glide SD90S','sliding'),('Horizon_SD60s','VAYRO Horizon SD60S','sliding'),('Passage_HD60S','VAYRO Passage HD60S','hinged'),('Passage_HW50S','VAYRO Passage HW50S','hinged'),('SW50A','VAYRO Lumière SW50A','facade')]:
   if token.lower() in file.lower() and '/Catalogs/' in file:return name,kind
  return None
 if file.startswith('Al Arabia/'):return 'Arab Aluminum AC50 / AC52','facade'
 if file.startswith('Merit/'):
  return ('Merit S60 / S80','sliding') if 's60' in stem else ('Merit shared profiles','other')
 if file.startswith('Egmas Collection/'):
  if stem in ['37','e47']:return ('Egymas E37' if stem=='37' else 'Egymas E47','hinged')
  found=re.findall(r'\bE\s*(105|777|37|47)\b',text,re.I)
  if found and len(set(found))==1:return 'Egymas E'+found[0], 'sliding' if found[0] in ['105','777'] else 'hinged'
  return current
 if file.startswith('Dawlia 21/'):
  if 'handrail' in stem:return 'Dawlia handrail','other'
  if stem=='mh-50':return 'Dawlia MH-50','facade'
  if stem=='smart':return 'Dawlia SMART','facade'
  if '400' in stem:return 'Volcano TV400','hinged'
  if '200' in stem:return 'Volcano TV200 Anox' if 'anox' in stem else 'Volcano TV200','sliding'
  if 'slim' in stem:return 'Volcano Slim Anox','sliding'
  if '44' in stem:return 'Volcano 44','hinged'
  if '55' in stem:return 'Volcano 55','hinged'
  if '120' in stem:return 'Volcano 120 Anox' if 'anox' in stem else 'Volcano 120','sliding'
  if '70' in stem:return 'Volcano 70 Anox' if 'anox' in stem else 'Volcano 70','sliding'
 if file.startswith('Shrif Ali Hassan/'):
  if 'Curtain Wall' in file:return 'Panorama 52','facade'
  hits=[(name,kind) for token,n,name,kind in sections if re.search(r'\b'+token+r'\s*'+str(n)+r'\b',text,re.I)]
  if not hits and re.search(r'\bCOMMON\s*Profiles',text,re.I):return 'Sherif shared profiles','other'
  return hits[0] if len(hits)==1 else current
 return None

def role_for(label):
 s=re.sub(r'(?i)(frame|leaf|beading|transom)(?=profile)',r'\1 ',label).lower()
 if re.search(r'fly.?screen|wire sash',s):return 'screen'
 if re.search(r'glaz(?:ing)?\s*bead|glass bead|bar ?close',s):return 'bead'
 if re.search(r'inter.?lock|\bhook\b',s):return 'blade'
 if re.search(r'architrave|perimeter (?:bar|trim)',s):return 'trim'
 if re.search(r'sub.?frame',s):return 'subframe'
 if re.search(r'\bsash\b|\bleaf\b',s):return 'leaf'
 if re.search(r'\bframe\b|threshold',s):return 'frame'
 if re.search(r'mullion|transom|divider|\bfixed\b',s):return 'fixed'
 if re.search(r'meeting|adjoining',s):return 'middle'
 return 'other'
caption=re.compile(r'\b(?:[A-Za-z0-9/ -]{0,32})?(?:fly.?screen|sash|leaf|frame|architrave|inter.?lock|glazing bead|glass bead|mullion|transom|divider|meeting|adjoining|threshold|hook)(?:[A-Za-z0-9/ -]{0,55})?',re.I)
def lines_for(page):
 native=[(b[:4],b[4].strip(),'native') for b in page['blocks'] if len(b[4].strip())<240]
 scale=page.get('ocr_scale',min(1.8,1400/max(page['width'],page['height'])))
 scan=[]
 for box,text,confidence in page.get('ocr',[]):
  if confidence<.75:continue
  xs=[p[0]/scale for p in box];ys=[p[1]/scale for p in box]
  scan.append(([min(xs),min(ys),max(xs),max(ys)],text,'ocr'))
 return native+scan
def label_for(code,rect,lines,page,file):
 # A clear printed row/name association is preferred to nearest captions.
 text=page['text'];escaped=re.escape(code).replace(r'\ ',r'\s*')
 if file.startswith('VAYRO'):
  m=re.search(r'Name\s*\n([^\n]+)\nCode\s*\n'+escaped,text,re.I)
  if not m:m=re.search(r'\n([A-Za-z_ /0-9]+)\n'+escaped+r'\s*\n',text,re.I)
  if m and role_for(m[1])!='other':return m[1].replace('_',' '),role_for(m[1]),'printed-name'
 if file.startswith('Merit/') and 'merit profiles' in file:
  m=re.search(escaped+r'\s*\n[\d.,]+\s*\n([^\n]+)',text,re.I)
  if m:return m[1],role_for(m[1]),'printed-row'
 if rect is None:return '', 'other','unassigned'
 candidates=[]
 for box,value,method in lines:
  if compact(value)==compact(code):continue
  match=caption.search(value)
  if not match or role_for(match[0])=='other':continue
  # Ignore long construction instructions, assembly labels and page headings.
  if len(value)>100 or re.search(r'cutting|section details|series|typolog|\bEN \d',value,re.I):continue
  dx=max(box[0]-rect[2],rect[0]-box[2],0);dy=max(box[1]-rect[3],rect[1]-box[3],0)
  distance=math.hypot(dx,dy)
  row_table=(file.startswith(('Dawlia','Egmas')) and abs((box[1]+box[3]-rect[1]-rect[3])/2)<12 and dx<220)
  if distance<=28 or row_table:candidates.append((distance,match[0].strip(),role_for(match[0]),method))
 candidates.sort()
 if candidates:
  first=candidates[0]
  if len(candidates)>1 and candidates[1][0]-first[0]<8 and candidates[1][2]!=first[2]:return '', 'other','unassigned'
  return first[1],first[2],'local-caption'
 return '', 'other','unassigned'
patterns={
 'Alumil':re.compile(r'(?<![A-Z0-9])(?:[MS]\s*\d{4,6})(?:[./-][A-Z0-9]{1,3})?(?!\d)',re.I),
 'P.S Alsalam':re.compile(r'(?<![A-Z])PS[ -]*\d{3,5}(?:\s*/\s*[A-Z])?(?!\d)',re.I),
 'VAYRO Data':re.compile(r'(?:SD90S|SD60S|SW50A|HD60S|HW50S)\d{5}',re.I),
 'Dawlia 21':re.compile(r'(?<![A-Z])(?:EXH\s*\d{1,3}|(?:EX|DW|VS|TV|MF|MC|MH|MR)\s*[-]?\s*\d{4,6}(?:\s*/\s*[A-Z])?)(?!\d)',re.I),
 'Egmas Collection':re.compile(r'(?<![A-Z])E\s*\d{3,6}(?!\d)',re.I),
 'Al Arabia':re.compile(r'\bAC\s*[-]?\s*\d{2}\b',re.I),
 'Merit':re.compile(r'(?<![A-Z0-9])\d{6,8}(?:_[A-Z0-9]+)*(?![A-Z0-9])'),
 'Shrif Ali Hassan':re.compile(r'(?<!\d)\d\s*\d{3}\s*\d{4}(?!\d)|(?<![A-Z])(?:TG|SH|CW|SN|RM|AC|T|J|N|C|R|EX)\s*[-]?\s*\d{3,5}(?:\.\d{1,2})?(?!\d)',re.I)}
profiles={};systems={};sources=[];seen=set()
for s in inventory:
 file=s['file'];digest=s['sha256']
 if s['kind']!='catalogue':continue
 if digest in seen:
  next(x for x in sources if x['sha256']==digest)['duplicates'].append(file);continue
 seen.add(digest)
 pages=json.loads((WORK/'pages'/(digest+'.json')).read_text('utf-8'))
 source={'file':file,'sha256':digest,'pages':len(pages),'duplicates':[],'systems':[],'profiles':0,'calculation_aliases':calculation_aliases.get(digest,[])}
 sources.append(source);current=None;pattern=patterns.get(file.split('/')[0])
 if file=='Dawlia 21/Catalogs/mh-50.pdf':pattern=re.compile(r'\bMH\s*-?\s*\d{2}(?!\d)',re.I)
 if file=='Dawlia 21/Catalogs/smart.pdf':pattern=re.compile(r'\bP\s*\d{5}[A-Z]?(?!\d)',re.I)
 if pattern is None:continue
 for page in pages:
  lines=lines_for(page)
  # Some PDFs store the entire schedule in one large text block. Individual
  # native code words must still be read; long blocks are not safe captions.
  lines.extend((word[:4],word[4],'native') for word in page['words'] if pattern.fullmatch(word[4].replace('Μ','M')))
  text=page['text']+'\n'+'\n'.join(row[1] for row in page.get('ocr',[]))
  current=system_for(file,text,current)
  if not current:continue
  system,kind=current
  systems.setdefault(system,{'name':system,'kind':kind,'manufacturer':file.split('/')[0]})
  if system not in source['systems']:source['systems'].append(system)
  if file.startswith('Egmas') and Path(file).stem=='التخصيمات':continue
  for rect,value,method in lines:
   for m in pattern.finditer(value.replace('Μ','M')):
    code=re.sub(r'\s+',' ',m[0].upper()).strip()
    if file=='Dawlia 21/Catalogs/mh-50.pdf' and compact(code)=='MH50':continue
    if file.startswith('Alumil'):
     code=re.sub(r'^([MS])\s+',r'\1',code)
     if compact(code) in ['M9400','M9200','M9800','M19800','M7000','S350','S440','S500','S560','S650','S700','SF85','M45000']:continue
    if file.startswith('P.S'):
     code=code.replace(' ','').replace('-','')
     if any(n in file for n in ['4800','5600','6600','9600']) and not re.fullmatch(r'PS\d{4}(?:/[A-Z])?',code):continue
    if file.startswith('Egmas'):
     code=code.replace(' ','')
     if code in ['E105','E777','E37','E47']:continue
    if file.startswith('Shrif') and code[0].isdigit():
     if not re.search(r'Kg[. /]*(?:m|ml)|PROFILES\s*INDEX',text,re.I):continue
     digits=re.sub(r'\s','',code);code=digits[0]+' '+digits[1:4]+' '+digits[4:]
    # Exact code location, never the whole page/large table bounding box.
    boxes=[w[:4] for w in page['words'] if compact(w[4])==compact(code)]
    location=boxes[0] if boxes else rect if len(value.strip())<=len(m[0])+12 and rect[3]-rect[1]<35 else None
    label,role,classification=label_for(code,location,lines,page,file)
    key=system+'|'+compact(code)
    proof={'file':file,'sha256':digest,'page':page['page'],'method':method,'classification':classification}
    p=profiles.get(key)
    if p is None:
     p={'id':'catalogue-'+sha256(key.encode()).hexdigest()[:24],'system':system,'kind':kind,'category':{'sliding':'Sliding','hinged':'Hinged','folding':'Folding','facade':'Curtain Walls'}.get(kind,'Other'),
        'type':'Profile','code':code,'role':role,'label':label or role_names[role][0],'ar':role_names[role][1],
        'role_verified':role!='other','catalogue_only':True,'evidence':[]}
     profiles[key]=p
    if role!='other' and not p['role_verified']:p.update(role=role,label=label,ar=role_names[role][1],role_verified=True)
    elif role!='other' and p['role_verified'] and p['role']!=role:
     # Contradictory captions are shown for explicit human review.
     p['role_conflict']=True
    if proof not in p['evidence']:p['evidence'].append(proof)
 for p in profiles.values():
  if any(e['sha256']==digest for e in p['evidence']):source['profiles']+=1

# Facade detail sheets refer to hinged/sliding inserts from other systems.
# When the same stock code has its own catalogue chapter, keep that identity
# once and record the facade use as compatibility evidence, not a new CW profile.
for key,p in list(profiles.items()):
 if p['system']!='Panorama 52' or not p['code'][0].isdigit() or compact(p['code']).startswith('3052'):continue
 owners=[o for o in profiles.values() if o['system']!='Panorama 52' and compact(o['code'])==compact(p['code'])]
 if len(owners)==1:
  owner=owners[0];owner.setdefault('compatible_systems',[]).append('Panorama 52')
  owner.setdefault('compatibility_evidence',[]).extend(p['evidence']);del profiles[key]

# The manufacturer's printed index is an independent, explicit code/name table.
# Match its rows geometrically; do not attach the nearest caption on a drawing.
index_roles={}
for source in sources:
 if not source['file'].startswith('Shrif Ali Hassan/'):continue
 pages=json.loads((WORK/'pages'/(source['sha256']+'.json')).read_text('utf-8'))
 for page in pages:
  lines=lines_for(page);text=page['text']+' '+' '.join(r[1] for r in page.get('ocr',[]))
  if not re.search(r'PROFILES\s*INDEX',text,re.I):continue
  for box,value,method in lines:
   if box[0]>page['width']*.27:continue
   code=re.sub(r'\s','',value.strip())
   if not re.fullmatch(r'[123]\d{7}',code):continue
   candidates=[]
   for b,label,caption_method in lines:
    if not box[2]<b[0]<page['width']*.55:continue
    delta=abs((box[1]+box[3]-b[1]-b[3])/2)
    if delta<3.5 and role_for(label)!='other':candidates.append((delta,label,role_for(label)))
   if not candidates:continue
   candidates.sort();_,label,role=candidates[0]
   index_roles.setdefault(code,[]).append((source,page['page'],label,role))
open_documents={}
for p in profiles.values():
 matches=index_roles.get(compact(p['code']),[])
 if not matches:continue
 roles={r[3] for r in matches}
 if len(roles)!=1:continue
 source,page,label,role=matches[0]
 p.update(role=role,label=label,ar=role_names[role][1],role_verified=True,role_conflict=False)
 p['evidence'].append({'file':source['file'],'sha256':source['sha256'],'page':page,'method':'catalogue-printed-index','classification':'printed-row'})

# Roles below were reviewed against the printed PS-6600 section drawings,
# not against the earlier workbook profile list. All must exist in the PDF index.
reviewed={'P.S. Mini / 6600':{'PS6600':'frame','PS6601':'frame','PS6602':'leaf','PS6603':'blade','PS6606':'screen','PS5625':'trim','PS5626':'trim'},
 'P.S. Big / 9600':{'PS9601':'frame','PS9632':'frame','PS9602':'leaf','PS9607':'leaf','PS9606':'screen','PS9603':'blade'},
 'P.S Mini hinged':{'PS4800':'frame','PS4801':'frame','PS4802':'frame','PS4807':'leaf','PS4808':'leaf'},
 'P.S Big hinged':{'PS5600':'frame','PS5601':'frame','PS5602':'frame','PS5605':'leaf','PS5607':'leaf'}}
reviewed_tables={
 'P.S. Mini / 6600':'6600 6601 6602 6603 6605 6606 6607 6613 6620 6621 6648 6651 6652 6660 9623 9609 9613 9914 6033 5625 5626 9604 9624 9904',
 'P.S. Big / 9600':'9601 9602 9603 9604 9605 9606 9607 9609 9610 9612 9616 9621 9622 9623 9624 9625 9631 9632 9633 9636 9642 9652 5606 5622 5623 5625 5626 9904 9906 9914 9020 9033 9021',
 'P.S Mini hinged':'4800 4801 4802 4805 4807 4808 4809 4810 4811 4812 4813 4815 4816 4817 4820 4822 5624 4827 4830 4832 4879',
 'P.S Big hinged':'5600 5601 5602 5603 5604 5605 5606 5607 5608 5609 5610 5611 5612 5613 5614 5615 5616 5617 5618 5618/A 5619 5620 5621 5622 5623 5625 5626 5627 5632 5633 5635 5636 5637 5638 5639 5677 5679 5688 5689'}
for system,codes in reviewed.items():
 for code,role in codes.items():
  p=profiles.get(system+'|'+compact(code))
  if p:p.update(role=role,label=role_names[role][0],ar=role_names[role][1],role_verified=True,role_conflict=False,role_review='Catalogue section drawing review')
for p in profiles.values():
 p['code_verified']=bool(p.get('role_review')) or any(e['method'] in ['native','catalogue-printed-index'] for e in p['evidence']) or p['code'] in {'PS'+c for c in reviewed_tables.get(p['system'],'').split()}
 if p.get('role_conflict'):
  p.update(role='other',role_verified=False,label=role_names['other'][0],ar=role_names['other'][1])
 p['roles']=[p['role']]
 # VOLTA's chapter explicitly permits the same section as frame or sash.
 # This comes from its catalogue cover, not a workbook's profile grouping.
 if p['system']=='Volta 40' and p['role'] in ['frame','leaf']:
  p['roles']=['frame','leaf']
  p['role_use_note']='VOLTA 40 catalogue: same profile may be used as frame or sash (optional)'
 # Prefer native descriptive evidence and the profile schedule over section references.
 p['evidence'].sort(key=lambda e:(e['classification']=='unassigned',e['method']!='native',e['page']))
 e=p['evidence'][0];p.update(source=e['file'],locator='PDF p. '+str(e['page']),catalogue_page=e['page'],catalogue_file=Path(e['file']).name)
 image=sha256((e['sha256']+':'+str(e['page'])).encode()).hexdigest()+'.webp'
 p['image']=image
 target=IMAGES/image
 if not target.exists() and '--no-images' not in sys.argv:
  if e['file'] not in open_documents:open_documents[e['file']]=fitz.open(ROOT/e['file'])
  doc=open_documents[e['file']]
  page=doc[e['page']-1];pix=page.get_pixmap(matrix=fitz.Matrix(1100/max(page.rect.width,page.rect.height),1100/max(page.rect.width,page.rect.height)),alpha=False)
  from PIL import Image
  im=Image.frombytes('RGB',(pix.width,pix.height),pix.samples);im.save(target,'WEBP',quality=84)
for doc in open_documents.values():doc.close()
result={'schema':2,'root_name':'RightCatalouges','sources':sources,'systems':sorted(systems.values(),key=lambda x:x['name']),
        'profiles':sorted(profiles.values(),key=lambda x:(x['system'],x['code']))}
(DEST/'approved-catalogue-profiles.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),'utf-8')
audit={'catalogue_files':len(sources),'pdf_pages':sum(s['pages'] for s in sources),'systems':len(systems),'profiles':len(profiles),
       'verified_profile_codes':sum(p['code_verified'] for p in profiles.values()),'codes_awaiting_review':sum(not p['code_verified'] for p in profiles.values()),
       'roles_reviewed_or_printed':sum(p['role_verified'] for p in profiles.values()),'roles_unassigned':sum(not p['role_verified'] for p in profiles.values()),
       'profile_sources_excel':0,'by_system':dict(Counter(p['system'] for p in profiles.values()))}
(WORK/'catalogue-build-audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps(audit,ensure_ascii=False,indent=2))
