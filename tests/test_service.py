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

def test_service_design_toolkit_and_synthetic_users(client):
    c = client
    p = project(c, '서비스디자인검증사업')

    # 서비스디자인 툴킷 & 합성사용자 FGI 실행
    res = c.post(f'/api/projects/{p}/planning/service-design', json={
        'topic': '지역 유휴공간 활용 청년 소셜벤처 육성',
        'target': '예비 및 3년 미만 청년 소셜벤처',
        'budget': '4억원'
    })
    assert res.status_code == 200
    data = res.json()
    assert data['ok'] is True

    # 1. 대규모 어피니티 다이어그램 클러스터 검증 (KJ Method 6대 축 & 60+장 집적)
    clusters = data['affinity_clusters']
    assert len(clusters) >= 6
    cluster_themes = [cl['theme'] for cl in clusters]
    assert any('바우처' in theme for theme in cluster_themes)
    assert any('사다리형' in theme for theme in cluster_themes)
    total_cards = sum(len(cl['cards']) for cl in clusters)
    assert total_cards >= 60
    for cl in clusters:
        assert 'border_color' in cl
        assert len(cl['cards']) >= 5

    # 2. 이해관계자 페르소나 및 고객 여정 맵 (Customer Journey Map & HMW)
    assert len(data['personas']) == 3
    journey = data['journey_map']
    assert len(journey) == 4
    stages = [j['stage'] for j in journey]
    assert any('모집 및 접수' in s for s in stages) and any('정산' in s for s in stages)
    for j in journey:
        assert 'user_feeling' in j
        assert 'admin_task' in j
        assert j['hmw'].startswith('HMW')

    # 3. 1단계 타깃 기반 동적 페르소나 자동 생성 API 검증
    gen_res = c.post(f'/api/projects/{p}/planning/personas/generate', json={
        'topic': '지역 소셜벤처 육성',
        'target': '소셜벤처 창업팀',
        'budget': '4억원'
    })
    assert gen_res.status_code == 200
    gen_data = gen_res.json()
    assert gen_data['ok'] is True
    assert len(gen_data['personas']) == 4
    for p_item in gen_data['personas']:
        assert 'business_item' in p_item and len(p_item['business_item']) > 0
        assert 'product_detail' in p_item and len(p_item['product_detail']) > 0
        assert 'biz_stage' in p_item and len(p_item['biz_stage']) > 0
        assert 'founder_profile' in p_item and len(p_item['founder_profile']) > 0

    # 4. 1:1 대화형 심층 인터뷰 (In-depth Interview) API 검증
    target_persona = gen_data['personas'][0]
    chat_res = c.post(f'/api/projects/{p}/planning/interview/chat', json={
        'persona': target_persona,
        'question': '시제품 500만원 선불 바우처 지급 방식에 대해 어떻게 생각하시나요?',
        'history': [],
        'topic': '소셜벤처 육성',
        'target': '소셜벤처'
    })
    assert chat_res.status_code == 200
    chat_data = chat_res.json()
    assert chat_data['ok'] is True
    assert len(chat_data['result']['answer']) > 10
    assert 'barrier_score' in chat_data['result']
    assert 'sentiment' in chat_data['result']

    # 5. 인터뷰 기록 조회 API 검증
    logs_res = c.get(f'/api/projects/{p}/planning/interview/logs')
    assert logs_res.status_code == 200
    logs_data = logs_res.json()
    assert len(logs_data['interview_logs']) >= 1

    # 6. 종합 기획안 자동 산출 검증
    draft = data['draft_plan']
    assert '소셜벤처' in draft['target_audience']
    assert '4억원' in draft['total_budget']
    assert '사다리형' in draft['goal']

