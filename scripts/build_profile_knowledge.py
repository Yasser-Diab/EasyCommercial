"""Enrich existing catalogue identities. Ecotal is a read-only properties crosswalk.

Weights are read from exact catalogue code/weight associations, never Ecotal.
Unresolved values remain absent. This tool does not connect to an application DB.
"""
from pathlib import Path
from collections import defaultdict, Counter
import json, re, math, hashlib

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'server/fabrication/data'
CAT = json.loads((DATA / 'approved-catalogue-profiles.json').read_text('utf-8'))
RAW = json.loads((ROOT / 'tmp/ecotal-discussion-20261202/library-export-209.json').read_text('utf-8-sig'))
CACHE = ROOT / 'tmp/catalogue-rebuild-208/pages'
key = lambda v: re.sub(r'[\s._-]', '', str(v).upper())
aliases = {'PS6600':'P.S. Mini / 6600','PS66000.88MM':'P.S. Mini / 6600','PS66001MM':'P.S. Mini / 6600','PS9600':'P.S. Big / 9600','TANGO60':'TANGO','JUMBO100':'JUMBO','SONATA45':'Sonata hinged','SONATA45DOORS':'Sonata hinged','PS4800':'P.S Mini hinged','PS5600':'P.S Big hinged','ALUMIL9400':'Alumil M9400','ALUMILM3':'Alumil M3','ALUMILM7':'Alumil M7','ALUMILM9200':'Alumil M9200','E105':'Egymas E105','E777':'Egymas E777','E37':'Egymas E37','E47':'Egymas E47','MERITS60/S80':'Merit S60 / S80','VAYROGLIDESD90S':'VAYRO Glide SD90S','VAYROHORIZONSD60S':'VAYRO Horizon SD60S','VAYROHD60S(DOORS)':'VAYRO Passage HD60S','VAYROHW50S(WINDOW)':'VAYRO Passage HW50S','VAYROLUMIERESW50A':'VAYRO Lumière SW50A'}
systems = {key(s['name']):s['name'] for s in CAT['systems']}
index = {(p['system'],key(p['code'])):p for p in CAT['profiles']}
roles = {'Grar1':'frame','Grar2':'trim','Grar3':'leaf','Grar4':'fixed','Grar5':'bead','Grar6':'screen','Grar7':'subframe','Grar8':'blade','Grar9':'other','Grar12':'middle','Mafsaly1':'frame','Mafsaly2':'subframe','Mafsaly3':'trim','Mafsaly4':'leaf','Mafsaly5':'fixed','Mafsaly6':'bead','Mafsaly7':'screen','Mafsaly9':'other'}

def match(system, code):
    system = systems.get(key(system)) or aliases.get(key(system))
    if not system:return None
    k = key(code); candidates = [k]
    if re.fullmatch(r'\d{4,8}(?:/\d+)?',k):
        candidates += [prefix+k for prefix in (['PS'] if system.startswith('P.S') else ['TG','SH'] if system in ['TANGO','JUMBO','Sonata hinged','Tempo 84','Rock 60','Samba 40','Volta 40'] else ['EX','VS','TV','E'])]
    found = [index[(system,c)] for c in candidates if (system,c) in index]
    return found[0] if len(found)==1 else None

records = {}; conflicts=[]
for table, role in roles.items():
    for row in RAW.get(table,[]):
        p = match(row.get('MatName',''),row.get('A2',''))
        if not p:continue
        ident=p['id']; ar=str(row.get('A1','')).strip()
        effective=row.get('A3')
        if not isinstance(effective,(int,float)) or not 0<=effective<=50:effective=None
        entry={'system':p['system'],'code':p['code'],'ar':ar,'role':role,'roles':list(set([role]+[r for r in p.get('roles',[]) if r!='other'])),'properties':{},'features':{},'property_sources':{},'accessory_rules':[],'code_verified':True,'code_cross_check':{'kind':'exact-system-code-catalogue-and-ecotal','table':table,'ecotal_code':row.get('A2'),'catalogue_evidence':p['evidence'][:1]}}
        # A3 is the effective visible/cut dimension in cm, not extrusion depth.
        if effective is not None:
            entry['properties']['effective_face_mm']=round(effective*10,6)
            entry['property_sources']['effective_face_mm']={'kind':'ecotal','table':table,'field':'A3','unit':'cm','code':row['A2'],'system':row['MatName']}
        if role=='frame':entry['features']['integrated_bar']=str(row.get('A7','')).lower()=='true'
        if ar and role in ['leaf','fixed']:
            if 'باكتة' in ar or 'باكته' in ar:entry['features']['requires_bead']=True
            if 'بدون باكتة' in ar or 'بدون باكته' in ar:entry['features']['requires_bead']=False
        if role=='frame' and isinstance(row.get('A8'),(int,float)):entry['properties']['flange_mm']=row['A8']*10
        if ident in records and records[ident]['properties']!=entry['properties']:
            conflicts.append({'id':ident,'kind':'ecotal_dimension','values':[records[ident]['properties'],entry['properties']]})
            records[ident]['property_conflict']=True
            records[ident]['properties'].pop('effective_face_mm',None)
            continue
        records.setdefault(ident,entry)

# An exact high-confidence catalogue code independently present in the current
# system's Ecotal library is corroborated, without using Ecotal for its weight.
verification_pages={}
for ident,entry in records.items():
    p=next(p for p in CAT['profiles'] if p['id']==ident)
    for proof in p['evidence']:
        file=CACHE/(proof['sha256']+'.json')
        if not file.exists():continue
        if proof['sha256'] not in verification_pages:verification_pages[proof['sha256']]=json.loads(file.read_text('utf-8'))
        page=verification_pages[proof['sha256']][proof['page']-1]
        if any(key(word[4])==key(p['code']) for word in page.get('words',[])) or any(conf>=.95 and key(text)==key(p['code']) for box,text,conf in page.get('ocr',[])):
            entry['code_verified']=True;entry['code_cross_check']={'kind':'catalogue-and-ecotal','file':proof['file'],'sha256':proof['sha256'],'page':proof['page']};break

