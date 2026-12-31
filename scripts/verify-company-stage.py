"""Compare D1's SQL export to the generated private import file."""
from pathlib import Path
import sqlite3,sys,hashlib,gzip,json
from itertools import zip_longest
folder=Path(sys.argv[1])
def load(name):
    db=sqlite3.connect(':memory:')
    db.execute('PRAGMA temp_store=MEMORY')
    db.executescript((folder/name).read_text(encoding='utf-8-sig'))
    if db.execute('PRAGMA integrity_check').fetchone()!=('ok',):raise ValueError(name+' integrity')
    return db
a,b=load('initial.sql'),load('received.sql')
different={}
for t, in a.execute("SELECT name FROM sqlite_master WHERE type='table'"):
    s='SELECT * FROM "'+t+'" ORDER BY rowid'
    for r,p in zip_longest(a.execute(s),b.execute(s)):
        if r!=p:
            pos=[i for i,(u,v) in enumerate(zip(r or [],p or [])) if u!=v]
            different.setdefault(t,{}).setdefault(str(pos),0)
            different[t][str(pos)]+=1
for t,count,h,cols,storage,start,n in b.execute('SELECT * FROM ec_stage_manifest'):
    if storage=='gzip-json' and n:
        buf=b''.join(x[0] for x in b.execute('SELECT body FROM ec_stage_blocks WHERE id>=? AND id<? ORDER BY id',(start,start+n)))
        raw=gzip.decompress(buf)
        if hashlib.sha256(raw).hexdigest()!=h or len(json.loads(raw))!=count:raise ValueError(t)
if different:
    print('SQL differences by column position',str(different)[:600])
    raise SystemExit(1)
print('Verified exported data, compressed bytes and per-table hashes',b.execute('SELECT count(*),sum(row_count) FROM ec_stage_manifest').fetchone())