def test_chamber_and_core_navigation_routes(client):
    c = client
    # 회의실 라우트 접근성 검증
    res_chamber = c.get('/chamber')
    assert res_chamber.status_code == 200
    assert '회의실' in res_chamber.text
    assert 'chamber.js' in res_chamber.text

    # 기존 /planning 경로의 회의실 매핑 호환성 검증
    res_plan = c.get('/planning')
    assert res_plan.status_code == 200
    assert '회의실' in res_plan.text

    # 서류대조 및 전체 문서검색함 라우트 검증
    res_runs = c.get('/runs')
    assert res_runs.status_code == 200
    assert '서류대조' in res_runs.text

    res_search = c.get('/search')
    assert res_search.status_code == 200
    assert '전체 문서검색함' in res_search.text

def test_n_round_chamber_and_chatbot_rag(client):
    c = client
    p = project(c, 'N라운드및챗봇검증사업')

    # 1. 문서 등록 후 조사 포함 자연어 질문 테스트 (RAG 한국어 스마트 매칭)
    upload(c, p, '운영지침.txt', '제3조(지원자격) 본 사업의 신청 자격은 만 39세 이하 청년 창업자로서 공고일 기준 3년 이내 기업에 한한다.\n제5조(지원금) 총사업비의 80% 이내에서 최대 5천만원을 지원한다.')
    
    ask_res = c.post(f'/api/projects/{p}/ask', json={
        'query': '지원 자격 요건이 뭐야?'
    })
    assert ask_res.status_code == 200
    ask_data = ask_res.json()
    assert len(ask_data['sources']) >= 1
    assert '[출처 1]' in ask_data['answer'] or '[1]' in ask_data['answer']
    assert 'id' in ask_data['sources'][0] and 'evidence_id' in ask_data['sources'][0]

    # 2. 멀티 에이전트 5라운드 심의 토론 테스트
    b5_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': '청년 로컬크리에이터 육성',
        'target': '3년 이내 청년',
        'budget': '5억원',
        'rounds': 5
    })
    assert b5_res.status_code == 200
    b5_data = b5_res.json()
    assert any(d.get('round') == 5 for d in b5_data['dialogue'])
    assert b5_data['rounds_completed'] >= 5

    # 3. 추가 라운드 속개 (+1R 이어하기) 테스트 (6라운드 진행)
    cont_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': '청년 로컬크리에이터 육성',
        'target': '3년 이내 청년',
        'budget': '5억원',
        'existing_messages': b5_data['dialogue']
    })
    assert cont_res.status_code == 200
    cont_data = cont_res.json()
    assert any(d.get('round') == 6 for d in cont_data['dialogue'])
    assert cont_data['rounds_completed'] == 6

    # 4. 담당자 직접 개입 토론 지시 테스트
    inter_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': '청년 로컬크리에이터 육성',
        'target': '3년 이내 청년',
        'budget': '5억원',
        'existing_messages': cont_data['dialogue'],
        'interjection': '자부담금 10% 대신 현물 5%로 완화할 수 있는지 검토하고 환수 예외 규정을 두어라.'
    })
    assert inter_res.status_code == 200
    inter_data = inter_res.json()
    user_msgs = [d for d in inter_data['dialogue'] if '담당자' in d['role']]
    assert len(user_msgs) >= 1
    assert '현물 5%' in user_msgs[0]['message']
    assert inter_data['rounds_completed'] == 7

