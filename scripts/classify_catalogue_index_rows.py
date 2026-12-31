"""Use explicit catalogue index rows across every column, including scan-only indexes."""
from pathlib import Path
from collections import defaultdict
import re,json
ROOT=Path(__file__).resolve().parents[1];DATA=ROOT/'server/fabrication/data'
cat=json.loads((DATA/'approved-catalogue-profiles.json').read_text('utf8'))
key=lambda s:re.sub(r'[\s._-]','',s.upper())
codes=defaultdict(list)
for p in cat['profiles']:codes[key(p['code'])].append(p)
def role(t):
 t=t.lower().replace('profile',' profile')
 for pattern,r in [(r'fly.?screen|wire sash','screen'),(r'glazing bead|bead(?:ing)? profile|glass bead','bead'),(r'inter.?lock|hook profile','blade'),(r'architrave|perimeter (?:bar|trim)','trim'),(r'sub.?frame','subframe'),(r'sash|leaf','leaf'),(r'mullion|transom|divider|fixed','fixed'),(r'meeting|adjoining','middle'),(r'frame|threshold','frame')]:
  if re.search(pattern,t):return r
 return None
found=defaultdict(list)
for source in cat['sources']:
 if not source['file'].startswith('Shrif Ali Hassan/'):continue
 file=ROOT/'tmp/catalogue-rebuild-208/pages'/(source['sha256']+'.json')
 if not file.exists():continue
 for page in json.loads(file.read_text('utf8')):
  if not re.search(r'PROFILES\s*INDEX',page.get('text','')+' '+' '.join(p[1] for p in page.get('ocr',[])),re.I):continue
  boxes=[{'text':t,'x0':min(p[0] for p in box),'x1':max(p[0] for p in box),'y':sum(p[1] for p in box)/4,'h':max(p[1] for p in box)-min(p[1] for p in box)} for box,t,c in page.get('ocr',[]) if c>=.7]
  rows=[b for b in boxes if key(b['text']) in codes]
  for b in rows:
   boundary=min((r['x0'] for r in rows if r['x0']>b['x1'] and abs(r['y']-b['y'])<8),default=1e9)
   captions=[c for c in boxes if b['x1']<c['x0']<min(boundary,b['x1']+180) and abs(c['y']-b['y'])<=max(5,b['h']*.45) and role(c['text'])]
   if not captions:continue
   c=min(captions,key=lambda c:c['x0'])
   for p in codes[key(b['text'])]:
    if not any(e['sha256']==source['sha256'] for e in p['evidence']):continue
    found[p['id']].append({'system':p['system'],'code':p['code'],'role':role(c['text']),'caption':c['text'],'source':source['file'],'sha256':source['sha256'],'page':page['page'],'method':'printed-index-aligned-row'})
resolved=[v[0] for v in found.values() if len({r['role'] for r in v})==1]
(DATA/'catalogue-roles.json').write_text(json.dumps({'profiles':resolved},ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'explicit_index_roles':len(resolved),'previously_unassigned':sum(not p['role_verified'] for p in cat['profiles'] if p['id'] in found)},ensure_ascii=False))
