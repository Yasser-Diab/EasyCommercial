"""Read the supplied orders as independent cached-result references; never save Excel files."""
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
import json,re,hashlib
ROOT=Path(__file__).resolve().parents[1]
SOURCE=Path('I:/Resources/EL HANDASIA(Output Folder)')
OUT=ROOT/'tmp/workshop-repair-209-reference'
OUT.mkdir(exist_ok=True)
NS={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
REL='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
summary={'workbooks':0,'order_workbooks':0,'input_rows':0,'cached_dimensions':0,'failures':[],'templates':{},'examples':[]}
def cells(raw,shared):
 result={}
 for c in ET.fromstring(raw).findall('.//s:sheetData/s:row/s:c',NS):
  v=c.find('s:v',NS);value=v.text if v is not None else None
  if c.get('t')=='s' and value is not None:value=shared[int(value)]
  elif c.get('t')=='inlineStr':value=''.join(c.itertext())
  elif value is not None:
   try:value=float(value)
   except ValueError:pass
  f=c.find('s:f',NS)
  result[c.get('r')]={'value':value,**({'formula':f.text} if f is not None else {})}
 return result
with (OUT/'orders.jsonl').open('w',encoding='utf8') as stream:
 for p in sorted(SOURCE.rglob('*')):
  if p.suffix.lower() not in ['.xlsx','.xlsm'] or p.name.startswith('~$'):continue
  summary['workbooks']+=1
  try:
   with ZipFile(p) as z:
    book=ET.fromstring(z.read('xl/workbook.xml'))
    links={r.get('Id'):r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheets={s.get('name'):('xl/'+links[s.get(REL)].lstrip('/').removeprefix('xl/')) for s in book.findall('s:sheets/s:sheet',NS)}
    name=next((n for n in sheets if 'ادخل' in n),None)
    if not name:continue
    shared=[]
    if 'xl/sharedStrings.xml' in z.namelist():shared=[''.join(s.itertext()) for s in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    inp=cells(z.read(sheets[name]),shared)
    rows=[]
    for n in range(8,251):
     w=inp.get('D'+str(n),{}).get('value');h=inp.get('E'+str(n),{}).get('value');qty=inp.get('F'+str(n),{}).get('value')
     if isinstance(w,(int,float)) and isinstance(h,(int,float)) and w>0 and h>0 and isinstance(qty,(int,float)) and qty>0:
      rows.append({'row':n,'input':{k:inp.get(k+str(n),{}).get('value') for k in ['C','D','E','F','G','H','I','J','K','L','M','N','O']}})
    if not rows:continue
    summary['order_workbooks']+=1;summary['input_rows']+=len(rows)
    outputs={}
    for sheet,target in sheets.items():
     if not re.search(r'Sonata|P\.S|JUMBO|TANGO|Tempo|Rock|Samba|Volcano',sheet,re.I):continue
     allcells=cells(z.read(target),shared)
     selected={a:v for a,v in allcells.items() if v.get('formula') and isinstance(v['value'],(int,float)) and v['value']>0 and 7<=int(re.search(r'\d+',a)[0])<=255}
     if not selected:continue
     outputs[sheet]=selected;summary['cached_dimensions']+=len(selected)
     signature=hashlib.sha256(json.dumps([(a,v.get('formula')) for a,v in selected.items() if int(re.search(r'\d+',a)[0])<10],ensure_ascii=False).encode()).hexdigest()[:16]
     summary['templates'][signature]=summary['templates'].get(signature,0)+1
    record={'file':p.relative_to(SOURCE).as_posix(),'input_sheet':name,'inputs':rows,'outputs':outputs}
    stream.write(json.dumps(record,ensure_ascii=False)+'\n')
    if len(summary['examples'])<8:summary['examples'].append({'file':record['file'],'inputs':len(rows),'output_sheets':list(outputs)})
  except Exception as e:summary['failures'].append({'file':str(p),'error':str(e)})
(OUT/'inventory.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps({k:v for k,v in summary.items() if k not in ['templates','examples','failures']}|{'templates':len(summary['templates']),'failures':len(summary['failures'])}))
