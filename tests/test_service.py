import io
import pytest
from fastapi.testclient import TestClient
from ventureops import storage as s
from ventureops.app import app

@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setattr(s,'ROOT',tmp_path)
    (tmp_path/'files').mkdir()
    with TestClient(app) as c:
        c.get('/'); c.headers['X-VentureOps']='local'; yield c

def project(c,name='시험사업'):
    return c.post('/api/projects',json={'name':name}).json()['id']

def upload(c,p,name,text,applicant='',category='모집 공고',previous=''):
    return c.post(f'/api/projects/{p}/documents',files={'file':(name,text)},data={'category':category,'applicant':applicant,'previous':previous}).json()

def setup(c):
    p=project(c); d=upload(c,p,'기준.txt','신청서 1부 제출. 사업 아이템을 기재하세요.')
    criteria=c.post(f'/api/projects/{p}/criteria',json={'documents':[d['id']],'required':['신청서','동의서'],'fields':['사업 아이템','신청자 식별자'],'actor':'시험 담당자'})
    assert criteria.status_code==200
    a=upload(c,p,'신청.txt','사업 아이템: 합성 시험 서비스\n신청자 식별자: TEST-001','TEST-001','신청서')
    r=c.post(f'/api/projects/{p}/runs',json={'applicant':'TEST-001','request_id':'one'}).json()
    return p,d,a,r['id']

def overview(c,p): return c.get(f'/api/projects/{p}/overview').json()

def test_review_approval_export_and_idempotency(client):
    c=client;p,d,a,r=setup(c);result=overview(c,p)['runs'][0]
    assert result['status']=='review'
    assert result['result']['fields'][0]['value']=='합성 시험 서비스'
    assert [x['status'] for x in result['result']['checks']]==['제출 확인','미제출']
    same=c.post(f'/api/projects/{p}/runs',json={'applicant':'TEST-001','request_id':'one'}).json()
    assert same['id']==r and len(overview(c,p)['runs'])==1
    assert c.post(f'/api/projects/{p}/runs/{r}/decision',json={'action':'reject','actor':'시험','reason':''}).status_code==400
    assert c.post(f'/api/projects/{p}/runs/{r}/decision',json={'action':'approve','actor':'시험','values':{'사업 아이템':'담당자 확인값'}}).status_code==200
    response=c.get(f'/api/projects/{p}/runs/{r}/export');assert response.status_code==200
    from docx import Document
    doc=Document(io.BytesIO(response.content));text='\n'.join(p.text for p in doc.paragraphs)
    assert '승인된 검토표' in text and 'EvidenceSpan' not in text and a['document_id'] in text
    assert str(s.ROOT) not in text
    assert '담당자 확인값' in '\n'.join(cell.text for row in doc.tables[0].rows for cell in row.cells)
    assert c.post(f'/api/projects/{p}/runs/{r}/decision',json={'action':'approve','actor':'시험'}).status_code==409

def test_scope_revoke_and_invalid_evidence(client):
    c=client;p,d,a,r=setup(c);other=project(c,'다른 사업');eid=overview(c,p)['runs'][0]['result']['fields'][0]['evidence_ids'][0]
    assert c.get(f'/api/projects/{other}/evidence/{eid}').status_code==404
    assert c.get(f'/api/projects/{other}/documents/{a["id"]}/original').status_code==404
    assert c.get(f'/api/projects/{p}/evidence/not-real').status_code==404
    c.post(f'/api/projects/{p}/documents/{a["id"]}/access',json={'allowed':False})
    assert c.get(f'/api/projects/{p}/evidence/{eid}').status_code==403
    assert c.get(f'/api/projects/{p}/runs/{r}/export').status_code==403
    assert overview(c,p)['runs'][0]['restricted']
    assert '합성 시험 서비스' not in str(overview(c,p))

def test_criteria_gate_and_revision(client):
    c=client;p=project(c)
    assert c.post(f'/api/projects/{p}/runs',json={'applicant':'x','request_id':'1'}).status_code==409
    p,d,a,r=setup(c)
    c.post(f'/api/projects/{p}/criteria',json={'documents':[d['id']],'required':['신청서'],'fields':['사업 아이템'],'actor':'개정 담당자'})
    assert c.post(f'/api/projects/{p}/runs/{r}/decision',json={'action':'approve','actor':'시험'}).status_code==409