def test_convergence_chamber(client):
    c = client
    p = c.post('/api/projects', json={'name': '거시미시 수렴 테스트 사업'}).json()['id']
    res = c.post(f'/api/projects/{p}/convergence')
    assert res.status_code == 200
    data = res.json()
    assert 'dialogue' in data
    assert 'matrix' in data
    assert 'summary' in data
    assert len(data['dialogue']) >= 3
    roles = [d['role'] for d in data['dialogue']]
    assert '거시 전략관' in roles
    assert '미시 현장관' in roles
    assert '전략 수렴관' in roles
    assert data['summary']['alignment_score'] >= 90
    assert len(data['matrix']) == 3

    # 1단계 기획 자료 + 2단계 FGI 데이터 + 지정 폴더 문서가 있는 실무 환경 검증
    # 문서 등록
    upload(c, p, '2026공고지침서.txt', '공고: 청년 딥테크 기업 30팀을 선발하여 총 사업비 12억원을 차등 지원함.')
    # 1단계 기획 토론 실행
    b_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': '글로벌 딥테크 스케일업 지원사업',
        'target': '창업 5년 이내 딥테크',
        'budget': '12억원',
        'rounds': 3
    })
    assert b_res.status_code == 200

    # 2단계 서비스디자인 FGI 실행
    sd_res = c.post(f'/api/projects/{p}/planning/service-design', json={
        'topic': '글로벌 딥테크 스케일업 지원사업',
        'target': '창업 5년 이내 딥테크',
        'budget': '12억원',
        'custom_personas': [{
            'name': '딥테크 대표(박성민)',
            'quote': '시제품 테스팅 장비 임차료 3천만원이 즉시 지원되지 않으면 미국 진출이 무산됩니다.',
            'barrier_score': 4.5
        }]
    })
    assert sd_res.status_code == 200

    # 거시·미시 전략 수렴 실행 (1, 2단계 데이터 및 지정 문서, KPI 연계 발전 검증)
    conv_res = c.post(f'/api/projects/{p}/convergence')
    assert conv_res.status_code == 200
    conv_data = conv_res.json()

    # 1단계 기획 자료(12억원 등) 및 지정 폴더 문서가 거시 전략관 발언에 반영되었는지 검증
    macro_msgs = [d['message'] for d in conv_data['dialogue'] if d['role'] == '거시 전략관']
    assert any('12억원' in m or '2026공고지침서' in m or '딥테크' in m for m in macro_msgs)

    # 2단계 FGI 실증 발언(박성민 대표 VoC, 장벽 4.5점 등)이 미시 현장관 발언에 반영되었는지 검증
    micro_msgs = [d['message'] for d in conv_data['dialogue'] if d['role'] == '미시 현장관']
    assert any('박성민' in m or '4.5' in m or '시제품' in m for m in micro_msgs)

    # 수렴 의결서 및 KPI 대조표 검증
    assert 'kpis' in conv_data
    assert conv_data['kpis']['total_budget'] == '12억원'
    assert conv_data['kpis']['avg_barrier'] == 4.5


