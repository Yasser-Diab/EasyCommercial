"""Prepare a private first import from EC. No production DML or cutover."""
import base64, gzip, json, hashlib, sqlite3, argparse, re
from pathlib import Path
from datetime import datetime, timezone

# Keep large histories in reversible blocks until the domain-specific routes move.
ACTIVE = {'documents','parties','work_items','cert_projects','ops_projects','ops_items',
          'ops_orders','ops_order_items','payments','cert_receipts','cert_receipt_allocations','cert_advance_recoveries'}
LOCAL = {'cert_revoked_sessions','client_devices','document_edit_locks','manager_events','manager_event_user_state',
         'payment_settings','subscription_accounts','subscriptions','subscription_payments','company_calls','company_call_members',
         'chat_messages','chat_message_reads','message_attachments','message_reactions','attachment_entries'}
SKIP_SETTINGS = re.compile(r'^(manager_|admin_password|install_id|controller_settings|certificates_session_secret|server_config|subscription_plans|company_profile|project_export_identity)')
def sha(x): return hashlib.sha256(x).hexdigest()
def typed(value):
    if isinstance(value,bytes): return {'$bytes':base64.b64encode(value).decode()}
    raise TypeError()
def pack(data):return json.dumps(data,ensure_ascii=False,separators=(',',':'),default=typed,allow_nan=False).encode()
def check(db):
    if db.execute("pragma quick_check").fetchone()!=('ok',) or db.execute("pragma foreign_key_check").fetchone():
        raise ValueError('Source integrity check failed')
def ident(name):
    if not re.fullmatch(r'[A-Za-z_]\w*',name):raise ValueError('Unsupported column')
    return '"'+name+'"'
def literal(x):
    if x is None:return 'NULL'
    if isinstance(x,bytes):return "X'"+x.hex()+"'"
    if isinstance(x,str):
        if any(c in x for c in '\r\n;\0'):return "CAST(X'"+x.encode().hex()+"' AS TEXT)"
        return "'"+x.replace("'","''")+"'"
    return repr(x)