def test_pdf_evidence_and_revision(client):
    import pymupdf as fitz
    c=client;p=project(c)
    pdf=fitz.open();page=pdf.new_page();page.insert_text((70,80),'Application: synthetic evidence');raw=pdf.tobytes();pdf.close()
    d=upload(c,p,'test.pdf',raw)
    ev=s.rows('evidence',p)[0]
    assert ev['page']==1 and 'synthetic evidence' in ev['quote']
    response=c.get(f'/api/projects/{p}/evidence/{ev["id"]}/image');assert response.status_code==200 and response.content.startswith(b'\x89PNG')
    new=upload(c,p,'test.pdf',raw,previous=d['id'])
    assert new['version']==2 and new['duplicate']
    assert c.get(f'/api/projects/{p}/evidence/{ev["id"]}').json()['stale']
    assert c.get(f'/api/projects/{p}/documents/{d["id"]}/original').content==raw

def test_failure_and_ambiguity(client):
    c=client;p,d,a,r=setup(c)
    bad=upload(c,p,'scan.hwp',b'bad data','TEST-001','동의서');assert bad['parse_status']=='failed'
    upload(c,p,'conflict.txt','사업 아이템: 다른 값','TEST-001','신청서')
    c.post(f'/api/projects/{p}/runs',json={'applicant':'TEST-001','request_id':'two'})
    result=overview(c,p)['runs'][0]['result'];assert result['fields'][0]['status']=='출처 충돌'
    assert result['fields'][0]['value']==''
    assert [x['status'] for x in result['checks']]==['중복','읽기 실패']

def test_local_security(client):
    c=client
    assert c.post('/api/projects',json={'name':'x'},headers={'Origin':'https://evil.example'}).status_code==403
    assert c.get('/api/projects',headers={'Host':'evil.example'}).status_code==403
    c.cookies.clear();assert c.get('/api/projects').status_code==401

def test_project_hierarchy_and_planning(client):
    c=client
    # 1. 메인 사업 생성
    main_res=c.post('/api/projects',json={'name':'2026 청년창업 총괄','description':'총괄 모사업'})
    assert main_res.status_code==200
    main_id=main_res.json()['id']

    # 2. 서브 사업 생성
    sub_res=c.post('/api/projects',json={'name':'1차 딥테크 트랙','description':'하위 세부 트랙','parent_id':main_id})
    assert sub_res.status_code==200
    sub_id=sub_res.json()['id']

    # 3. 메인 사업 overview에 서브사업 통계가 포함되는지 확인
    main_ov=c.get(f'/api/projects/{main_id}/overview').json()
    assert len(main_ov['subprojects'])==1
    assert main_ov['subprojects'][0]['id']==sub_id
    assert main_ov['subprojects'][0]['name']=='1차 딥테크 트랙'

    # 4. 서브 사업 overview에 상위 모사업 정보가 연결되는지 확인
    sub_ov=c.get(f'/api/projects/{sub_id}/overview').json()
    assert sub_ov['parent']['id']==main_id

    # 5. 사업기획 저장 및 조회
    plan_body={
        'goal':'AI 및 딥테크 청년 창업가 20팀 집중 육성',
        'target_audience':'만 39세 이하 예비창업자',
        'target_count':'20팀',
        'total_budget':'1,000,000,000원',
        'schedule':'2026.03~12',
        'status':'approved',
        'actor':'총괄기획자'
    }
    c.post(f'/api/projects/{sub_id}/planning',json=plan_body)
    sub_plan=c.get(f'/api/projects/{sub_id}/planning').json()
    assert sub_plan['goal']==plan_body['goal']
    assert sub_plan['status']=='approved'

    # 6. 사업추진계획서 DOCX 출력
    plan_export=c.get(f'/api/projects/{sub_id}/planning/export')
    assert plan_export.status_code==200
    from docx import Document
    doc=Document(io.BytesIO(plan_export.content))
    doc_text='\n'.join(p.text for p in doc.paragraphs)
    assert '사업추진계획서' in doc_text
    assert '1차 딥테크 트랙' in doc_text
    assert '2026 청년창업 총괄' in doc_text

