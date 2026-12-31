"""Read only the user-selected PDF catalogues. Never reads Excel profile lists."""
from pathlib import Path
from hashlib import sha256
import json
import fitz

ROOT = Path('I:/Resources/RightCatalouges')
OUT = Path(__file__).resolve().parents[1] / 'tmp/catalogue-rebuild-208'
OUT.mkdir(parents=True, exist_ok=True)
CACHE = OUT / 'pages'
CACHE.mkdir(exist_ok=True)
sources = []
for file in sorted(ROOT.rglob('*')):
    if not file.is_file():
        continue
    relative = file.relative_to(ROOT).as_posix()
    digest = sha256(file.read_bytes()).hexdigest()
    if file.suffix.lower() != '.pdf':
        sources.append(dict(file=relative, sha256=digest, kind='calculation-only', pages=0))
        continue
    with fitz.open(file) as doc:
        cache = CACHE / (digest + '.json')
        if cache.exists():
            pages = json.loads(cache.read_text('utf-8'))
        else:
            pages = []
            for page in doc:
                blocks = page.get_text('blocks')
                words = page.get_text('words')
                pages.append(dict(page=page.number+1, width=page.rect.width,
                                  height=page.rect.height,
                                  text=page.get_text(),
                                  blocks=[list(b[:5]) for b in blocks if b[6] == 0],
                                  words=[list(w[:5]) for w in words]))
            cache.write_text(json.dumps(pages, ensure_ascii=False), 'utf-8')
        low = [p['page'] for p in pages if len(p['text'].strip()) < 80]
        sources.append(dict(file=relative, sha256=digest, kind='catalogue', pages=len(pages),
                            low_text=low, sample=' '.join(p['text'] for p in pages[:4])[:2000]))
    print(json.dumps(dict(file=relative,pages=len(pages),low=len(low)),ensure_ascii=True),flush=True)
(OUT/'inventory.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps(dict(files=len(sources),pages=sum(s['pages'] for s in sources),
                      low_text=sum(len(s.get('low_text',[])) for s in sources))),flush=True)
