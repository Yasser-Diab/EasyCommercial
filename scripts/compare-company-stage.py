"""Read-only comparison to the verified D1 export. No rows, SQL or PII are emitted."""
from pathlib import Path
import sys,sqlite3,runpy,json,hashlib
stage=runpy.run_path(str(Path(__file__).with_name('stage-company.py')))
if len(sys.argv)!=3:raise SystemExit('Use the local EC database path and the private folder that contains received.sql')
folder=Path(sys.argv[2])
src=sqlite3.connect(Path(sys.argv[1]).resolve(strict=True).as_uri()+'?mode=ro',uri=True)
src.execute('PRAGMA query_only=ON')
live=sqlite3.connect(':memory:')
src.backup(live)
src.close()
stage['check'](live)
base=sqlite3.connect(':memory:')
base.execute('PRAGMA temp_store=MEMORY')
base.executescript((folder/'received.sql').read_text(encoding='utf8'))
base.execute('PRAGMA query_only=ON')
expected=json.loads((folder/'verification.json').read_text())['manifestHash']
if base.execute('SELECT manifest_hash FROM ec_migration').fetchone()!=(expected,):raise ValueError('Export does not match this directory')
q=stage['ident']
changes={}
known=set()
for name,count,digest,cols,storage,start,n in base.execute('SELECT * FROM ec_stage_manifest'):
    known.add(name)
    columns=json.loads(cols)
    rows=list(live.execute('SELECT '+','.join(map(q,columns))+' FROM '+q(name)))
    if name=='app_settings':rows=[row for row in rows if not stage['SKIP_SETTINGS'].match(row[0])]
    if stage['sha'](stage['pack'](rows))==digest:continue
    delta={'initial':count,'current':len(rows)}
    if storage=='table':
        positions=[r[0] for r in live.execute('pragma table_info('+q(name)+')') if r[5]]
        if not positions:raise ValueError('No stable key for '+name)
        def keyed(source):
            return {tuple(row[i] for i in positions):row for row in source}
        a,b=keyed(base.execute('SELECT * FROM '+q(name))),keyed(rows)
        delta.update(added=len(b.keys()-a.keys()),removed=len(a.keys()-b.keys()),updated=sum(a[k]!=b[k] for k in a.keys()&b.keys()))
    changes[name]=delta
other=[name for name, in live.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'") if name not in known|stage['LOCAL']]
print(json.dumps({'new_tables':other,'changed':changes,'requires_reconciliation':bool(other or changes)},indent=2))
