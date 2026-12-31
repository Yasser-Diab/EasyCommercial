"""Diff two sanitized private snapshots without modifying either source.

python -B scripts/cloud-delta.py BASELINE NEW PRIVATE_DELTA.gz
Recreate NEW with cloud-snapshot.py immediately after pausing local writers.
Only migration hashes and counts are printed. Never package the output.
"""
import gzip, hashlib, json, sys, collections
from pathlib import Path
def digest(b):return hashlib.sha256(b).hexdigest()
def encode(obj):return json.dumps(obj,allow_nan=False,ensure_ascii=False,separators=(',',':')).encode()
def snapshot(path):
    content=(path/'manifest.json').read_bytes()
    m=json.loads(content)
    s=(path/'schema.json').read_bytes()
    if digest(s)!=m['schema'] or s!=(Path(__file__).parent.parent/'cloud'/'company-schema.json').read_bytes():
        raise ValueError('Schema changed. Rehearse an explicit schema migration first.')
    m['hash']=digest(content)
    return m,json.loads(s)
def rows(folder,m,s,table):
    columns=s['columns'][table]
    keys=[columns.index(k) for k in s['keys'][table]]
    result={}
    backref={row:ref for ref,row in m['restoreAccounts']}
    for i,part in enumerate(m['parts']):
        if part['t']!=table: continue
        data=(folder/('%05d.gz'%i)).read_bytes()
        if digest(data)!=part['sha']:raise ValueError('Damaged snapshot block')
        for row in json.loads(gzip.decompress(data)):
            if table=='cert_accounts':
                row[columns.index('source_final_id')]=backref.get(row[columns.index('id')])
            key=tuple(row[x] for x in keys)
            if key in result or None in key:raise ValueError('Invalid primary key in '+table)
            result[key]=row
    if len(result)!=m['tables'][table]:raise ValueError('Row count mismatch')
    return result
def diff(base,head,dest):
    if not dest.is_absolute() or Path.cwd() in dest.resolve().parents:raise ValueError('Use private storage outside source')
    a,s=snapshot(base)
    b,_=snapshot(head)
    if list(a['tables'])!=list(b['tables']) or b['sourceAt']<a['sourceAt']:raise ValueError('Incompatible snapshots')
    ops=[];counts=collections.Counter();cost=0
    for t in a['tables']:
        left=rows(base,a,s,t);right=rows(head,b,s,t)
        for key in dict.fromkeys([*left,*right]):
            before,after=left.get(key),right.get(key)
            if before==after:continue
            counts['insert' if before is None else 'delete' if after is None else 'update']+=1
            ops.append([t,before,after])
            cost+=s['cost'][t]*2+2
        del left,right
    for name,n in a['sequences'].items():
        if b['sequences'].get(name,-1)<n:raise ValueError('Sequence went backwards in '+name)
    payload=encode(dict(parent=a['hash'],head=b['hash'],schema=a['schema'],tables=b['tables'],sequences=b['sequences'],changes=ops))
    compressed=gzip.compress(payload,mtime=0)
    print('Local changes',dict(counts),'estimated write allowance',cost+2*len(b['sequences'])+32)
    print('Compressed size',len(compressed),'expanded',len(payload),'sha256',digest(compressed))
    if len(compressed)>7000000 or len(payload)>16000000 or cost+2*len(b['sequences'])+32>60000:
        raise ValueError('Delta needs separate reviewed batches before cutover')
    with dest.open('xb') as f:f.write(compressed)
if __name__=='__main__':diff(*map(Path,sys.argv[1:]))
