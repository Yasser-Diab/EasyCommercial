"""Join identities only through aligned, printed old/new catalogue code tables."""
from pathlib import Path
from collections import defaultdict
import json,re,hashlib
ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/'server/fabrication/data'
catalogue=json.loads((DATA/'approved-catalogue-profiles.json').read_text('utf8'))
key=lambda s:re.sub(r'[\s._-]','',str(s).upper())
index=defaultdict(list)
for p in catalogue['profiles']:index[key(p['code'])].append(p)
found=[]
for source in catalogue['sources']:
    cache=ROOT/'tmp/catalogue-rebuild-208/pages'/(source['sha256']+'.json')
    if not cache.exists():continue
    for page in json.loads(cache.read_text('utf8')):
        cells=[]
        for box,text,confidence in page.get('ocr',[]):
            xs=[v[0] for v in box];ys=[v[1] for v in box]
            cells.append({'text':text,'x':sum(xs)/4,'y':sum(ys)/4,'h':max(ys)-min(ys),'confidence':confidence})
        for oldhead in [c for c in cells if 'PROFILEOLDNO' in re.sub('[^A-Z]','',c['text'].upper())]:
            heads=[c for c in cells if re.sub('[^A-Z]','',c['text'].upper())=='PROFILENO' and 0<oldhead['y']-c['y']<max(70,oldhead['h']*4) and abs(c['x']-oldhead['x'])<90]
            if not heads:continue
            head=min(heads,key=lambda c:abs(c['x']-oldhead['x']))
            oldcells=[c for c in cells if c is not oldhead and abs(c['y']-oldhead['y'])<max(7,oldhead['h']*.55) and key(c['text']) in index]
            newcells=[c for c in cells if c is not head and abs(c['y']-head['y'])<max(7,head['h']*.55) and key(c['text']) in index]
            for old in oldcells:
                candidates=sorted(newcells,key=lambda c:abs(c['x']-old['x']))
                if not candidates or abs(candidates[0]['x']-old['x'])>28:continue
                new=candidates[0]
                if len(candidates)>1 and abs(candidates[1]['x']-old['x'])-abs(new['x']-old['x'])<25:continue
                if key(old['text'])==key(new['text']):continue
                for before in index[key(old['text'])]:
                    after=next((p for p in index[key(new['text'])] if p['system']==before['system']),None)
                    if not after:continue
                    found.append({'system':before['system'],'code':after['code'],'alias':before['code'],'source':source['file'],'sha256':source['sha256'],'page':page['page'],'method':'printed-old-new-table','centres':[old['x'],new['x']]})
destinations=defaultdict(set)
for row in found:destinations[(row['system'],key(row['alias']))].add(key(row['code']))
conflicts=[row for row in found if len(destinations[(row['system'],key(row['alias']))])>1]
accepted=[row for row in found if len(destinations[(row['system'],key(row['alias']))])==1]
unique={(p['system'],key(p['alias']),key(p['code'])):p for p in accepted}
result={'schema':1,'policy':'printed-old-new-table-only','pairs':list(unique.values()),'conflicts':conflicts}
(DATA/'catalogue-aliases.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'pairs':len(unique),'conflicts':len(conflicts),'Sonata':[(p['alias'],p['code']) for p in unique.values() if p['system']=='Sonata hinged']},ensure_ascii=False))