page_cache={}
def lines(page):
    result=[(b[:4],str(b[4]),'native') for b in page.get('blocks',[]) if len(str(b[4]))<400]
    scale=page.get('ocr_scale',min(1.8,1400/max(page['width'],page['height'])))
    for box,text,confidence in page.get('ocr',[]):
        if confidence<.90:continue
        result.append(([min(p[0] for p in box)/scale,min(p[1] for p in box)/scale,max(p[0] for p in box)/scale,max(p[1] for p in box)/scale],text,'ocr'))
    return result

weights=defaultdict(list)
for p in CAT['profiles']:
    for proof in p['evidence']:
        digest=proof['sha256']; cache=CACHE/(digest+'.json')
        if not cache.exists():continue
        if digest not in page_cache:page_cache[digest]=json.loads(cache.read_text('utf-8'))
        page=page_cache[digest][proof['page']-1]; ls=lines(page); code=key(p['code'])
        locations=[]
        for box,text,method in ls:
            compact=key(text)
            if compact==code or re.match(r'^'+re.escape(code)+r'(?:GR/|GR\.|KG|\s)',compact):locations.append((box,text,method))
        for box,text,method in locations:
            choices=[]
            for wb,wt,wm in ls:
                # Require printed units attached to the value. Do not mistake
                # geometric dimensions, prices or adjacent profiles for weights.
                unit=re.search(r'(\d+[.,]\d{1,4})\s*kg[\s./]*(?:ml|m)\b',wt,re.I)
                grams=re.search(r'gr\s*[./]?\s*m[l1]?\s*[. ]*\s*(\d{2,5})',wt,re.I)
                if not unit and not grams:continue
                weight=float(unit[1].replace(',','.')) if unit else float(grams[1])/1000
                if not 0.015<=weight<=40:continue
                dx=max(wb[0]-box[2],box[0]-wb[2],0);dy=max(wb[1]-box[3],box[1]-wb[3],0)
                distance=math.hypot(dx,dy)
                if distance<=25 and abs((wb[0]+wb[2]-box[0]-box[2])/2)<95:choices.append((distance,weight,wt,wm))
            if choices:
                choices.sort();chosen=choices[0]
                if len(choices)>1 and choices[1][0]-chosen[0]<5 and choices[1][1]!=chosen[1]:continue
                weights[p['id']].append({'value':chosen[1],'kind':'catalogue','file':proof['file'],'sha256':digest,'page':proof['page'],'printed':chosen[2].strip(),'method':chosen[3]})

# Visually checked exact rows: these also cover scan-only pages whose OCR is
# absent. Keep each value attached to the actual PDF bytes and page.
checked=[('P.S. Mini / 6600','PS6621',1.550,'PS-6600-official.pdf',3),('P.S. Mini / 6600','PS6652',1.500,'PS-6600-official.pdf',3),('P.S. Mini / 6600','PS6660',.790,'PS-6600-official.pdf',3),('Sonata hinged','SH4521',.929,'Sonata 45 Catalogue.pdf',10),('Sonata hinged','SH4522',.986,'Sonata 45 Catalogue.pdf',10),('Sonata hinged','SH4523',1.046,'Sonata 45 Catalogue.pdf',10),('Sonata hinged','SH4524',1.177,'Sonata 45 Catalogue.pdf',10),('Sonata hinged','SH4525',1.126,'Sonata 45 Catalogue.pdf',10),('VAYRO Glide SD90S','SD90S10001',1.690,'Glide_SD90S.pdf',4)]
for system,code,value,file,page in checked:
    p=index.get((system,key(code)))
    if not p:continue
    proofs=[e for e in p['evidence'] if Path(e['file']).name==file and e['page']==page]
    if proofs:e=proofs[0]
    else:
        paths=list(Path('I:/Resources/RightCatalouges').rglob(file))
        if len(paths)!=1:continue
        path=paths[0];e={'file':path.relative_to(Path('I:/Resources/RightCatalouges')).as_posix(),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
    weights[p['id']]=[{'value':value,'kind':'catalogue','file':e['file'],'sha256':e['sha256'],'page':page,'method':'visual-check'}]
    records.setdefault(p['id'],{'system':system,'code':code,'properties':{},'features':{},'property_sources':{},'accessory_rules':[]})['code_verified']=True
for p in CAT['profiles']:
    entries=weights.get(p['id'],[]); distinct={round(e['value'],5) for e in entries}
    entry=records.setdefault(p['id'],{'system':p['system'],'code':p['code'],'properties':{},'features':{},'property_sources':{},'accessory_rules':[]})
    if len(distinct)==1:
        entry['properties']['weight_per_meter']=entries[0]['value'];entry['property_sources']['weight_per_meter']=entries[0]
    elif len(distinct)>1:
        entry['weight_conflict']=entries;conflicts.append({'id':p['id'],'kind':'catalogue_weight','values':entries})
    entry['properties'].pop('price_per_kilo',None)
result={'schema':1,'version':'2.0.9','weight_policy':'catalogue-only','profiles':records,'conflicts':conflicts,'summary':{'catalogue_profiles':len(CAT['profiles']),'ecotal_matches':sum(bool(v.get('ar')) for v in records.values()),'catalogue_weights':sum('weight_per_meter' in v['properties'] for v in records.values()),'conflicts':len(conflicts)}}
(DATA/'profile-knowledge.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps(result['summary']))
