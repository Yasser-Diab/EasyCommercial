"""Create a private, reproducible EC database snapshot for the Cloudflare SQLite runtime.
Usage: python -B scripts/cloud-snapshot.py DATABASE PRIVATE_NEW_DIRECTORY
The only output for the application source is the DDL (no data or credentials).
"""
import base64, gzip, hashlib, graphlib, json, re, runpy, sqlite3, sys, os
from pathlib import Path
from datetime import datetime, timezone
lib=runpy.run_path(str(Path(__file__).with_name('stage-company.py')))
ident=lib['ident']
def sha(b):return hashlib.sha256(b).hexdigest()
def encode(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def cell(v):
    if isinstance(v,bytes): return {'b':base64.b64encode(v).decode()}
    if isinstance(v,int) and abs(v)>9007199254740991: raise ValueError('Unsafe integer')
    return v

def prepare(src,folder):
    if not folder.is_absolute() or Path.cwd() in folder.resolve().parents:raise ValueError('Use private storage outside the source checkout')
    folder.mkdir(parents=True,exist_ok=False)
    source=sqlite3.connect(src.resolve(strict=True).as_uri()+'?mode=ro',uri=True)
    db=sqlite3.connect(folder/'rollback.db')
    source.backup(db);source.close()
    lib['check'](db)
    at=datetime.now(timezone.utc).isoformat()
    db.execute('PRAGMA query_only=ON')
    q=db.execute
    tables=dict(q("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
    assert lib['ACTIVE']<=set(tables)
    schema={'tables':tables,'columns':{},'indexes':[], 'finish':[], 'keys':{},'cost':{}}
    for typ,name,sql in q("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND type IN ('index','trigger','view') ORDER BY name"):
        schema['indexes' if typ=='index' else 'finish'].append(sql)
    deps={t:sorted({r[2] for r in q('pragma foreign_key_list('+ident(t)+')') if r[2]!=t}) for t in tables}
    # The optional back reference is restored after its target revision exists.
    deps['cert_accounts'].remove('cert_revisions')
    order=list(graphlib.TopologicalSorter(deps).static_order())
    omitted=lib['LOCAL']-{'chat_messages','chat_message_reads','message_reactions','message_attachments','attachment_entries'}
    if q("select count(*) from message_attachments").fetchone()[0] or q("select count(*) from attachment_entries").fetchone()[0]:
        raise ValueError('New attachments need secure transfer before cutover')
    manifest={'sourceAt':at,'tables':{},'parts':[], 'sequences':{},'restoreAccounts':[]}
    for t in order:
        info=list(q('PRAGMA table_info('+ident(t)+')'))
        cols=[r[1] for r in info]
        schema['columns'][t]=cols
        schema['keys'][t]=[r[1] for r in sorted(info,key=lambda r:r[5]) if r[5]]
        assert schema['keys'][t]
        schema['cost'][t]=1+len(list(q('PRAGMA index_list('+ident(t)+')')))
        if t in omitted:continue
        if any(re.search('secret|token|password|pin_hash',c,re.I) and (t,c)!=('users','pin_hash') for c in cols):raise ValueError('Review columns in '+t)
        entries=[];size=0;count=0
        def flush():
            nonlocal size,entries
            if not entries:return
            block=gzip.compress(encode(entries),compresslevel=5,mtime=0)
            seq=len(manifest['parts'])
            meta={'t':t,'n':len(entries),'sha':sha(block),'size':len(block)}
            (folder/('%05d.gz'%seq)).write_bytes(block)
            manifest['parts'].append(meta)
            entries=[];size=0
        query='SELECT '+','.join(map(ident,cols))+' FROM '+ident(t)+' ORDER BY rowid'
        for r in q(query):
            row=dict(zip(cols,r))
            if t=='app_settings':
                key=row['key']
                if key=='company_profile':
                    obj=json.loads(row['value'])
                    row['value']=encode({k:obj[k] for k in ['company_name','contact_name','email','phone','address','website'] if k in obj}).decode()
                elif lib['SKIP_SETTINGS'].match(key) and key!='project_export_identity':continue
            if t=='users':
                for k in ['pin_hash','last_seen_at','current_session_started_at','current_session_ended_at']:row[k]=None
            if t=='cert_accounts' and row['source_final_id']!=None:
                manifest['restoreAccounts'].append([row['source_final_id'],row['id']]);row['source_final_id']=None
            values=[cell(row[c]) for c in cols]
            n=len(encode(values))
            if entries and (size+n>1000000 or len(entries)*schema['cost'][t]>=3200):flush()
            if n>7400000:raise ValueError('Oversize item in '+t)
            entries.append(values);size+=n;count+=1
        flush()
        manifest['tables'][t]=count
    for name,seq in q('SELECT name,seq FROM sqlite_sequence'):
        if name in manifest['tables']:
            manifest['sequences'][name]=seq
    db.close()
    encoded=encode(schema)
    # Fail closed if a schema brings in device paths or email addresses.
    assert not re.search(rb'(?i)[a-z0-9_.-]+@[a-z0-9_.-]+\.|[a-z]:\\\\',encoded)
    (folder/'schema.json').write_bytes(encoded)
    manifest['schema']=sha(encoded)
    (folder/'manifest.json').write_bytes(encode(manifest))
    print('Tables',len(tables),'copied',len(manifest['tables']),'records',sum(manifest['tables'].values()),'blocks',len(manifest['parts']),'bytes',sum(p['size'] for p in manifest['parts']))
    print('Estimated indexed writes',sum(schema['cost'][t]*count for t,count in manifest['tables'].items()),'Largest compressed block',max(p['size'] for p in manifest['parts']))
    print('Snapshot',sha(encode(manifest)))
if __name__=='__main__':prepare(Path(sys.argv[1]),Path(sys.argv[2]))
