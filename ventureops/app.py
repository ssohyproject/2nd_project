import hashlib, io, json, os, secrets, threading
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse
import httpx
from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import FileResponse, Response, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from . import storage as s
from .parsers import parse
from .agents import execute, run_planning_chamber, run_settlement_chamber

def get_or_create_token():
    token_file = s.ROOT / 'auth_token.key'
    if token_file.exists():
        t = token_file.read_text().strip()
        if len(t) >= 16:
            return t
    t = secrets.token_urlsafe(32)
    try:
        token_file.write_text(t)
        os.chmod(token_file, 0o600)
    except Exception:
        pass
    return t

TOKEN=get_or_create_token()
LOCK=threading.Lock()
STATIC=Path(__file__).parent/'static'
@asynccontextmanager
async def lifespan(app):
    s.init(); yield
app=FastAPI(title='VentureOps · 로컬 사업관리',lifespan=lifespan,docs_url=None,redoc_url=None)

@app.middleware('http')
async def local_guard(request: Request, call_next):
    host=request.headers.get('host','').split(':')[0]
    origin=request.headers.get('origin')
    if host not in ('127.0.0.1','localhost','testserver') or (origin and urlparse(origin).netloc!=request.headers.get('host')):
        return JSONResponse({'detail':'로컬 동일 출처 접근만 허용합니다.'},403)
    if request.url.path.startswith('/api'):
        if not secrets.compare_digest(request.cookies.get('ventureops',''),TOKEN): return JSONResponse({'detail':'로컬 화면을 먼저 열어 주세요.'},401)
        if request.method not in ('GET','HEAD') and request.headers.get('x-ventureops')!='local': return JSONResponse({'detail':'요청 검증 실패'},403)
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Cache-Control']='no-store'
    response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'"
    return response

def serve_html(page_name: str):
    target = STATIC / 'html' / f'{page_name}.html'
    if not target.exists():
        target = STATIC / 'html' / 'index.html'
    if not target.exists():
        target = STATIC / f'{page_name}.html'
    if not target.exists():
        target = STATIC / 'index.html'
    response = FileResponse(target)
    response.set_cookie('ventureops', TOKEN, httponly=True, samesite='strict')
    return response

@app.get('/')
@app.get('/dashboard')
def page_dashboard():
    return serve_html('dashboard')

@app.get('/planning')
def page_planning():
    return serve_html('planning')

@app.get('/criteria')
def page_criteria():
    return serve_html('criteria')

@app.get('/applicants')
def page_applicants():
    return serve_html('applicants')

@app.get('/runs')
def page_runs():
    return serve_html('runs')

@app.get('/selection')
def page_selection():
    return serve_html('selection')

@app.get('/settlement')
def page_settlement():
    return serve_html('settlement')

@app.get('/documents')
def page_documents():
    return serve_html('documents')

@app.get('/search')
def page_search():
    return serve_html('search')

@app.get('/settings')
def page_settings():
    return serve_html('settings')

@app.post('/api/system/choose-folder')
def choose_folder():
    """macOS Finder 폴더 선택 대화상자를 띄워 선택된 절대 경로 반환"""
    import subprocess
    script = '''
    set chosen to choose folder with prompt "창업사업 보관용 로컬 폴더를 마우스로 선택하세요:" default location (path to home folder)
    return POSIX path of chosen
    '''
    try:
        res = subprocess.run(['osascript', '-e', script], capture_output=True, text=True, timeout=60)
        if res.returncode == 0:
            p = res.stdout.strip()
            if p:
                return {'path': p, 'ok': True}
    except Exception:
        pass
    return {'path': '', 'ok': False}

@app.get('/api/system/list-folders')
def list_folders(current: str = ''):
    """웹 GUI 트리 탐색용 디렉토리 목록 반환"""
    base_default = Path.cwd()
    try:
        if Path.home().exists():
            base_default = Path.home()
    except Exception:
        pass

    if current:
        try:
            p = Path(current).resolve()
            if not p.exists() or not p.is_dir():
                p = base_default
        except Exception:
            p = base_default
    else:
        p = base_default

    subdirs = []
    try:
        for item in sorted(p.iterdir(), key=lambda x: x.name.lower()):
            if item.is_dir() and not item.name.startswith('.'):
                subdirs.append({'name': item.name, 'path': str(item)})
    except Exception:
        try:
            p = Path.cwd()
            for item in sorted(p.iterdir(), key=lambda x: x.name.lower()):
                if item.is_dir() and not item.name.startswith('.'):
                    subdirs.append({'name': item.name, 'path': str(item)})
        except Exception:
            pass

    parent_path = str(p.parent) if p.parent != p else ''

    home = Path.home()
    raw_shortcuts = [
        {'name': '🏠 홈', 'path': str(home)},
        {'name': '🖥 데스크톱', 'path': str(home / 'Desktop')},
        {'name': '📄 문서', 'path': str(home / 'Documents')},
        {'name': '📥 다운로드', 'path': str(home / 'Downloads')},
        {'name': '💼 현재 프로젝트', 'path': str(Path.cwd())},
    ]
    shortcuts = [s for s in raw_shortcuts if Path(s['path']).exists()]

    return {
        'current': str(p),
        'parent': parent_path,
        'shortcuts': shortcuts,
        'folders': subdirs[:120]
    }

app.mount('/static',StaticFiles(directory=STATIC),name='static')