def test_project_and_criteria_management_and_doc_delete(client, tmp_path):
    c=client
    # 1. 사업 생성 및 수정 테스트
    p1=c.post('/api/projects',json={'name':'수정전 사업명'}).json()['id']
    patch_res=c.patch(f'/api/projects/{p1}',json={'name':'수정후 사업명','description':'설명 추가'})
    assert patch_res.status_code==200 and patch_res.json()['name']=='수정후 사업명'

    # 서브사업 생성 및 상위사업 변경
    p2=c.post('/api/projects',json={'name':'서브 트랙','parent_id':p1}).json()['id']
    # 산하 서브사업이 있는 p1 삭제 시도 -> 차단(400)
    assert c.delete(f'/api/projects/{p1}').status_code==400

    # 서브사업 p2를 독립 메인사업으로 승격(parent_id='')
    c.patch(f'/api/projects/{p2}',json={'parent_id':''})
    assert c.get(f'/api/projects/{p2}/overview').json()['project'].get('parent_id') is None

    # 이제 p1 삭제 가능
    assert c.delete(f'/api/projects/{p1}').status_code==200

    # 2. 검토 기준(Criteria) 수정 및 삭제 테스트
    d=upload(c,p2,'지침.txt','신청 서류 안내')
    crit=c.post(f'/api/projects/{p2}/criteria',json={
        'documents':[d['id']],
        'required':['신청서'],
        'fields':['대표자'],
        'actor':'담당자A'
    }).json()
    crit_id=crit['id']

    # 기준 수정
    up_res=c.patch(f'/api/projects/{p2}/criteria/{crit_id}',json={
        'required':['신청서','사업계획서'],
        'fields':['대표자','아이템'],
        'actor':'담당자B'
    })
    assert up_res.status_code==200
    assert up_res.json()['required']==['신청서','사업계획서']
    assert up_res.json()['fields']==['대표자','아이템']

    # 기준 삭제
    del_crit=c.delete(f'/api/projects/{p2}/criteria/{crit_id}')
    assert del_crit.status_code==200
    assert len(s.rows('criteria',p2))==0

    # 3. 문서 삭제 테스트
    doc_to_delete=upload(c,p2,'삭제용서류.txt','내용입니다','APP-01','신청서')
    doc_id=doc_to_delete['id']
    assert len(s.rows('document',p2))==2  # 지침.txt + 삭제용서류.txt
    assert len(s.rows('evidence',p2))>0

    del_doc=c.delete(f'/api/projects/{p2}/documents/{doc_id}')
    assert del_doc.status_code==200
    assert s.get('document',doc_id) is None
    # evidence 레코드도 삭제되었는지 확인
    evs=[e for e in s.rows('evidence',p2) if e.get('version_id')==doc_id]
    assert len(evs)==0
    # 4. 사업별 local_folder 지정 및 업로드 동기화 테스트
    test_local_dir = tmp_path / 'my_local_backup'
    up_folder = c.patch(f'/api/projects/{p2}', json={'local_folder': str(test_local_dir)})
    assert up_folder.status_code == 200
    assert up_folder.json()['local_folder'] == str(test_local_dir.resolve())
    assert test_local_dir.exists()

    sync_doc = upload(c, p2, '로컬동기화문서.txt', '로컬 백업 내용', 'APP-99', '기타')
    assert (test_local_dir / '로컬동기화문서.txt').exists()
    assert (test_local_dir / '로컬동기화문서.txt').read_text() == '로컬 백업 내용'

def test_ai_features_and_settlement(client):
    c = client
    p = project(c, 'AI기능검증사업')

    # 1. 01 기획 브레인스토밍 테스트 (다회차 3라운드 토론)
    b_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': '청년 창업 생태계 활성화',
        'target': '만 39세 이하 청년',
        'budget': '3억원'
    })
    assert b_res.status_code == 200
    b_data = b_res.json()
    assert len(b_data['dialogue']) >= 7
    assert any(d.get('round') == 3 for d in b_data['dialogue'])
    assert '청년' in b_data['draft_plan']['target_audience']

    # 2. 02 공고문 기준 자동 발췌 테스트
    upload(c, p, '모집공고.txt', '필수 제출서류: 참가신청서, 사업계획서, 개인정보수집동의서, 사업자등록증\n지원내용: 총사업비 및 정부지원금 매칭')
    crit_auto = c.post(f'/api/projects/{p}/criteria/auto-extract')
    assert crit_auto.status_code == 200
    ca_data = crit_auto.json()
    assert '사업계획서' in ca_data['required']
    assert '총사업비' in ca_data['fields']

    # 3. 06 성과 분석 및 결과보고서 출력 테스트 (다회차 3라운드 회의)
    set_res = c.post(f'/api/projects/{p}/settlement/analyze')
    assert set_res.status_code == 200
    s_data = set_res.json()
    assert len(s_data['dialogue']) >= 5
    assert any(d.get('round') == 3 for d in s_data['dialogue'])

    exp_res = c.get(f'/api/projects/{p}/settlement/export')
    assert exp_res.status_code == 200
    assert len(exp_res.content) > 100