def test_chamber_extension_beyond_round7_and_interjection(client):
    c = client
    p = project(c, '7R초과및개입검증사업')

    # 1. 7라운드 심의 완료 상태 생성
    r7_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': 'AI 스타트업 발굴 육성',
        'target': '3년 이내 스타트업',
        'budget': '10억원',
        'rounds': 7
    })
    assert r7_res.status_code == 200
    r7_data = r7_res.json()
    assert r7_data['rounds_completed'] == 7
    r7_dialogue = r7_data['dialogue']
    r7_count = len(r7_dialogue)

    # 2. 7라운드 이후 2라운드 추가 연장 (+2R -> 8R, 9R)
    ext_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': 'AI 스타트업 발굴 육성',
        'target': '3년 이내 스타트업',
        'budget': '10억원',
        'existing_messages': r7_dialogue,
        'extension_rounds': 2
    })
    assert ext_res.status_code == 200
    ext_data = ext_res.json()
    assert ext_data['rounds_completed'] == 9
    new_rounds = [d.get('round') for d in ext_data['dialogue']]
    assert 8 in new_rounds
    assert 9 in new_rounds

    # 8R, 9R 메시지가 7R 마무리 멘트의 무한 반복이 아니라 고유의 심화 논의인지 검증
    r8_msgs = [d['message'] for d in ext_data['dialogue'] if d.get('round') == 8]
    r9_msgs = [d['message'] for d in ext_data['dialogue'] if d.get('round') == 9]
    assert len(r8_msgs) >= 3 and len(r9_msgs) >= 3
    # 7R 최종 서명 문구와 다른 심화 주제(협약/멘토, TIPS/후속투자 등) 포함 확인
    assert any('협약' in m or '멘토' in m or '가이드' in m for m in r8_msgs)
    assert any('TIPS' in m or 'VC' in m or '투자' in m or '스케일업' in m for m in r9_msgs)

    # 3. 사용자 개입 - 의견 수정 지시 (지원금 1억원 상향 및 인원 확대)
    amend_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': 'AI 스타트업 발굴 육성',
        'target': '3년 이내 스타트업',
        'budget': '10억원',
        'existing_messages': ext_data['dialogue'],
        'interjection': '지원금을 기업당 1억원으로 상향 조정하고 지원 대상을 50팀으로 확대하여 즉시 예산 재배분안을 마련하라.'
    })
    assert amend_res.status_code == 200
    amend_data = amend_res.json()
    user_inter_msgs = [d for d in amend_data['dialogue'] if '담당자' in d.get('role', '')]
    assert len(user_inter_msgs) >= 1
    assert '1억원' in user_inter_msgs[-1]['message']
    # 에이전트들의 응답에 사용자 지시 내용이 직접 반영되어 있는지 검증
    agent_responses_after = amend_data['dialogue'][len(ext_data['dialogue']):]
    agent_texts = ' '.join(d['message'] for d in agent_responses_after if '담당자' not in d.get('role', ''))
    assert '1억원' in agent_texts or '상향' in agent_texts or '50팀' in agent_texts
    # draft_plan 에도 반영 확인
    assert amend_data['draft_plan']['status'] == 'review'

    # 4. 사용자 개입 - 토론 종료 및 조기 합의 지시 ("여기서 토론 종료하고 최종 의결해줘")
    finish_res = c.post(f'/api/projects/{p}/planning/brainstorm', json={
        'topic': 'AI 스타트업 발굴 육성',
        'target': '3년 이내 스타트업',
        'budget': '10억원',
        'existing_messages': amend_data['dialogue'],
        'interjection': '충분히 검토되었으니 여기서 토론을 종료하고 최종 합의안으로 즉시 의결해주세요.'
    })
    assert finish_res.status_code == 200
    finish_data = finish_res.json()
    # 의결 완료 상태로 변경되었는지 확인
    assert finish_data['draft_plan']['status'] == 'approved'
    latest_dialogue = finish_data['dialogue']
    latest_agent_replies = [d for d in latest_dialogue[len(amend_data['dialogue']):] if '담당자' not in d.get('role', '')]
    assert any('동의' in d['message'] or '종료' in d['message'] or '의결' in d['message'] for d in latest_agent_replies)


def test_delete_applicant_and_documents(client):
    pid = project(client, '삭제테스트사업')
    # 홍길동 서류 2건 등록
    d1 = s.save('document', {'project_id': pid, 'name': '홍길동_신청서.pdf', 'category': '신청서', 'applicant': '홍길동', 'allowed': True})
    d2 = s.save('document', {'project_id': pid, 'name': '홍길동_사업계획서.pdf', 'category': '사업계획서', 'applicant': '홍길동', 'allowed': True})
    d3 = s.save('document', {'project_id': pid, 'name': '타인_신청서.pdf', 'category': '신청서', 'applicant': '타인', 'allowed': True})

    # 1) 개별 서류 삭제 테스트
    r1 = client.delete(f'/api/projects/{pid}/documents/{d1["id"]}', headers={'X-VentureOps': 'local'})
    assert r1.status_code == 200
    assert s.get('document', d1['id']) is None
    assert s.get('document', d2['id']) is not None

    # 2) 신청자 일괄 삭제 테스트
    r2 = client.delete(f'/api/projects/{pid}/applicants/홍길동', headers={'X-VentureOps': 'local'})
    assert r2.status_code == 200
    assert r2.json()['deleted_documents'] == 1
    assert s.get('document', d2['id']) is None
    assert s.get('document', d3['id']) is not None