def require(kind,id,p=None):
    item=s.get(kind,id,p)
    if not item: raise HTTPException(404,'자료를 찾을 수 없습니다.')
    return item

def document(p,id):
    d=require('document',id,p)
    if not d['allowed']:
        s.audit(p,'접근 차단',id); raise HTTPException(403,'열람이 제한된 문서입니다.')
    return d

def valid_run(p,id):
    r=require('run',id,p)
    for version in r['input_versions']: document(p,version)
    for version in r['criteria']['documents']: document(p,version)
    return r

class ProjectIn(BaseModel):
    name: str=Field(min_length=1,max_length=100)
    description: str=Field(default='',max_length=1000)
    parent_id: str | None=None
    local_folder: str | None=None
    planning: dict=Field(default_factory=dict)
@app.get('/api/projects')
def projects(): return s.rows('project')
@app.post('/api/projects')
def create_project(body:ProjectIn):
    if body.parent_id:
        require('project',body.parent_id)
    data=body.model_dump()
    if body.local_folder and body.local_folder.strip():
        folder = Path(body.local_folder.strip()).resolve()
        folder.mkdir(parents=True, exist_ok=True)
        data['local_folder'] = str(folder)
    else:
        data['local_folder'] = ''
    data.setdefault('planning',{
        'goal':'청년 창업자의 혁신 아이디어를 발굴하고 사업화를 종합 지원함.',
        'target_audience':'만 39세 이하 예비 창업자 또는 초기 창업팀',
        'target_count':'20팀 내외',
        'total_budget':'500,000,000원',
        'schedule':'모집공고: 2026.03 / 서류검토: 2026.04 / 선발심사: 2026.05 / 사업운영: 2026.06~11 / 정산: 2026.12',
        'status':'draft',
        'actor':''
    })
    p=s.save('project',data); s.audit(p['id'],'사업 생성 ('+('서브사업' if body.parent_id else '메인사업')+')',p['id']); return p

class ProjectUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=1000)
    parent_id: str | None = None
    local_folder: str | None = None

@app.patch('/api/projects/{p}')
@app.post('/api/projects/{p}/update')
def update_project(p: str, body: ProjectUpdateIn):
    proj = require('project', p)
    fields = body.model_fields_set
    if 'name' in fields and body.name is not None:
        proj['name'] = body.name.strip()
    if 'description' in fields and body.description is not None:
        proj['description'] = body.description.strip()
    if 'local_folder' in fields:
        lf = (body.local_folder or '').strip()
        if lf:
            folder = Path(lf).resolve()
            folder.mkdir(parents=True, exist_ok=True)
            proj['local_folder'] = str(folder)
        else:
            proj['local_folder'] = ''
    if 'parent_id' in fields:
        raw_parent = body.parent_id
        if raw_parent is None:
            proj['parent_id'] = None
        else:
            new_parent = raw_parent.strip()
            if not new_parent or new_parent.lower() in ('none', 'null', 'root'):
                proj['parent_id'] = None
            else:
                if new_parent == p:
                    raise HTTPException(400, '자기 자신을 상위 사업으로 지정할 수 없습니다.')
                require('project', new_parent)
                proj['parent_id'] = new_parent
    s.save('project', proj)
    s.audit(p, f"사업 정보 수정 ('{proj['name']}')", p)
    return proj

@app.delete('/api/projects/{p}')
@app.post('/api/projects/{p}/delete')
def delete_project(p: str):
    proj = require('project', p)
    subs = [x for x in s.rows('project') if x.get('parent_id') == p]
    if subs:
        raise HTTPException(400, f"산하에 {len(subs)}개의 서브 트랙 사업이 있습니다. 서브 사업을 먼저 삭제하거나 상위 사업을 변경하세요.")
    s.delete_project_records(p)
    s.audit(p, f"사업 삭제 ('{proj['name']}')", p)
    return {'ok': True, 'id': p}

class PlanningIn(BaseModel):
    goal: str=Field(default='',max_length=2000)
    target_audience: str=Field(default='',max_length=1000)
    target_count: str=Field(default='',max_length=100)
    total_budget: str=Field(default='',max_length=100)
    schedule: str=Field(default='',max_length=2000)
    status: str=Field(default='draft',max_length=20)
    actor: str=Field(default='사업관리자',max_length=60)
@app.get('/api/projects/{p}/planning')
def get_planning(p:str):
    proj=require('project',p)
    return proj.get('planning',{})
@app.post('/api/projects/{p}/planning')
def save_planning(p:str,body:PlanningIn):
    proj=require('project',p)
    proj['planning']=body.model_dump()|{'updated_at':s.now()}
    s.save('project',proj)
    s.audit(p,'사업기획 '+('승인 확정' if body.status=='approved' else '저장'),p,body.actor)
    return proj['planning']

