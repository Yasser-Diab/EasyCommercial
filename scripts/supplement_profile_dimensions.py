"""Cross-check Ecotal dimensions through confirmed catalogue aliases. Weights stay untouched."""
from pathlib import Path
from collections import defaultdict
import re,json
ROOT=Path(__file__).resolve().parents[1];DATA=ROOT/'server/fabrication/data'
cat=json.loads((DATA/'approved-catalogue-profiles.json').read_text('utf8'));knowledge=json.loads((DATA/'profile-knowledge.json').read_text('utf8'))
raw=json.loads((ROOT/'tmp/ecotal-discussion-20261202/library-export-209.json').read_text('utf-8-sig'));aliases=json.loads((DATA/'catalogue-aliases.json').read_text('utf8'))['pairs']
key=lambda s:re.sub(r'[\s._-]','',str(s).upper())
system_alias={'SONATA45':'Sonata hinged','SONATA45DOORS':'Sonata hinged','PS4800':'P.S Mini hinged','PS5600':'P.S Big hinged','PS6600':'P.S. Mini / 6600','PS9600':'P.S. Big / 9600','JUMBO100':'JUMBO','TANGO60':'TANGO','TEMPO84':'Tempo 84'}
systems={key(s['name']):s['name'] for s in cat['systems']};index={(p['system'],key(p['code'])):p for p in cat['profiles']}
links={(a['system'],key(a['alias'])):a['code'] for a in aliases}
def canonical(system,code):
 seen=set()
 while (system,key(code)) in links and key(code) not in seen:seen.add(key(code));code=links[(system,key(code))]
 return index.get((system,key(code)))
roles={'Grar1':'frame','Grar2':'trim','Grar3':'leaf','Grar4':'fixed','Grar5':'bead','Grar6':'screen','Grar7':'subframe','Grar8':'blade','Grar9':'other','Grar12':'middle','Mafsaly1':'frame','Mafsaly2':'subframe','Mafsaly3':'trim','Mafsaly4':'leaf','Mafsaly5':'fixed','Mafsaly6':'bead','Mafsaly7':'screen','Mafsaly9':'other'}
matches=defaultdict(list)
for table,role in roles.items():
 for row in raw[table]:
  system=systems.get(key(row.get('MatName',''))) or system_alias.get(key(row.get('MatName','')))
  code=key(row.get('A2',''));height=row.get('A3')
  if not system or not code or not isinstance(height,(int,float)) or not 0<height<=50:continue
  candidates=[code]
  if re.fullmatch(r'\d{4,8}(?:/\d+)?',code):candidates += [prefix+code for prefix in (['PS'] if system.startswith('P.S') else ['J','SH','TG'] if system=='JUMBO' else ['TG','SH'])]
  found={p['id']:p for c in candidates if (p:=canonical(system,c))}
  if len(found)!=1:continue
  p=next(iter(found.values()));matches[p['id']].append((table,role,row))
applied=0;conflicts=[]
for ident,records in matches.items():
 heights={round(row['A3']*10,6) for table,role,row in records}
 if len(heights)!=1:conflicts.append(ident);continue
 table,role,row=records[0];p=next(p for p in cat['profiles'] if p['id']==ident)
 old=knowledge['profiles'].setdefault(ident,{'system':p['system'],'code':p['code'],'properties':{},'features':{},'property_sources':{}})
 old.update(ar=row.get('A1',''),role=role,roles=list({r for _,r,_ in records}),code_verified=True)
 old.setdefault('properties',{})['effective_face_mm']=next(iter(heights))
 old.setdefault('property_sources',{})['effective_face_mm']={'kind':'ecotal','table':table,'field':'A3','unit':'cm','code':row['A2'],'system':row['MatName'],'match':'printed-catalogue-alias'}
 old.setdefault('features',{})
 if role=='frame':old['features']['integrated_bar']=str(row.get('A7','')).lower()=='true';old['properties']['flange_mm']=float(row.get('A8') or 0)*10
 applied+=1
knowledge['summary']['alias_dimension_matches']=applied;knowledge['alias_dimension_conflicts']=conflicts
(DATA/'profile-knowledge.json').write_text(json.dumps(knowledge,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({'matched_dimensions':applied,'conflicting_dimensions':len(conflicts),'weights_modified':False}))
