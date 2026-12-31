"""OCR missing scanned pages in the verified catalogue inventory only."""
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor,as_completed
import json,os
ROOT=Path('I:/Resources/RightCatalouges')
OUT=Path(__file__).resolve().parents[1]/'tmp/catalogue-rebuild-208'
ENGINE=None
def recognize(task):
 global ENGINE
 import pymupdf as fitz
 import numpy as np
 import cv2
 from rapidocr_onnxruntime import RapidOCR
 cv2.setNumThreads(1)
 if ENGINE is None:ENGINE=RapidOCR(intra_op_num_threads=1,inter_op_num_threads=1)
 digest,file,number=task
 try:
  with fitz.open(ROOT/file) as doc:
   p=doc[number-1];scale=min(2.2,1800/max(p.rect.width,p.rect.height));pix=p.get_pixmap(matrix=fitz.Matrix(scale,scale),colorspace=fitz.csRGB,alpha=False)
   a=np.frombuffer(pix.samples,dtype=np.uint8).reshape(pix.height,pix.width,3)
   rows,_=ENGINE(a,use_cls=False)
  return digest,number,rows or [],None,scale
 except Exception as e:return digest,number,[],str(e),1
def main():
 inv=json.loads((OUT/'inventory.json').read_text('utf-8'));jobs=[];seen=set();cache={}
 for s in inv:
  if s['kind']!='catalogue' or s['sha256'] in seen:continue
  seen.add(s['sha256']);p=OUT/'pages'/(s['sha256']+'.json');pages=json.loads(p.read_text('utf-8'));cache[s['sha256']]=pages
  if 'COMPANY_PROFILE' in s['file'].upper() or 'TEST REPORT' in s['file'].upper():continue
  for page in pages:
   if len(page['text'].strip())<80 and not page.get('ocr') and not page.get('ocr_checked'):
    jobs.append((s['sha256'],s['file'],page['page']))
 print('Missing scans',len(jobs),flush=True)
 with (OUT/'new-ocr.ndjson').open('a',encoding='utf-8') as log:
  with ProcessPoolExecutor(max_workers=4) as pool:
   futures=[pool.submit(recognize,t) for t in jobs]
   for i,future in enumerate(as_completed(futures),1):
    digest,number,rows,error,scale=future.result();p=cache[digest][number-1]
    p.update(ocr=rows,ocr_error=error,ocr_scale=scale,ocr_checked=True)
    log.write(json.dumps([digest,number,rows,error,scale],ensure_ascii=False)+'\n');log.flush()
    if i%25==0:print('Scanned',i,'/',len(jobs),flush=True)
 for digest,pages in cache.items():(OUT/'pages'/(digest+'.json')).write_text(json.dumps(pages,ensure_ascii=False),'utf-8')
 print('Complete',len(jobs),flush=True)
if __name__=='__main__':main()
