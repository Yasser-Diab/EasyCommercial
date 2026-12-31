"""Independently verify the active profile index against the selected PDFs."""
from pathlib import Path
from hashlib import sha256
import json,re
BASE=Path(__file__).resolve().parents[1]
WORK=BASE/'tmp/catalogue-rebuild-208'
ROOT=Path('I:/Resources/RightCatalouges')
data=json.loads((BASE/'server/fabrication/data/approved-catalogue-profiles.json').read_text('utf-8'))
cache={}
for source in data['sources']:
 assert source['file'].lower().endswith('.pdf')
 assert sha256((ROOT/source['file']).read_bytes()).hexdigest()==source['sha256'],source['file']
 cache[source['sha256']]=json.loads((WORK/'pages'/(source['sha256']+'.json')).read_text('utf-8'))
normalize=lambda text:re.sub(r'[\s._-]','',text.upper().replace('Μ','M'))
for profile in data['profiles']:
 def on_page(e):
  page=cache[e['sha256']][e['page']-1]
  return normalize(profile['code']) in normalize(page['text']+' '+' '.join(row[1] for row in page['ocr']))
 assert any(on_page(e) for e in profile['evidence']),profile['code']
 assert (BASE/'server/fabrication/data/catalogue-pages'/profile['image']).is_file(),profile['image']
 assert profile['source'].lower().endswith('.pdf'),profile['code']
result={'pdf_hashes_verified':len(cache),'profile_codes_in_source_pages':len(data['profiles']),
 'verified_codes':sum(p['code_verified'] for p in data['profiles']),
 'codes_awaiting_catalogue_check':sum(not p['code_verified'] for p in data['profiles']),
 'all_source_images_present':True,'excel_profile_sources':0,
 'role_counts':{'printed_or_reviewed':sum(p['role_verified'] for p in data['profiles']),
                'unassigned':sum(not p['role_verified'] for p in data['profiles'])}}
(WORK/'source-verification.json').write_text(json.dumps(result,indent=2),'utf-8')
print(json.dumps(result))
