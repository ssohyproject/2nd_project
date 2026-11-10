import json, os, sqlite3, uuid
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(os.environ.get('VENTUREOPS_DATA', '.data')).resolve()
ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
os.chmod(ROOT, 0o700)
(ROOT / 'files').mkdir(exist_ok=True, mode=0o700)

def now(): return datetime.now(timezone.utc).isoformat()
def uid(): return uuid.uuid4().hex

def connect():
    db = sqlite3.connect(ROOT / 'ventureops.db', timeout=30)
    db.row_factory = sqlite3.Row
    return db

def init():
    with connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, project TEXT NOT NULL, data TEXT NOT NULL)')
        db.execute('CREATE INDEX IF NOT EXISTS scope ON records(kind,project)')
    for r in rows('run'):
        if r['status'] in ('queued','running'):
            r.update(status='failed', error='프로그램이 중단되었습니다. 새 작업으로 재시도하세요.')
            save('run',r)

def save(kind, data):
    data.setdefault('id', uid()); data.setdefault('created_at', now())
    with connect() as db:
        db.execute('INSERT INTO records VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
                   (data['id'],kind,data.get('project_id',''),json.dumps(data,ensure_ascii=False)))
    return data

def get(kind, id, project=None):
    with connect() as db:
        r=db.execute('SELECT data FROM records WHERE kind=? AND id=?'+(' AND project=?' if project is not None else ''),
                     (kind,id,project) if project is not None else (kind,id)).fetchone()
    return json.loads(r[0]) if r else None

def rows(kind, project=None):
    with connect() as db:
        rs=db.execute('SELECT data FROM records WHERE kind=?'+(' AND project=?' if project is not None else '')+' ORDER BY rowid DESC',
                      (kind,project) if project is not None else (kind,)).fetchall()
    return [json.loads(r[0]) for r in rs]

def delete(kind, id):
    with connect() as db:
        db.execute('DELETE FROM records WHERE kind=? AND id=?', (kind, id))

def delete_project_records(project_id):
    with connect() as db:
        db.execute('DELETE FROM records WHERE kind=? AND id=?', ('project', project_id))
        db.execute('DELETE FROM records WHERE project=?', (project_id,))

def audit(project, action, target, actor='로컬 담당자'):
    save('audit',dict(project_id=project,action=action,target=target,actor=actor))
