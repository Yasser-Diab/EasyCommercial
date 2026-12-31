"""Read-only EC -> in-memory cloud layout trial. Does not emit business data."""
import argparse
import gzip
import hashlib
import json
import sqlite3
import struct
from pathlib import Path

# Only cold fields may be replaced by references in the trial. Do not move the
# financial ledgers, active work rows, approvals or searchable document headers.
FIELDS = {
    'app_settings': ['value'],
    'document_edit_history': ['before_json', 'after_json'],
    'ops_audit': ['details'],
    'certificate_edit_artifacts': ['pdf','document_json'],
    'cert_pdf_artifacts': ['pdf','document_json'],
    'ops_manual_loading_history': ['snapshot'],
    'inspection_events': ['snapshot'],
    'ops_deleted_documents': ['snapshot'],
    'studio_issues': ['content'],
    'inspection_artifacts': ['pdf'],
}

def quote(s):
    return '"' + s.replace('"','""') + '"'

def size(db):
    return db.execute('PRAGMA page_count').fetchone()[0]*db.execute('PRAGMA page_size').fetchone()[0]

def checked(db):
    if db.execute('pragma quick_check').fetchone()[0]!='ok' or db.execute('pragma foreign_key_check').fetchone():
        raise RuntimeError('SQLite integrity failure')

def tables(db):
    return [r[0] for r in db.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name")]

def fingerprint(db):
    hashes={}
    for table in tables(db):
        h=hashlib.sha256()
        count=0
        for row in db.execute('SELECT * FROM '+quote(table)):
            count+=1
            for field in row:
                data=field if isinstance(field,bytes) else str(field).encode()
                h.update(struct.pack('>cQ',type(field).__name__[0].encode(),len(data)))
                h.update(data)
        hashes[table]=(count,h.digest())
    return hashes

def trial(filename):
    db=sqlite3.connect(':memory:')
    db.execute('PRAGMA temp_store=MEMORY')
    src=sqlite3.connect(Path(filename).resolve(strict=True).as_uri()+'?mode=ro',uri=True)
    try:
        src.execute('pragma query_only=ON')
        src.backup(db)
    finally:
        src.close()
    checked(db)
    before=size(db)
    initial=fingerprint(db)
    objects={}
    records=[]
    if not {'work_items','documents','app_settings','users'}.issubset(initial):
        raise RuntimeError('Not an EC company database')
    db.execute('pragma foreign_keys=ON')
    with db:
        for table,fields in FIELDS.items():
            if table not in initial: continue
            existing={c[1] for c in db.execute('pragma table_info('+quote(table)+')')}
            pk=[c[1] for c in db.execute('pragma table_info('+quote(table)+')') if c[5]]
            if not pk: raise RuntimeError('Stable key required for '+table)
            for field in fields:
                if field not in existing:continue
                names=','.join(map(quote,pk))
                where='"key" = \'manager_ingest_response\'' if table=='app_settings' else 'length(cast('+quote(field)+' as blob))>=4096'
                for row in db.execute('SELECT '+names+','+quote(field)+' FROM '+quote(table)+' WHERE '+where).fetchall():
                    key,value=row[:-1],row[-1]
                    if value is None:continue
                    raw=value if isinstance(value,bytes) else value.encode()
                    digest=hashlib.sha256(raw).hexdigest()
                    if digest not in objects:
                        objects[digest]=gzip.compress(raw,compresslevel=5,mtime=0)
                    # Keep legacy manager cache private, outside any candidate cloud import.
                    ref=json.dumps({'ec_private_ref':digest},separators=(',',':'))
                    predicate=' AND '.join(quote(col)+' IS ?' for col in pk)
                    sql='UPDATE '+quote(table)+' SET '+quote(field)+'=? WHERE '+predicate
                    binary=isinstance(value,bytes)
                    if db.execute(sql,((ref.encode() if binary else ref),*key)).rowcount!=1:
                        raise RuntimeError('Could not replace exactly one private field in '+table)
                    records.append((sql,key,digest,binary,table=='app_settings'))
    db.execute('VACUUM')
    checked(db)
    compact=size(db)
    oversized=[]
    for table in initial:
        cols=[r[1] for r in db.execute('pragma table_info('+quote(table)+')')]
        expr='+'.join('ifnull(length(cast('+quote(c)+' as blob)),0)' for c in cols)
        # Conservative allowance for SQLite record headers and serial types.
        n=db.execute('SELECT count(*) FROM '+quote(table)+' WHERE '+expr+'+? >= 2000000',(10*(len(cols)+1),)).fetchone()[0]
        if n:oversized.append((table,n))
    with db:
        for sql,key,digest,binary,_ in records:
            raw=gzip.decompress(objects[digest])
            if hashlib.sha256(raw).hexdigest()!=digest:
                raise RuntimeError('Private object checksum mismatch')
            if db.execute(sql,((raw if binary else raw.decode()),*key)).rowcount!=1:
                raise RuntimeError('Could not restore exactly one private field')
    checked(db)
    restored=fingerprint(db)
    if restored!=initial: raise RuntimeError('Round-trip mismatch in '+str([t for t in initial if initial[t]!=restored[t]]))
    print(json.dumps(dict(tables=len(initial),rows=sum(n for n,h in initial.values()),
        sourceBytes=before,trialDatabaseBytes=compact,compressedObjectsBytes=sum(len(objects[k]) for k in {d for _,_,d,_,local in records if not local}),
        references=len(records),oversized=oversized,restoredExactly=True),indent=2))
    db.close()
    if oversized:raise RuntimeError('Some oversized rows remain')

if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('database')
    trial(args.parse_args().database)