def prepare(src,out):
    out.mkdir(exist_ok=True,parents=True)
    bk=out/'ec-rollback.db'
    if not bk.exists():
        live=sqlite3.connect(src.resolve(strict=True).as_uri()+'?mode=ro',uri=True)
        backup=sqlite3.connect(bk)
        try:
            live.execute('pragma query_only=ON')
            live.backup(backup)
            check(backup)
        finally:backup.close();live.close()
    db=sqlite3.connect(bk.resolve().as_uri()+'?mode=ro',uri=True)
    check(db)
    if not all(db.execute("select 1 from sqlite_master where type='table' and name=?",(t,)).fetchone() for t in ACTIVE):
        raise ValueError('Unexpected EC schema')
    dest=sqlite3.connect(':memory:')
    db.execute('pragma query_only=ON')
    dest.execute('pragma temp_store=MEMORY')
    counts={};chunks=0;active=0;manifest=[]
    with (out/'initial.sql').open('w',encoding='utf8',newline='\n') as file:
        def emit(sql):
            if len(sql.encode())>=96000:raise ValueError('Split a long statement')
            dest.execute(sql)
            file.write(sql+';\n')
        emit("CREATE TABLE ec_stage_manifest (source TEXT PRIMARY KEY, row_count INTEGER, sha256 TEXT, columns_json TEXT, storage TEXT, first_chunk INTEGER, chunk_count INTEGER)")
        emit("CREATE TABLE ec_stage_blocks (id INTEGER PRIMARY KEY, body BLOB NOT NULL)")
        for t, in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
            if t in LOCAL: continue
            info=db.execute('PRAGMA table_info('+ident(t)+')').fetchall()
            cols=[c[1] for c in info if c[1] not in ('pin_hash','last_seen_at','current_session_started_at','current_session_ended_at')]
            if any(re.search('secret|token|password|pin_hash',col,re.I) for col in cols):raise ValueError('Review '+t)
            rows=[list(row) for row in db.execute('SELECT '+','.join(map(ident,cols))+' FROM '+ident(t))]
            if t=='app_settings':rows=[r for r in rows if not SKIP_SETTINGS.match(r[0])]
            start=chunks+1
            if t in ACTIVE:
                if len(cols)>100:raise ValueError(t)
                cols_sql=[]
                keys=[c[1] for c in sorted(info,key=lambda c:c[5]) if c[5]]
                for _,col,decl,_,_,pk in info:
                    if col not in cols:continue
                    if not re.fullmatch(r'INTEGER|TEXT|REAL|BLOB|NUMERIC|',decl,re.I):raise ValueError((col,decl))
                    cols_sql.append(ident(col)+' '+decl+(' PRIMARY KEY' if pk and len(keys)==1 else ''))
                if len(keys)>1:cols_sql.append('PRIMARY KEY ('+','.join(map(ident,keys))+')')
                emit('CREATE TABLE '+ident(t)+' ('+','.join(cols_sql)+')')
                for row in rows:emit('INSERT INTO '+ident(t)+' VALUES ('+','.join(map(literal,row))+')')
                active+=len(rows)
                restored=dest.execute('SELECT * FROM '+ident(t)).fetchall()
                if pack(restored)!=pack(rows):raise ValueError('Mismatch '+t)
            elif rows:
                buf=gzip.compress(pack(rows),compresslevel=6,mtime=0)
                for i in range(0,len(buf),45500):
                    chunks+=1
                    emit('INSERT INTO ec_stage_blocks VALUES ('+str(chunks)+','+literal(buf[i:i+45500])+')')
                decoded=gzip.decompress(b''.join(r[0] for r in dest.execute('SELECT body FROM ec_stage_blocks WHERE id>=? ORDER BY id',(start,))))
                if decoded!=pack(rows):raise ValueError('Block mismatch '+t)
            counts[t]=len(rows)
            manifest.append([t,len(rows),sha(pack(rows)),pack(cols).decode(),'table' if t in ACTIVE else 'gzip-json',start if chunks>=start else None,chunks-start+1])
        for record in manifest:emit('INSERT INTO ec_stage_manifest VALUES ('+','.join(map(literal,record))+')')
        emit('CREATE INDEX work_by_document ON work_items(document_id)')
        emit('CREATE INDEX documents_by_party ON documents(party_id,entry_date)')
        emit('CREATE INDEX orders_by_project ON ops_orders(project_id)')
        emit('CREATE TABLE ec_migration (id INTEGER PRIMARY KEY, source_timestamp TEXT, manifest_hash TEXT, stage TEXT)')
        stamp=datetime.fromtimestamp(bk.stat().st_mtime,timezone.utc).isoformat()
        emit("INSERT INTO ec_migration VALUES (1,"+literal(stamp)+","+literal(sha(pack(manifest)))+",'initial_copy')")
    dest.commit()
    check(dest)
    estimated=active+chunks+len(manifest)*2+sum(counts[t] for t in ['work_items','documents','ops_orders'])+100
    result=dict(sourceTimestamp=stamp,manifestHash=sha(pack(manifest)),includedTables=len(counts),includedRows=sum(counts.values()),queryableRows=active,compressedBlocks=chunks,approxWriteCost=estimated,trialBytes=dest.execute('pragma page_count').fetchone()[0]*4096,sqlBytes=(out/'initial.sql').stat().st_size,excluded=sorted(LOCAL))
    if estimated>80000 or result['trialBytes']>=400000000:raise ValueError('Review D1 budget before proceeding')
    (out/'verification.json').write_text(json.dumps(dict(result,counts=counts),indent=2))
    print(json.dumps(result))
    dest.close(); db.close()
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('source',type=Path);ap.add_argument('private_directory',type=Path)
    args=ap.parse_args()
    prepare(args.source,args.private_directory)