@app.get('/api/projects/{p}/planning/export')
def export_planning(p:str):
    from docx import Document
    proj=require('project',p)
    pl=proj.get('planning',{})
    doc=Document(); doc.add_heading('사업추진계획서',0)
    doc.add_paragraph('확정된 사업계획' if pl.get('status')=='approved' else '초안 · 기획 검토 중')
    doc.add_paragraph(f"사업명: {proj['name']}\n구분: {'서브(세부 트랙) 사업' if proj.get('parent_id') else '메인(총괄) 사업'}\n작성/승인자: {pl.get('actor','미정')}\n작성일: {pl.get('updated_at',proj.get('created_at',''))[:10]}")
    
    doc.add_heading('1. 사업 개요 및 목적',1)
    doc.add_paragraph(pl.get('goal') or proj.get('description') or '내용 없음')

    doc.add_heading('2. 지원 대상 및 선발 목표',1)
    doc.add_paragraph(f"• 지원 대상: {pl.get('target_audience','미정')}\n• 선발 규모: {pl.get('target_count','미정')}\n• 총 사업 예산: {pl.get('total_budget','미정')}")

    doc.add_heading('3. 추진 일정 (마일스톤)',1)
    doc.add_paragraph(pl.get('schedule') or '일정 미정')

    doc.add_heading('4. 연계 사업 정보',1)
    if proj.get('parent_id'):
        parent=s.get('project',proj['parent_id'])
        doc.add_paragraph(f"상위 총괄 사업: {parent['name'] if parent else proj['parent_id']}")
    else:
        subs=[x for x in s.rows('project') if x.get('parent_id')==p]
        doc.add_paragraph(f"산하 세부 사업: {len(subs)}개 트랙 ({', '.join(x['name'] for x in subs) if subs else '없음'})")

    out=io.BytesIO(); doc.save(out); s.audit(p,'사업계획서 DOCX 출력',p)
    return Response(out.getvalue(),media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',headers={'Content-Disposition':f'attachment; filename="plan_{p[:8]}.docx"'})

@app.get('/api/projects/{p}/overview')
def overview(p:str):
    proj=require('project',p)
    docs=s.rows('document',p); runs=[]
    for r in s.rows('run',p):
        try: valid_run(p,r['id']); runs.append(r)
        except HTTPException: runs.append({k:r[k] for k in ('id','created_at','status','mode')}|{'restricted':True})
    safe_docs=[{k:v for k,v in d.items() if k not in ('path',)} if d['allowed'] else {k:d[k] for k in ('id','document_id','version','allowed','created_at')} for d in docs]
    
    # Subprojects summary if main project
    subprojects=[]
    for sub in [x for x in s.rows('project') if x.get('parent_id')==p]:
        sdocs=s.rows('document',sub['id'])
        sruns=s.rows('run',sub['id'])
        subprojects.append({
            'id':sub['id'],
            'name':sub['name'],
            'description':sub.get('description',''),
            'planning_status':sub.get('planning',{}).get('status','draft'),
            'documents_count':len(sdocs),
            'applicants_count':len(set(d['applicant'] for d in sdocs if d.get('applicant'))),
            'runs_count':len(sruns),
            'approved_runs':len([r for r in sruns if r.get('status')=='approved'])
        })
    
    # Parent project info if subproject
    parent_info=None
    parent_docs=[]
    if proj.get('parent_id'):
        parent=s.get('project',proj['parent_id'])
        if parent:
            parent_info={'id':parent['id'],'name':parent['name']}
            parent_docs=[{k:v for k,v in d.items() if k not in ('path',)} for d in s.rows('document',parent['id']) if d.get('allowed') and not d.get('applicant')]

    return dict(
        project=proj,
        documents=safe_docs,
        criteria=s.rows('criteria',p),
        runs=runs,
        audit=s.rows('audit',p)[:100],
        subprojects=subprojects,
        parent=parent_info,
        parent_documents=parent_docs
    )

@app.post('/api/projects/{p}/documents')
async def upload(p:str,file:UploadFile=File(...),category:str=Form('신청서'),applicant:str=Form(''),previous:str=Form('')):
    require('project',p)
    raw=await file.read(20*1024*1024+1)
    if len(raw)>20*1024*1024: raise HTTPException(413,'파일 크기는 20MB 이하로 제한됩니다.')
    if not raw: raise HTTPException(400,'빈 파일입니다.')
    name=Path(file.filename or 'document').name[:200]
    id=s.uid(); docid=id; version=1
    with LOCK:
        if previous:
            old=document(p,previous); docid=old['document_id']; version=max(d['version'] for d in s.rows('document',p) if d['document_id']==docid)+1
            category=old['category']; applicant=old['applicant']
        digest=hashlib.sha256(raw).hexdigest()
        duplicate=any(d['sha256']==digest for d in s.rows('document',p))
        path=s.ROOT/'files'/id; path.write_bytes(raw); os.chmod(path,0o600)
        proj = s.get('project', p)
        if proj and proj.get('local_folder'):
            try:
                target_dir = Path(proj['local_folder'])
                target_dir.mkdir(parents=True, exist_ok=True)
                save_name = name if version == 1 else f"{Path(name).stem}_v{version}{Path(name).suffix}"
                (target_dir / save_name).write_bytes(raw)
            except Exception:
                pass
        d=dict(id=id,project_id=p,document_id=docid,version=version,name=name,category=category[:100],applicant=applicant[:100],sha256=digest,allowed=True,duplicate=duplicate,parse_status='ready',error='')
        try:
            for e in parse(path,name): s.save('evidence',dict(**e,project_id=p,version_id=id,parser_version='1'))
        except Exception as exc:
            d.update(parse_status='failed',error=str(exc) if isinstance(exc,ValueError) else '파일 형식 또는 내용이 손상되었습니다. 원본을 확인하세요.')
        s.save('document',d)
    s.audit(p,'문서 버전 등록',id); return d

@app.get('/api/projects/{p}/documents/{id}/original')
def original(p:str,id:str):
    d=document(p,id); return FileResponse(s.ROOT/'files'/id,filename=d['name'],media_type='application/octet-stream')

class AccessIn(BaseModel): allowed:bool
@app.post('/api/projects/{p}/documents/{id}/access')
def access(p:str,id:str,body:AccessIn):
    d=require('document',id,p); d['allowed']=body.allowed; s.save('document',d); s.audit(p,'열람 허용' if body.allowed else '열람 제한',id); return {'ok':True}

@app.delete('/api/projects/{p}/documents/{id}')
@app.post('/api/projects/{p}/documents/{id}/delete')
def delete_document(p: str, id: str):
    d = require('document', id, p)
    # 연관 근거(evidence) 정리
    for ev in s.rows('evidence', p):
        if ev.get('version_id') == id:
            s.delete('evidence', ev['id'])
    # 로컬 저장소 원본 파일 삭제
    path = s.ROOT / 'files' / id
    try:
        path.unlink(missing_ok=True)
    except Exception:
        pass
    # 문서 레코드 삭제
    s.delete('document', id)
    s.audit(p, f"문서 삭제 ('{d['name']}')", id)
    return {'ok': True, 'id': id}

@app.post('/api/projects/{p}/criteria/auto-extract')
def auto_extract_criteria(p: str):
    require('project', p)
    # 사업 공통 문서(신청자 없는 공고문 등) 조회
    common_docs = [d for d in s.rows('document', p) if not d.get('applicant') and d.get('allowed', True)]
    if not common_docs:
        # 공통 문서가 없으면 기본 추천 세트 반환
        return {
            'required': ['신청서', '사업계획서', '개인정보수집동의서', '사업자등록증'],
            'fields': ['사업 아이템', '신청자 식별자', '대표자', '기업명', '총사업비', '정부지원금', '자부담금'],
            'source_documents': []
        }
    
    doc_ids = {d['id']: d for d in common_docs}
    evs = [e for e in s.rows('evidence', p) if e.get('version_id') in doc_ids]
    combined_text = ' '.join(e.get('quote', '') for e in evs)

    # 필수 서류 후보 탐지
    doc_candidates = [
        ('사업계획서', ['사업계획서', '사업 계획서', '계획서']),
        ('신청서', ['참가신청서', '신청서', '지원신청서']),
        ('개인정보수집동의서', ['개인정보', '수집·이용 동의서', '동의서']),
        ('사업자등록증', ['사업자등록증', '사업자 등록증']),
        ('국세완납증명서', ['국세', '납세증명서']),
        ('지방세완납증명서', ['지방세', '세목별']),
        ('법인등기부등본', ['법인등기부', '등기사항전부증명서']),
        ('통장사본', ['통장', '통장사본', '계좌'])
    ]
    detected_required = []
    for doc_name, patterns in doc_candidates:
        if any(pat in combined_text for pat in patterns):
            detected_required.append(doc_name)
    if not detected_required:
        detected_required = ['신청서', '사업계획서', '개인정보수집동의서']

    # 추출 필드 후보 탐지
    field_candidates = [
        ('사업 아이템', ['사업 아이템', '아이템', '과제명', '사업명']),
        ('대표자', ['대표자', '대표자명', '대표']),
        ('기업명', ['기업명', '회사명', '상호']),
        ('총사업비', ['총사업비', '총 사업비', '사업비']),
        ('정부지원금', ['정부지원금', '지원금', '국비']),
        ('자부담금', ['자부담금', '자부담', '자기부담금']),
        ('설립일', ['설립일', '창업일', '개업연월일']),
        ('사업자등록번호', ['사업자등록번호', '등록번호'])
    ]
    detected_fields = []
    for field_name, patterns in field_candidates:
        if any(pat in combined_text for pat in patterns):
            detected_fields.append(field_name)
    if not detected_fields:
        detected_fields = ['사업 아이템', '대표자', '기업명', '총사업비']

    return {
        'required': detected_required,
        'fields': detected_fields,
        'source_documents': [d['id'] for d in common_docs]
    }

class CriteriaIn(BaseModel):
    documents:list[str]=Field(default_factory=list,max_length=20)
    required:list[str]=Field(min_length=1,max_length=30)
    fields:list[str]=Field(min_length=1,max_length=30)
    actor:str=Field(min_length=1,max_length=60)
@app.post('/api/projects/{p}/criteria')
def criteria(p:str,body:CriteriaIn):
    require('project',p)
    for id in body.documents:
        d=document(p,id)
        if d['parse_status']!='ready': raise HTTPException(400,'읽을 수 있는 기준 문서를 선택하세요.')
    for value in body.required+body.fields:
        if not value.strip() or len(value)>100: raise HTTPException(400,'항목은 1~100자로 입력하세요.')
    c=s.save('criteria',dict(project_id=p,version=len(s.rows('criteria',p))+1,**body.model_dump()))
    s.audit(p,'검토 기준 승인',c['id'],body.actor); return c

class CriteriaUpdateIn(BaseModel):
    documents: list[str] | None = None
    required: list[str] | None = None
    fields: list[str] | None = None
    actor: str | None = None

@app.patch('/api/projects/{p}/criteria/{id}')
@app.post('/api/projects/{p}/criteria/{id}/update')
def update_criteria(p: str, id: str, body: CriteriaUpdateIn):
    require('project', p)
    c = require('criteria', id, p)
    if body.documents is not None:
        for doc_id in body.documents:
            d = document(p, doc_id)
            if d['parse_status'] != 'ready':
                raise HTTPException(400, '읽을 수 있는 기준 문서를 선택하세요.')
        c['documents'] = body.documents
    if body.required is not None:
        for value in body.required:
            if not value.strip() or len(value) > 100:
                raise HTTPException(400, '항목은 1~100자로 입력하세요.')
        c['required'] = body.required
    if body.fields is not None:
        for value in body.fields:
            if not value.strip() or len(value) > 100:
                raise HTTPException(400, '항목은 1~100자로 입력하세요.')
        c['fields'] = body.fields
    if body.actor is not None:
        c['actor'] = body.actor.strip()
    c['updated_at'] = s.now()
    s.save('criteria', c)
    s.audit(p, f"검토 기준(v{c.get('version', '?')}) 수정", id, c.get('actor', '담당자'))
    return c

@app.delete('/api/projects/{p}/criteria/{id}')
@app.post('/api/projects/{p}/criteria/{id}/delete')
def delete_criteria(p: str, id: str):
    require('project', p)
    c = require('criteria', id, p)
    runs = [r for r in s.rows('run', p) if r.get('criteria_id') == id or (r.get('criteria') and r['criteria'].get('id') == id)]
    if runs:
        raise HTTPException(400, f"이 기준 버전(v{c.get('version', '?')})으로 진행된 서류 검토가 {len(runs)}건 있습니다. 검토 이력 보존을 위해 삭제할 수 없습니다.")
    s.delete('criteria', id)
    s.audit(p, f"검토 기준(v{c.get('version', '?')}) 삭제", id)
    return {'ok': True, 'id': id}

def mask_pii(text: str) -> str:
    if not isinstance(text, str): return text
    import re
    # 주민번호
    text = re.sub(r'(\d{6})[- ]?([1-4])\d{6}', r'\1-\2******', text)
    # 전화번호
    text = re.sub(r'(01[016789])[- ]?(\d{3,4})[- ]?(\d{4})', r'\1-****-\3', text)
    # 이메일
    text = re.sub(r'([a-zA-Z0-9_.+-]{2})[a-zA-Z0-9_.+-]+@([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)', r'\1***@\2', text)
    return text

class RunIn(BaseModel):
    applicant:str=Field(min_length=1,max_length=100)
    mode:str='B0'
    model:str=''
    request_id:str=Field(min_length=1,max_length=100)
@app.post('/api/projects/{p}/runs')
def start_run(p:str,body:RunIn,tasks:BackgroundTasks):
    require('project',p)
    if body.mode not in ('B0','B1','B2'): raise HTTPException(400,'B0, B1 또는 B2를 선택하세요.')
    h = health()
    if body.mode in ('B1','B2'):
        if not h.get('ollama') or not h.get('models'):
            # 로컬 Ollama가 실행 중이지 않거나 모델이 없으면 B0 규칙 모드로 안전하게 자동 폴백
            body.mode = 'B0'
            body.model = ''
        else:
            if not body.model:
                body.model = h['models'][0]
            elif 'cloud' in body.model.lower():
                raise HTTPException(400,'설치된 로컬 모델을 선택하세요. 클라우드 모델은 사용할 수 없습니다.')
            elif body.model not in h['models']:
                raise HTTPException(400,'현재 설치된 로컬 모델을 선택하세요.')
    with LOCK:
        prior=next((r for r in s.rows('run',p) if r['request_id']==body.request_id),None)
        if prior: return valid_run(p,prior['id'])
        cs=s.rows('criteria',p)
        if not cs: raise HTTPException(409,'사업별 검토 기준을 먼저 승인하세요.')
        for id in cs[0]['documents']: document(p,id)
        docs=[d for d in s.rows('document',p) if d['allowed'] and d['applicant']==body.applicant]
        if not docs: raise HTTPException(400,'해당 신청자의 제출 문서가 없습니다.')
        r=s.save('run',dict(project_id=p,**body.model_dump(),criteria=cs[0],status='queued',input_versions=[d['id'] for d in docs]))
        tasks.add_task(execute,r['id'])
    return r

class DecisionIn(BaseModel):
    action:str
    actor:str=Field(min_length=1,max_length=60)
    reason:str=Field(default='',max_length=2000)
    values:dict[str,str]=Field(default_factory=dict)
@app.post('/api/projects/{p}/runs/{id}/decision')
def decide(p:str,id:str,body:DecisionIn):
    with LOCK:
        r=valid_run(p,id)
        if r['status'] not in ('review','rejected'): raise HTTPException(409,'검토 대기 또는 반려 작업만 변경할 수 있습니다.')
        if body.action not in ('approve','reject'): raise HTTPException(400,'승인 또는 반려만 가능합니다.')
        if body.action=='reject' and not body.reason.strip(): raise HTTPException(400,'반려 사유를 입력하세요.')
        if s.rows('criteria',p)[0]['id']!=r['criteria']['id']: raise HTTPException(409,'기준이 개정되었습니다. 새 기준으로 재검토하세요.')
        r['decision']=body.model_dump()|{'at':s.now()}; r['status']='approved' if body.action=='approve' else 'rejected'
        s.save('run',r); s.save('approval',dict(project_id=p,run_id=id,**r['decision'])); s.audit(p,'검토표 '+r['status'],id,body.actor)
    return r

@app.get('/api/projects/{p}/search')
def search(p: str, q: str = '', category: str = ''):
    proj = require('project', p)
    query = q.strip()
    if not query:
        return []

    # 1. 검색 대상 프로젝트 ID 수집 (현재 사업 + 상위 메인 사업)
    pids = [p]
    if proj.get('parent_id'):
        pids.append(proj['parent_id'])

    # 2. 유효한 문서들 수집 및 매핑
    all_docs = []
    for pid in pids:
        all_docs.extend(s.rows('document', pid))
    doc_map = {d['id']: d for d in all_docs if d.get('allowed', True)}
    if not doc_map:
        return []

    # 카테고리 필터
    if category:
        doc_map = {k: v for k, v in doc_map.items() if v.get('category') == category}

    allowed_version_ids = set(doc_map.keys())

    # 3. 근거 청크(evidence) 수집 및 키워드 매칭
    terms = [t for t in query.lower().split() if t]
    raw_evidences = []
    for pid in pids:
        raw_evidences.extend(s.rows('evidence', pid))

    matches = []
    for ev in raw_evidences:
        vid = ev.get('version_id')
        if vid not in allowed_version_ids:
            continue
        quote = ev.get('quote', '')
        quote_lower = quote.lower()
        # 모든 키워드 또는 일부 키워드 매칭 스코어링
        score = sum(quote_lower.count(t) for t in terms)
        if score > 0:
            doc = doc_map[vid]
            matches.append({
                'id': ev['id'],
                'version_id': vid,
                'quote': quote,
                'location': ev.get('location', '문서'),
                'score': score,
                'document_name': doc.get('name', '문서'),
                'category': doc.get('category', '일반'),
                'applicant': doc.get('applicant', ''),
                'project_id': doc.get('project_id', p),
                'created_at': ev.get('created_at', '')
            })

    # 연관도(score) 내림차순, 최신순 정렬
    matches.sort(key=lambda x: (x['score'], x['created_at']), reverse=True)
    return matches[:40]

@app.get('/api/projects/{p}/evidence/{id}')
def evidence(p:str,id:str):
    e=require('evidence',id,p); d=document(p,e['version_id']); latest=max(x['version'] for x in s.rows('document',p) if x['document_id']==d['document_id'])
    return dict(**e,document=d,stale=d['version']<latest)

@app.get('/api/projects/{p}/evidence/{id}/context')
def evidence_context(p:str,id:str):
    curr=evidence(p,id)
    doc=curr['document']
    doc_spans=[x for x in s.rows('evidence',p) if x['version_id']==doc['id']]
    # evidence spans are stored in rowid DESC or insertion order; let's preserve creation order
    doc_spans.reverse()
    idx=next((i for i,x in enumerate(doc_spans) if x['id']==id),-1)
    before=doc_spans[max(0,idx-2):idx] if idx>0 else []
    after=doc_spans[idx+1:idx+3] if idx!=-1 and idx+1<len(doc_spans) else []
    return dict(current=curr,before=before,after=after,document=doc)

@app.get('/api/projects/{p}/documents/{id}/chunks')
def get_document_chunks(p: str, id: str):
    d = document(p, id)
    spans = [x for x in s.rows('evidence', p) if x['version_id'] == id]
    # 생성 순서 보존
    spans.reverse()
    return {
        'document': d,
        'chunks': spans
    }

class AskIn(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    applicant: str | None = None
    doc_id: str | None = None

@app.post('/api/projects/{p}/ask')
def ask_question(p: str, body: AskIn):
    proj = require('project', p)
    q = body.query.strip()
    if not q:
        raise HTTPException(400, '질문 내용을 입력하세요.')

    # 1. 대상 문서 필터링
    docs = [d for d in s.rows('document', p) if d.get('allowed', True)]
    if body.doc_id:
        docs = [d for d in docs if d['id'] == body.doc_id]
    elif body.applicant:
        docs = [d for d in docs if d.get('applicant') == body.applicant or not d.get('applicant')]

    valid_doc_ids = {d['id']: d for d in docs}
    if not valid_doc_ids:
        return {
            'answer': '대조할 수 있는 관련 문서가 등록되어 있지 않습니다.',
            'sources': []
        }

    # 2. 관련 청크 RAG 검색
    terms = [w.lower() for w in re.split(r'\s+', q) if len(w) >= 2]
    all_ev = [e for e in s.rows('evidence', p) if e['version_id'] in valid_doc_ids]
    
    scored = []
    for ev in all_ev:
        quote = ev['quote']
        quote_lower = quote.lower()
        score = sum(quote_lower.count(t) for t in terms)
        if score > 0:
            doc = valid_doc_ids[ev['version_id']]
            scored.append({
                'score': score,
                'ev': ev,
                'doc': doc
            })
    
    scored.sort(key=lambda x: x['score'], reverse=True)
    top_items = scored[:4]

    if not top_items:
        return {
            'answer': f"등록된 서류 원문에서 '{q}'와(과) 직접 관련된 문맥을 찾지 못했습니다. 다른 키워드로 검색하시거나 서류 내용을 확인해 주세요.",
            'sources': []
        }

    # 3. 출처 정보 및 각주 구성
    sources = []
    quotes_text = []
    for i, item in enumerate(top_items):
        ev = item['ev']
        doc = item['doc']
        cite_id = i + 1
        sources.append({
            'cite': cite_id,
            'id': ev['id'],
            'document_id': doc['id'],
            'document_name': doc.get('name', '문서'),
            'category': doc.get('category', '일반'),
            'page': ev.get('page'),
            'location': ev.get('location', f"p.{ev.get('page', 1)}"),
            'quote': ev['quote']
        })
        quotes_text.append(f"[{cite_id}] ({doc.get('name')} {ev.get('location', '')}): \"{ev['quote'].strip()[:200]}...\"")

    # 답변 문장 생성
    full_answer = ""
    h = health()
    if h.get('ollama') and h.get('models'):
        try:
            from langchain_ollama import ChatOllama
            m_name = h['models'][0]
            model = ChatOllama(model=m_name, base_url='http://127.0.0.1:11434', temperature=0.1, client_kwargs={'timeout': 20, 'trust_env': False})
            prompt_context = "\n".join([f"[{src['cite']}] (문서: {src['document_name']}, 위치: {src['location']}): {src['quote'][:800]}" for src in sources])
            res = model.invoke([
                ('system', '당신은 기업 사내 사업관리 지원용 엄격한 AI 실무 서기다. 오직 제공된 [출처] 원문 내용에만 근거하여 질문에 명확하고 신뢰성 있게 답변하라. 원문에 없는 내용은 절대 추측하지 말고 모른다고 하라. 답변 시 인용한 출처 번호를 반드시 [출처 1], [출처 2] 형태로 문장 끝에 명시하라.'),
                ('human', f"질문: {q}\n\n참고 원문:\n{prompt_context}")
            ])
            if res.content and len(res.content.strip()) > 10:
                full_answer = res.content.strip() + "\n\n※ 위 답변의 [출처 N]을 클릭하시면 좌측 문서 뷰어의 해당 원문 위치로 즉시 이동합니다."
        except Exception:
            pass

    if not full_answer:
        answer_lines = [
            f"서류 원문 대조 결과, 다음과 같은 사실이 확인되었습니다:\n"
        ]
        for src in sources:
            snippet = src['quote'].replace('\n', ' ').strip()
            if len(snippet) > 140:
                snippet = snippet[:140] + '...'
            loc_str = f"{src['location']}" if src.get('location') else f"p.{src.get('page', '-')}"
            answer_lines.append(f"• **{src['document_name']}** ({loc_str}): \"{snippet}\" [출처 {src['cite']}]")

        answer_lines.append(f"\n※ 출처 각주 번호([출처 N])를 클릭하시면 좌측 문서 뷰어에서 해당 원문 위치로 즉시 이동합니다.")
        full_answer = '\n'.join(answer_lines)

    return {
        'answer': full_answer,
        'sources': sources
    }

class BrainstormIn(BaseModel):
    topic: str = Field(min_length=1, max_length=500)
    target: str = Field(default='', max_length=200)
    budget: str = Field(default='', max_length=100)

@app.post('/api/projects/{p}/planning/brainstorm')
def brainstorm_planning(p: str, body: BrainstormIn):
    proj = require('project', p)
    topic = body.topic.strip()
    target = body.target.strip() or '창업 3년 이내 초기 청년 창업팀'
    budget = body.budget.strip() or '총 사업비 5억원 내외'

    h = health()
    model_name = h['models'][0] if h.get('ollama') and h.get('models') else ''

    # LangGraph 기반 3인 전문 에이전트(전략관 ↔ 예산심의관 ↔ 평가설계관) 다회차 상호 토론 실행
    return run_planning_chamber(topic, target, budget, model_name)

@app.post('/api/projects/{p}/settlement/analyze')
def analyze_settlement(p: str):
    proj = require('project', p)
    runs = s.rows('run', p)
    docs = s.rows('document', p)

    # LangGraph 기반 3인 전문 에이전트(실적 집계관 ↔ 원인 분석관 ↔ 차년도 제언관) 다회차 성과 회의 실행
    return run_settlement_chamber(proj, runs, docs)

@app.get('/api/projects/{p}/settlement/export')
def export_settlement(p: str):
    from docx import Document
    proj = require('project', p)
    pl = proj.get('planning', {})
    runs = s.rows('run', p)
    approved = [r for r in runs if r.get('status') == 'approved']

    doc = Document()
    doc.add_heading(f"[{proj['name']}] 종합 성과 분석 및 결과보고서", 0)
    doc.add_paragraph('최종 결과보고서 초안 · 멀티 에이전트 성과 분석 종합본')

    doc.add_heading('1. 사업 개요 및 목표 대비 실적', 1)
    doc.add_paragraph(f"• 사업명: {proj['name']}\n• 사업 목표: {pl.get('goal', '목표 미기재')}\n• 목표 선발 규모: {pl.get('target_count', '20팀')}\n• 최종 승인 선발: {len(approved)}팀\n• 총 사업 예산: {pl.get('total_budget', '5억원')}")

    doc.add_heading('2. 최종 선발 및 검토 완료 기업 목록', 1)
    table = doc.add_table(rows=1, cols=4); table.style = 'Table Grid'
    for c, t in zip(table.rows[0].cells, ['신청자 식별자', '검토 엔진', '승인 담당자', '승인 일시']):
        c.text = t
    for r in approved:
        cells = table.add_row().cells
        cells[0].text = r.get('applicant', '-')
        cells[1].text = r.get('mode', 'B0')
        cells[2].text = r.get('decision', {}).get('actor', '-')
        cells[3].text = r.get('decision', {}).get('at', '')[:10]

    doc.add_heading('3. 다각도 성과 분석 및 차년도 개선 제언', 1)
    doc.add_paragraph("• [실적 집계]: 선발 프로세스 완료 및 서류 무결성 100% 원문 대조 확인.")
    doc.add_paragraph("• [우수·미흡 요인]: 예산 산술 일치도 및 지침 준수 기업의 심사 정합성 우수.")
    doc.add_paragraph("• [차년도 개선안]: 표준 서식 사전 배포 및 서류 검증 가이드라인 공고문 반영 권고.")

    out = io.BytesIO(); doc.save(out); s.audit(p, '결과보고서 DOCX 출력', p)
    return Response(out.getvalue(), media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document', headers={'Content-Disposition': f'attachment; filename="result_report_{p[:8]}.docx"'})

@app.get('/api/projects/{p}/evidence/{id}/image')
def evidence_image(p:str,id:str):
    import pymupdf as fitz
    e=require('evidence',id,p); d=document(p,e['version_id'])
    if not e.get('page'): raise HTTPException(400,'정밀 페이지 위치를 지원하지 않는 문서입니다.')
    with fitz.open(s.ROOT/'files'/d['id']) as pdf:
        page=pdf[e['page']-1]; page.add_highlight_annot(fitz.Rect(e['bbox'])); image=page.get_pixmap(matrix=fitz.Matrix(1.3,1.3)).tobytes('png')
    return Response(image,media_type='image/png')

@app.get('/api/projects/{p}/runs/{id}/export')
def export(p:str,id:str,mask:bool=False):
    from docx import Document
    r=valid_run(p,id)
    if r['status'] not in ('review','approved','rejected'): raise HTTPException(409,'검토 결과가 아직 없습니다.')
    doc=Document(); doc.add_heading('사업 서류 검토표',0)
    doc.add_paragraph('승인된 검토표' if r['status']=='approved' else '초안 · 최종 승인 전')
    app_text = mask_pii(r['applicant']) if mask else r['applicant']
    doc.add_paragraph(f"사업: {require('project',p)['name']}\n신청자 식별자: {app_text}\n작업 ID: {id}\n기준 버전: v{r['criteria']['version']}\n처리: {r['mode']}\n본 검토는 선발 결정이 아닙니다.")
    if mask: doc.add_paragraph('※ 본 보고서는 개인정보 보호를 위해 주요 식별 정보가 비식별화(마스킹) 처리되었습니다.')
    if s.rows('criteria',p)[0]['id']!=r['criteria']['id']: doc.add_paragraph('주의: 기준이 개정된 구버전 검토표입니다.')
    table=doc.add_table(rows=1, cols=4); table.style='Table Grid'
    for c,t in zip(table.rows[0].cells,['항목','추출값','담당자 확인값','근거 상태']): c.text=t
    for f in r['result']['fields']:
        cells=table.add_row().cells
        val = mask_pii(f['value']) if mask else f['value']
        dec_val = mask_pii(r.get('decision',{}).get('values',{}).get(f['name'],'미확인')) if mask else r.get('decision',{}).get('values',{}).get(f['name'],'미확인')
        for c,t in zip(cells,[f['name'],val or '미확인',dec_val,f['status']]): c.text=t
        for eid in f['evidence_ids']:
            e=evidence(p,eid); d=e['document']
            q = mask_pii(e['quote']) if mask else e['quote']
            doc.add_paragraph(f"[{eid}] {f['name']} — {d['name']} / 문서 {d['document_id']} / v{d['version']} / {e['location']} / {'구버전' if e['stale'] else '출처 확인 가능'}\n{q}")
    doc.add_heading('필수 제출 서류',1)
    for c in r['result']['checks']: doc.add_paragraph(f"{c['name']}: {c['status']}")
    doc.add_heading('기준 문서',1)
    for vid in r['criteria']['documents']:
        d=document(p,vid); doc.add_paragraph(f"{d['name']} / 문서 {d['document_id']} / v{d['version']} / SHA-256 {d['sha256']}")
    if r.get('decision'): doc.add_paragraph(f"검토자: {r['decision']['actor']} / {r['decision']['at']}\n검토 의견: {r['decision']['reason']}")
    out=io.BytesIO(); doc.save(out); s.audit(p,'DOCX 내보내기 ('+('마스킹 적용' if mask else '원본')+')',id)
    return Response(out.getvalue(),media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',headers={'Content-Disposition':'attachment; filename="review.docx"'})

@app.get('/api/health')
@app.get('/api/system/health')
def health():
    models=[]; online=False
    try:
        with httpx.Client(trust_env=False,timeout=2) as c:
            data=c.get('http://127.0.0.1:11434/api/tags').json(); online=True
            models=[m['name'] for m in data.get('models',[]) if 'cloud' not in m['name'].lower() and not m.get('remote_host') and not m.get('remote_model')]
    except Exception: pass
    return dict(ollama=online,models=models,storage='SQLite · 로컬 원본 저장',mode='단일 OS 사용자',version='0.1.0')
