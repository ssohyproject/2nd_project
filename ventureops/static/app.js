const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let state = {
  projects: [],
  p: '',
  view: 'dashboard',
  data: null,
  health: { models: [] },
  selectedRun: null,
  activeEvidence: null,
  docTab: 'criteria' // 'criteria' or 'applicants'
};

const labels = {
  dashboard: '총괄 대시보드',
  planning: '01 사업 기획',
  criteria: '02 모집 공고 · 기준',
  applicants: '03 신청 서류 접수',
  runs: '04 AI 서류 검토',
  selection: '05 선정 · 평가 취합',
  settlement: '06 결과보고 · 정산',
  documents: '전체 문서 보관함',
  search: '근거 원문 검색',
  settings: '감사 로그 · 보안'
};

const statusMap = {
  queued: '대기 중',
  running: '처리 중',
  review: '검토 대기',
  approved: '승인 완료',
  rejected: '반려',
  failed: '실패'
};

const base = () => `/api/projects/${state.p}`;
const badge = (text, type = '') => `<span class="badge ${type}">${esc(text)}</span>`;
const date = s => s ? new Date(s).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  setTimeout(() => t.hidden = true, 4000);
}

async function api(path, options = {}) {
  const r = await fetch(path, {
    ...options,
    headers: {
      'X-VentureOps': 'local',
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers
    }
  });
  if (!r.ok) {
    let d = await r.json().catch(() => ({}));
    throw Error(typeof d.detail === 'string' ? d.detail : '요청 처리에 실패했습니다.');
  }
  return r.json();
}

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
const patch = async (path, body) => {
  try {
    return await api(path, { method: 'PATCH', body: JSON.stringify(body) });
  } catch (err) {
    return await api(path + '/update', { method: 'POST', body: JSON.stringify(body) });
  }
};
const del = async (path) => {
  try {
    return await api(path, { method: 'DELETE' });
  } catch (err) {
    return await api(path + '/delete', { method: 'POST' });
  }
};

function dialog(content) {
  const m = $('#modal');
  m.innerHTML = content;
  m.showModal();
}

function confirmDialog({ title = '확인', message = '계속 진행하시겠습니까?', okText = '확인', cancelText = '취소', danger = false, onConfirm }) {
  dialog(`
    <h2>${esc(title)}</h2>
    <div style="margin: 16px 0; font-size: 14px; line-height: 1.6;">
      ${message}
    </div>
    <div class="row" style="gap: 8px; justify-content: flex-end; margin-top: 18px;">
      <button type="button" data-action="close">${esc(cancelText)}</button>
      <button type="button" id="confirmDialogOkBtn" class="${danger ? 'primary danger' : 'primary'}">${esc(okText)}</button>
    </div>
  `);

  $('#confirmDialogOkBtn')?.addEventListener('click', async () => {
    const btn = $('#confirmDialogOkBtn');
    btn.disabled = true;
    btn.textContent = '처리 중...';
    try {
      await onConfirm();
      $('#modal').close();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = okText;
      alert(err.message || '요청 처리에 실패했습니다.');
    }
  });
}

function title(kicker, titleText, subText, action = '') {
  const isSub = !!state.data?.project?.parent_id;
  const parentName = state.data?.parent?.name || '';
  const typeBadge = state.data?.project ? (
    isSub 
      ? `<span class="badge teal" style="margin-left: 8px; vertical-align: middle; font-size: 11px;">↳ [서브 트랙] 상위: ${esc(parentName)}</span>`
      : `<span class="badge good" style="margin-left: 8px; vertical-align: middle; font-size: 11px;">🏛 [메인 총괄]</span>`
  ) : '';

  return `
    <div class="title-row">
      <div>
        <div class="eyebrow">${kicker} ${typeBadge}</div>
        <h1>${esc(titleText)}</h1>
        <p class="muted">${subText}</p>
      </div>
      <div>${action}</div>
    </div>
  `;
}

function empty(titleText, subText, action = '') {
  return `
    <div class="empty">
      <b>${titleText}</b>
      <p>${subText}</p>
      ${action ? `<div style="margin-top:14px;">${action}</div>` : ''}
    </div>
  `;
}

// 6단계 라이프사이클 상단 진행 바 컴포넌트
function renderWorkflowStepper(currentStep) {
  const d = state.data;
  if (!d) return '';
  const proj = d.project;
  const plan = proj.planning || {};
  const hasPlan = plan.status === 'approved';
  const hasCriteria = d.criteria && d.criteria.length > 0;
  const applicantDocs = d.documents.filter(x => x.allowed && x.applicant);
  const applicantCount = new Set(applicantDocs.map(x => x.applicant)).size;
  const reviewPending = d.runs.filter(r => r.status === 'review').length;
  const approvedCount = d.runs.filter(r => r.status === 'approved').length;

  const steps = [
    {
      id: 'planning',
      num: '01',
      name: '사업 기획',
      badge: hasPlan ? badge('기획 확정', 'good') : badge('작성 중', 'warn'),
      desc: plan.target_count ? `${esc(plan.target_count)} 선발 목표` : '목적 및 예산 정의'
    },
    {
      id: 'criteria',
      num: '02',
      name: '모집공고 · 기준',
      badge: hasCriteria ? badge('기준 v' + d.criteria[0].version, 'good') : badge('미확정', 'warn'),
      desc: hasCriteria ? `${d.criteria[0].required.length}개 필수서류 지정` : '공고 및 검토 기준 승인'
    },
    {
      id: 'applicants',
      num: '03',
      name: '서류 접수',
      badge: applicantCount > 0 ? badge(`${applicantCount}명 접수`, 'teal') : badge('접수 대기', ''),
      desc: applicantDocs.length > 0 ? `총 ${applicantDocs.length}건 서류 보관` : '지원자 서류 등록'
    },
    {
      id: 'runs',
      num: '04',
      name: 'AI 서류 검토',
      badge: reviewPending > 0 ? badge(`${reviewPending}건 검토대기`, 'warn') : approvedCount > 0 ? badge(`${approvedCount}건 승인완료`, 'good') : badge('대기', ''),
      desc: '원문 대조 및 담당자 승인'
    },
    {
      id: 'selection',
      num: '05',
      name: '선정 · 평가',
      badge: badge('심사 준비', ''),
      desc: '평가위원 점수 취합 및 선발'
    },
    {
      id: 'settlement',
      num: '06',
      name: '정산 · 보고',
      badge: badge('사후 관리', ''),
      desc: '집행 증빙 대조 및 결과보고'
    }
  ];

  return `
    <div class="workflow-stepper" style="grid-template-columns: repeat(6, 1fr);">
      ${steps.map(s => `
        <div class="stepper-card ${currentStep === s.id ? 'active' : ''}" data-nav="${s.id}">
          <div class="stepper-header">
            <span class="stepper-num">${s.num}</span>
            ${s.badge}
          </div>
          <div class="stepper-title">${s.name}</div>
          <div class="stepper-desc">${s.desc}</div>
        </div>
      `).join('')}
    </div>
  `;
}

// 프로젝트 목록 트리 및 새로고침
async function refresh() {
  state.projects = await api('/api/projects');
  
  if (!state.projects.some(p => p.id === state.p)) {
    state.p = state.projects[0]?.id || '';
  }

  // 계층형 셀렉트 박스 구성
  const mains = state.projects.filter(p => !p.parent_id);
  const subs = state.projects.filter(p => p.parent_id);
  
  let selectHtml = '';
  if (state.projects.length === 0) {
    selectHtml = '<option value="">등록된 사업 없음</option>';
  } else {
    mains.forEach(m => {
      const children = subs.filter(s => s.parent_id === m.id);
      if (children.length > 0) {
        selectHtml += `<optgroup label="🏛 [메인 총괄] ${esc(m.name)}">`;
        selectHtml += `<option value="${m.id}" ${m.id === state.p ? 'selected' : ''}>🏛 [메인 총괄] ${esc(m.name)}</option>`;
        children.forEach(c => {
          selectHtml += `<option value="${c.id}" ${c.id === state.p ? 'selected' : ''}>&nbsp;&nbsp;&nbsp;↳ [서브 트랙] ${esc(c.name)}</option>`;
        });
        selectHtml += `</optgroup>`;
      } else {
        selectHtml += `<option value="${m.id}" ${m.id === state.p ? 'selected' : ''}>🏛 [메인 총괄] ${esc(m.name)}</option>`;
      }
    });

    // 부모가 없는데 parent_id가 깨진 경우 대비
    const orphans = subs.filter(s => !mains.some(m => m.id === s.parent_id));
    if (orphans.length > 0) {
      selectHtml += `<optgroup label="기타 서브 트랙">`;
      orphans.forEach(o => {
        selectHtml += `<option value="${o.id}" ${o.id === state.p ? 'selected' : ''}>↳ [서브 트랙] ${esc(o.name)}</option>`;
      });
      selectHtml += `</optgroup>`;
    }
  }

  $('#project').innerHTML = selectHtml;
  $('#project').value = state.p;

  state.data = state.p ? await api(base() + '/overview') : null;

  // 헤더 배지 업데이트
  if (state.data) {
    const isSub = !!state.data.project.parent_id;
    const parentName = state.data.parent ? state.data.parent.name : '';
    const subCount = (state.data.subprojects || []).length;
    $('#currentProjectBadge').className = `badge ${isSub ? 'teal' : 'good'}`;
    $('#currentProjectBadge').innerHTML = isSub 
      ? `↳ [서브 트랙] · 상위 메인: <b>${esc(parentName)}</b>` 
      : `🏛 [메인 총괄] · 서브 트랙 ${subCount}개 연계`;
  } else {
    $('#currentProjectBadge').className = 'badge';
    $('#currentProjectBadge').textContent = '사업 선택 필요';
  }

  render();
}

function go(view) {
  state.view = view;
  state.selectedRun = null;
  state.activeEvidence = null;
  render();
}

// 메인 렌더 함수
function render() {
  $('#breadcrumb').textContent = labels[state.view] || state.view;
  document.querySelectorAll('[data-view]').forEach(b => {
    b.classList.toggle('active', b.dataset.view === state.view);
  });

  const d = state.data;
  if (!d && state.view !== 'settings') {
    $('#main').innerHTML = `
      ${title('ENTERPRISE LOCAL AI', '사내 창업지원사업 AI 운영체계', '첫 번째 메인 총괄 사업을 등록하고 프로세스를 시작하세요.')}
      <div class="hero">
        <div>
          <h2>메인 총괄 사업 등록하기</h2>
          <p class="muted">연간 사업계획과 공통 지침을 관리할 총괄 사업을 먼저 생성하세요.<br>이후 분과별 서브 트랙(1차, 2차, 딥테크 등)을 추가할 수 있습니다.</p>
          <button class="primary" data-action="new-project">＋ 새 메인 사업 만들기</button>
        </div>
        <div class="hero-icon">✧</div>
      </div>
    `;
    return;
  }

  const proj = d.project;
  const isMain = !proj.parent_id;
  const docs = d.documents.filter(x => x.allowed) || [];
  const runs = d.runs || [];
  const criteria = d.criteria[0];
  const plan = proj.planning || {};

  // ==========================================
  // 1. 대시보드 (총괄 뷰)
  // ==========================================
  if (state.view === 'dashboard') {
    const subprojects = d.subprojects || [];
    const applicantDocs = docs.filter(x => x.applicant);
    const applicantCount = new Set(applicantDocs.map(x => x.applicant)).size;

    let subprojectSection = '';
    if (isMain) {
      subprojectSection = `
        <div class="card">
          <div class="card-head">
            <div>
              <h2>산하 서브 트랙 사업 목록 <span class="badge teal">${subprojects.length}개 트랙</span></h2>
              <p class="muted" style="margin:0;">메인 총괄 사업 아래 등록된 세부 사업들입니다. 클릭하면 해당 트랙으로 이동합니다.</p>
            </div>
            <button class="primary" data-action="new-subproject">＋ 새 서브 트랙 추가</button>
          </div>
          ${subprojects.length ? `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>서브 트랙명</th>
                    <th>기획 상태</th>
                    <th>접수 현황</th>
                    <th>서류 검토 현황</th>
                    <th>작업</th>
                  </tr>
                </thead>
                <tbody>
                  ${subprojects.map(s => `
                    <tr>
                      <td>
                        <strong>${esc(s.name)}</strong>
                        <small>${esc(s.description || '설명 없음')}</small>
                      </td>
                      <td>${s.planning_status === 'approved' ? badge('기획 확정', 'good') : badge('기획 중', 'warn')}</td>
                      <td><b>${s.applicants_count}</b>명 접수 <small>${s.documents_count}개 파일</small></td>
                      <td>
                        ${s.runs_count > 0 ? `${badge(s.approved_runs + '/' + s.runs_count + '건 승인', s.approved_runs === s.runs_count ? 'good' : 'warn')}` : '<span class="muted">미실행</span>'}
                      </td>
                      <td>
                        <button class="ghost" data-switch-project="${s.id}">트랙 관리 바로가기 ↗</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : empty('아직 등록된 서브 트랙이 없습니다.', '이 총괄 사업 아래 세부 트랙(예: 1차 트랙, 2차 트랙)을 만들어 보세요.', '<button class="primary" data-action="new-subproject">＋ 첫 서브 트랙 만들기</button>')}
        </div>
      `;
    }

    $('#main').innerHTML = `
      ${title(
        isMain ? 'MAIN PROGRAM OVERVIEW' : 'SUB TRACK WORKSPACE',
        proj.name,
        isMain ? '총괄 사업 및 산하 서브 트랙의 진행 현황을 조망합니다.' : `상위 총괄: ${esc(d.parent?.name || '')} · 세부 사업 업무 공간`,
        `<div class="row">
          <button class="outline" data-action="edit-project">✎ 사업 정보 수정</button>
          <button class="primary" data-nav="planning">01 사업기획 바로가기 ↗</button>
        </div>`
      )}

      ${renderWorkflowStepper('dashboard')}

      ${proj.local_folder ? `
        <div class="note" style="margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center; background: #f0f7f5; border-color: var(--teal-light);">
          <div>
            <b style="color: var(--teal-dark);">📁 로컬 PC 보관 폴더:</b> <code style="background: rgba(0,0,0,0.06); padding: 2px 6px; border-radius: 4px;">${esc(proj.local_folder)}</code><br>
            <small class="muted">이 사업에 등록되는 모든 공고 및 신청 서류 원본이 해당 폴더에 실시간 자동 백업됩니다.</small>
          </div>
          <button type="button" class="ghost" data-copy-folder="${esc(proj.local_folder)}" style="white-space: nowrap;">📋 경로 복사</button>
        </div>
      ` : `
        <div class="note" style="margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <b>📁 로컬 보관 폴더:</b> <span class="muted">지정되지 않음 (기본 내부 데이터베이스에만 저장)</span><br>
            <small class="muted">내 PC의 특정 작업 폴더로 서류 원본을 자동 백업하려면 폴더를 지정해 보세요.</small>
          </div>
          <button type="button" class="outline" data-action="edit-project" style="white-space: nowrap;">📁 로컬 폴더 지정</button>
        </div>
      `}

      <div class="stats">
        <div class="stat">
          <label>01 사업기획</label>
          <strong>${plan.status === 'approved' ? '확정' : '작성중'}</strong>
          <small>${plan.target_count || '선발규모 미정'}</small>
        </div>
        <div class="stat">
          <label>02 검토 기준</label>
          <strong>${criteria ? 'v' + criteria.version : '미확정'}</strong>
          <small>${criteria ? criteria.required.length + '개 서류 대조' : '공고 기준 필요'}</small>
        </div>
        <div class="stat">
          <label>03 신청자 접수</label>
          <strong>${applicantCount}<small> 명</small></strong>
          <small>${applicantDocs.length}개 서류 보관</small>
        </div>
        <div class="stat">
          <label>04 서류 검토</label>
          <strong>${runs.filter(r => r.status === 'review').length}<small> 대기</small></strong>
          <small>${runs.filter(r => r.status === 'approved').length}건 승인 완료</small>
        </div>
      </div>

      ${subprojectSection}

      <div class="grid">
        <section class="card">
          <div class="card-head">
            <h2>신청자 접수 및 검토 현황</h2>
            <button data-nav="applicants">접수 관리 전체보기 ↗</button>
          </div>
          ${renderApplicantMatrixSummary(d, 5)}
        </section>

        <section class="card">
          <div class="card-head">
            <h2>최근 AI 검토 작업</h2>
            <button data-nav="runs">검토함 ↗</button>
          </div>
          ${runList(runs.slice(0, 4))}
          <div class="note" style="margin-top: 14px;">
            ${state.health.ollama ? '● Ollama 로컬 LLM 연결됨' : '○ Ollama 미연결 (B0 규칙 기반 검토 사용 가능)'}<br>
            <small class="muted">모든 검토는 로컬 PC에서만 실행되며 외부로 전송되지 않습니다.</small>
          </div>
        </section>
      </div>
    `;
  }

  // ==========================================
  // 2. [01 사업기획] 화면
  // ==========================================
  else if (state.view === 'planning') {
    $('#main').innerHTML = `
      ${title(
        'STEP 01 · PLANNING',
        '사업 기획 및 추진계획 수립',
        '사업 목적, 선발 규모, 예산, 일정을 정의하고 사업계획서 초안을 확정합니다.',
        `<div class="row">
          <button data-export-plan="${proj.id}">📄 사업계획서 DOCX 다운로드</button>
          <button class="primary" data-nav="criteria">다음 단계: 02 모집공고 및 기준으로 ↗</button>
        </div>`
      )}

      ${renderWorkflowStepper('planning')}

      <div class="grid">
        <form id="planningForm" class="card stack">
          <div class="card-head" style="margin-bottom: 8px;">
            <h2>사업 기본 계획서 작성</h2>
            ${plan.status === 'approved' ? badge('기획 승인 확정', 'good') : badge('기획 검토 중', 'warn')}
          </div>

          <label>
            사업 목적 및 배경
            <textarea name="goal" rows="4" placeholder="예: 미래 유망 기술 분야 청년 창업자의 사업화를 지원하여 생태계 활성화...">${esc(plan.goal || '')}</textarea>
          </label>

          <div class="fields">
            <label>
              지원 대상 요건
              <input name="target_audience" placeholder="예: 만 39세 이하 청년 예비 창업자" value="${esc(plan.target_audience || '')}">
            </label>
            <label>
              선발 목표 규모
              <input name="target_count" placeholder="예: 20팀 내외" value="${esc(plan.target_count || '')}">
            </label>
          </div>

          <div class="fields">
            <label>
              총 사업 예산
              <input name="total_budget" placeholder="예: 500,000,000원 (팀당 2,500만원 지원)" value="${esc(plan.total_budget || '')}">
            </label>
            <label>
              기획 담당자 / 승인자
              <input name="actor" placeholder="담당자 성명" required value="${esc(plan.actor || '사업관리자')}">
            </label>
          </div>

          <label>
            추진 일정 (마일스톤)
            <textarea name="schedule" rows="3" placeholder="모집공고: 2026.03 / 서류검토: 2026.04 / 선발심사: 2026.05 / 협약육성: 2026.06~11 / 정산: 2026.12">${esc(plan.schedule || '')}</textarea>
          </label>

          <div class="row" style="margin-top: 10px;">
            <button type="submit" class="primary" name="status" value="approved">기획 확정 및 승인 저장</button>
            <button type="submit" class="ghost" name="status" value="draft">임시 저장 (초안)</button>
          </div>
          <p class="muted">확정된 지원 대상과 일정은 다음 단계인 '02 모집공고' 및 '검토 기준'의 기초 데이터로 연계됩니다.</p>
        </form>

        <section class="card stack">
          <h2>상위 총괄 지침 및 참고 자료</h2>
          ${d.parent ? `
            <div class="note">
              <b>상위 총괄 사업:</b> ${esc(d.parent.name)}<br>
              <small>상위 사업의 공통 지침 문서는 하위 트랙에서도 참조할 수 있습니다.</small>
            </div>
            ${(d.parent_documents || []).length ? `
              <div class="table-wrap">
                <table>
                  <thead><tr><th>상위 공통 문서</th><th>다운로드</th></tr></thead>
                  <tbody>
                    ${d.parent_documents.map(x => `
                      <tr>
                        <td>${esc(x.name)} <small>${esc(x.category)}</small></td>
                        <td><button class="ghost" data-original="${x.id}">원본</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : '<p class="muted">상위 사업에 등록된 공통 지침 문서가 없습니다.</p>'}
          ` : `
            <p class="muted">현재 사업은 <b>메인 총괄 사업</b>입니다. 이 사업에 등록된 공통 지침 문서는 모든 산하 서브 트랙에 자동으로 공유됩니다.</p>
            <button class="outline" data-action="upload-criteria">＋ 총괄 공통 지침서 업로드</button>
          `}

          <h2 style="margin-top: 18px;">기획안 이력</h2>
          <div class="run">
            <div class="row" style="justify-content: space-between;">
              <strong>${plan.status === 'approved' ? '기획 승인본' : '초안'}</strong>
              <small>${date(plan.updated_at || proj.created_at)}</small>
            </div>
            <p style="margin: 6px 0; font-size: 13px;">${esc(plan.goal ? plan.goal.slice(0, 100) + '...' : '작성된 목적 없음')}</p>
            <small class="muted">작성자: ${esc(plan.actor || '미지정')}</small>
          </div>
        </section>
      </div>
    `;
  }

  // ==========================================
  // 3. [02 모집공고 및 기준] 화면
  // ==========================================
  else if (state.view === 'criteria') {
    const commonDocs = docs.filter(x => !x.applicant);
    $('#main').innerHTML = `
      ${title(
        'STEP 02 · NOTICE & CRITERIA',
        '모집 공고문 및 검토 기준 승인',
        '모집 공고 문서를 등록하고, 서류 검토에 적용할 필수 서류와 추출 항목을 확정합니다.',
        `<div class="row">
          <button class="primary" data-action="upload-criteria">＋ 공고문 / 지침서 등록</button>
          <button data-nav="applicants">다음 단계: 03 신청 서류 접수로 ↗</button>
        </div>`
      )}

      ${renderWorkflowStepper('criteria')}

      <div class="grid">
        <form id="criteriaForm" class="card stack">
          <div class="card-head">
            <h2>${criteria ? '검토 기준 개정하기' : '검토 기준 신규 설정'}</h2>
            ${criteria ? badge('v' + criteria.version + ' 적용 중', 'good') : badge('기준 미확정', 'warn')}
          </div>

          <label>
            대조할 기준 공고 문서 선택 <small class="muted">(사업 공통 문서)</small>
          </label>
          <div class="stack" style="background:#f8fbf9; padding: 12px; border-radius: 8px; max-height: 160px; overflow-y: auto;">
            ${commonDocs.map(x => `
              <label style="font-weight: normal; margin: 0;">
                <input type="checkbox" name="documents" value="${x.id}" ${criteria?.documents?.includes(x.id) ? 'checked' : ''}>
                <b>${esc(x.name)}</b> <span class="badge">v${x.version}</span>
              </label>
            `).join('') || '<p class="muted" style="margin:0;">등록된 공고/지침 문서가 없습니다. 먼저 상단에서 문서를 등록하세요.</p>'}
          </div>

          <label>
            필수 제출 서류 목록 <small class="muted">쉼표(,)로 구분 · 지원자가 반드시 제출해야 할 서류명</small>
            <input name="required" required placeholder="예: 신청서, 사업계획서, 개인정보수집동의서" value="${esc(criteria?.required.join(', ') || '신청서, 사업계획서, 개인정보수집동의서')}">
          </label>

          <label>
            추출할 핵심 정보 필드 <small class="muted">쉼표(,)로 구분 · 신청서에서 원문과 대조하여 추출할 항목</small>
            <input name="fields" required placeholder="예: 사업 아이템, 신청자 식별자, 대표자명, 희망 지원금액" value="${esc(criteria?.fields.join(', ') || '사업 아이템, 신청자 식별자, 대표자명, 희망 지원금액')}">
          </label>

          <label>
            검토 기준 승인 담당자
            <input name="actor" required maxlength="60" placeholder="승인자 성명" value="${esc(criteria?.actor || plan.actor || '사업관리자')}">
          </label>

          <div class="row" style="margin-top: 10px;">
            <button type="submit" class="primary">검토 기준 승인 및 확정</button>
          </div>
          <p class="muted">기준이 확정되어야 AI 서류 검토를 실행할 수 있습니다. 기준 개정 시 기존 검토표에는 구버전 경고가 표시됩니다.</p>
        </form>

        <section class="card stack">
          <h2>기준 문서 및 승인 이력</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>문서명</th><th>버전</th><th>등록일</th><th>관리</th></tr></thead>
              <tbody>
                ${commonDocs.map(x => `
                  <tr>
                    <td><b>${esc(x.name)}</b><small>${esc(x.category)}</small></td>
                    <td>${badge('v' + x.version)}</td>
                    <td>${date(x.created_at)}</td>
                    <td>
                      <div class="row">
                        <button class="ghost" data-original="${x.id}">원본</button>
                        <button class="ghost danger" data-delete-doc="${x.id}" data-doc-name="${esc(x.name)}">삭제</button>
                      </div>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="4" class="muted">공고문이 없습니다.</td></tr>'}
              </tbody>
            </table>
          </div>

          <h2 style="margin-top: 18px;">버전 이력</h2>
          ${d.criteria.map(c => `
            <div class="run" style="position: relative;">
              <div class="row" style="justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
                <div>
                  <strong>v${c.version} ${badge('담당자 확정', 'good')}</strong>
                  ${c.updated_at ? `<span class="badge" style="background:#eaf4f3; color:#184e49;">수정됨</span>` : ''}
                </div>
                <div class="row" style="gap: 4px;">
                  <button class="ghost" style="padding: 2px 7px; font-size: 11px; height: 24px;" data-load-criteria="${c.id}" title="이 버전의 설정값을 좌측 편집 폼에 채웁니다">⤺ 불러오기</button>
                  <button class="ghost" style="padding: 2px 7px; font-size: 11px; height: 24px;" data-edit-criteria="${c.id}" title="이 버전의 내용을 직접 수정합니다">✎ 수정</button>
                  <button class="ghost danger" style="padding: 2px 7px; font-size: 11px; height: 24px;" data-delete-criteria="${c.id}" title="이 기준 버전을 삭제합니다">✕ 삭제</button>
                </div>
              </div>
              <p style="margin: 6px 0; font-size: 12px;"><b>필수 서류:</b> ${esc(c.required.join(' · '))}</p>
              <p style="margin: 4px 0; font-size: 12px;"><b>추출 필드:</b> ${esc(c.fields.join(' · '))}</p>
              <div class="row" style="justify-content: space-between; margin-top: 6px;">
                <small class="muted">승인자: ${esc(c.actor)}</small>
                <small class="muted">${date(c.updated_at || c.created_at)}</small>
              </div>
            </div>
          `).join('') || empty('확정된 기준이 없습니다.', '사업별 필수서류와 추출항목을 승인해 주세요.')}
        </section>
      </div>
    `;
  }

  // ==========================================
  // 4. [03 신청 서류 접수] 화면
  // ==========================================
  else if (state.view === 'applicants') {
    $('#main').innerHTML = `
      ${title(
        'STEP 03 · APPLICANT INTAKE',
        '신청자 서류 접수 관리',
        '지원자별 제출 서류 완비 여부(필수 서류 충족 여부)를 점검하고 AI 검토를 시작합니다.',
        `<div class="row">
          <button class="primary" data-action="upload-applicant">＋ 신청 서류 등록</button>
          <button data-nav="runs">다음 단계: 04 AI 서류 검토로 ↗</button>
        </div>`
      )}

      ${renderWorkflowStepper('applicants')}

      <div class="card">
        <div class="card-head">
          <div>
            <h2>신청자별 접수 현황 매트릭스</h2>
            <p class="muted" style="margin:0;">신청자별로 제출된 서류를 묶어서 완비 상태와 검토 상태를 한눈에 확인합니다.</p>
          </div>
          <button class="primary" data-action="upload-applicant">＋ 새 신청자 서류 접수</button>
        </div>

        ${renderApplicantMatrix(d)}
      </div>
    `;
  }

  // ==========================================
  // 5. [04 AI 서류 검토 및 원문 대조] 화면
  // ==========================================
  else if (state.view === 'runs') {
    const selectedRun = runs.find(x => x.id === state.selectedRun) || runs[0];
    
    $('#main').innerHTML = `
      ${title(
        'STEP 04 · AI REVIEW & GROUNDING',
        'AI 서류 검토 및 원문 대조',
        'AI가 추출한 정보와 필수 서류를 원문과 1:1 대조하고, 담당자가 확인값을 입력하여 최종 승인합니다.',
        `<button class="primary" data-action="new-run">＋ 새 서류 검토 실행</button>`
      )}

      ${renderWorkflowStepper('runs')}

      <div class="split-view">
        <div class="split-left">
          <div class="card-head">
            <h2>검토 작업 목록</h2>
            <button class="ghost" data-action="new-run">＋ 새 검토</button>
          </div>
          <div class="stack" style="max-height: 220px; overflow-y: auto; margin-bottom: 20px;">
            ${runs.map(r => `
              <div class="run ${r.id === selectedRun?.id ? 'active' : ''}" style="cursor:pointer; ${r.id === selectedRun?.id ? 'border-color:var(--teal); background:#f4faf7;' : ''}" data-select-run="${r.id}">
                <div class="row" style="justify-content: space-between;">
                  <strong>신청자: ${esc(r.applicant)}</strong>
                  ${badge(statusMap[r.status] || r.status, r.status === 'approved' ? 'good' : r.status === 'review' ? 'warn' : '')}
                </div>
                <div class="row" style="justify-content: space-between; margin-top: 6px;">
                  <small class="muted">모드: ${esc(r.mode)} · 기준 v${r.criteria?.version || '-'}</small>
                  <small class="muted">${date(r.created_at)}</small>
                </div>
              </div>
            `).join('') || empty('검토 이력이 없습니다.', '상단에서 새 서류 검토를 실행해 보세요.')}
          </div>

          ${selectedRun ? renderRunDetail(selectedRun) : ''}
        </div>

        <div class="split-right" id="groundingViewer">
          ${renderGroundingViewer(selectedRun)}
        </div>
      </div>
    `;
  }

  // ==========================================
  // 6. [05 선정 및 평가 취합] 화면
  // ==========================================
  else if (state.view === 'selection') {
    const approvedRuns = runs.filter(r => r.status === 'approved');
    $('#main').innerHTML = `
      ${title(
        'STEP 05 · SELECTION',
        '선정 · 선발 및 평가 집계',
        '서류 검토가 승인된 후보자를 대상으로 평가위원 점수를 취합하고 최종 선발을 확정합니다.',
        `<button class="primary" data-nav="settlement">다음 단계: 06 정산 및 결과보고로 ↗</button>`
      )}

      ${renderWorkflowStepper('selection')}

      <div class="card">
        <div class="card-head">
          <h2>서류 검토 완료 대상자 <span class="badge good">${approvedRuns.length}명 승인</span></h2>
        </div>
        <div class="note" style="margin-bottom: 16px;">
          <b>원칙 준수:</b> 청년 예비 창업자의 최종 합격·탈락은 AI가 단독 결정하지 않습니다. AI는 서류 검토표와 원문 근거만을 제공하며, 선발은 공고된 심사 기준에 따라 사람이 최종 판단합니다.
        </div>

        ${approvedRuns.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>신청자 식별자</th>
                  <th>검토 승인 일시</th>
                  <th>승인 담당자</th>
                  <th>확인된 사업 아이템</th>
                  <th>평가 집계 상태</th>
                </tr>
              </thead>
              <tbody>
                ${approvedRuns.map(r => `
                  <tr>
                    <td><b>${esc(r.applicant)}</b></td>
                    <td>${date(r.decision?.at)}</td>
                    <td>${esc(r.decision?.actor)}</td>
                    <td>${esc(r.decision?.values?.['사업 아이템'] || r.result?.fields?.find(f => f.name.includes('아이템'))?.value || '확인됨')}</td>
                    <td>${badge('심사 대상 확정', 'good')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : empty('아직 서류 검토 승인이 완료된 신청자가 없습니다.', '04 단계에서 서류 검토를 진행하고 승인해 주세요.')}
      </div>
    `;
  }

  // ==========================================
  // 7. [06 결과보고 및 정산] 화면
  // ==========================================
  else if (state.view === 'settlement') {
    $('#main').innerHTML = `
      ${title(
        'STEP 06 · SETTLEMENT & REPORT',
        '사업 결과보고 및 정산 보조',
        '사업 수행 결과와 예산 집행 내역을 점검하고 최종 보고서를 마감합니다.'
      )}

      ${renderWorkflowStepper('settlement')}

      <div class="grid">
        <div class="card stack">
          <h2>사업 결과보고서 초안 지원</h2>
          <p class="muted">기획 단계의 목표(목적, 예산, 목표 팀 수)와 실제 선발·수행 실적을 종합한 DOCX 결과보고서 초안을 준비합니다.</p>
          <div class="checklist">
            <div><b>1</b><span>기획 대 실적 비교표 자동 구성</span></div>
            <div><b>2</b><span>선발팀 사업화 성과 요약</span></div>
            <div><b>3</b><span>최종 결과보고서 DOCX 출력</span></div>
          </div>
          <button class="outline" disabled>결과보고서 생성 (수행 마감 후 활성화)</button>
        </div>

        <div class="card stack">
          <h2>예산 정산 및 증빙 검증 (후속 PoC)</h2>
          <p class="muted">예산 비목별 집행 내역(XLSX)을 대조하고 산술 계산을 파이썬 코드로 검증합니다.</p>
          <div class="note">
            <b>결정론적 계산 원칙:</b> 예산 합계와 증빙 잔액 계산은 LLM에 맡기지 않고 순수 파이썬 코드로 0원 단위 오차 없이 검증합니다.
          </div>
        </div>
      </div>
    `;
  }

  // ==========================================
  // 8. 문서 보관함
  // ==========================================
  else if (state.view === 'documents') {
    const commonDocs = docs.filter(x => !x.applicant);
    const appDocs = docs.filter(x => x.applicant);

    $('#main').innerHTML = `
      ${title(
        'DOCUMENT REPOSITORY',
        '사업 전체 문서 보관함',
        '원본 문서는 덮어쓰지 않고 SHA-256 해시와 버전별로 영구 보관합니다.',
        `<div class="row">
          <button class="primary" data-action="upload-criteria">＋ 공고/지침 등록</button>
          <button data-action="upload-applicant">＋ 신청 서류 등록</button>
        </div>`
      )}

      <div class="tab-nav">
        <button class="tab-btn ${state.docTab === 'criteria' ? 'active' : ''}" data-doctab="criteria">사업 공통 기준 문서 (${commonDocs.length})</button>
        <button class="tab-btn ${state.docTab === 'applicants' ? 'active' : ''}" data-doctab="applicants">신청자 제출 서류 (${appDocs.length})</button>
      </div>

      <div class="card">
        ${renderDocumentTable(state.docTab === 'criteria' ? commonDocs : appDocs)}
      </div>
    `;
  }

  // ==========================================
  // 9. 근거 검색
  // ==========================================
  else if (state.view === 'search') {
    $('#main').innerHTML = `
      ${title('EVIDENCE SEARCH', '근거 원문 검색', '승인된 기준 문서 범위 내에서 키워드로 원문 구간을 즉시 검색합니다.')}
      <div class="card">
        <form id="searchForm" class="row" style="margin-bottom: 20px;">
          <input name="q" placeholder="검색할 키워드 (예: 신청자격, 의무사항, 지원규모)" style="flex:1;">
          <button class="primary">검색</button>
        </form>
        <div id="searchResults">${empty('검색어를 입력하세요.', '사업 기준 문서 내 정확한 출처 구간을 찾아냅니다.')}</div>
      </div>
    `;
  }

  // ==========================================
  // 10. 감사 로그 및 보안
  // ==========================================
  else if (state.view === 'settings') {
    const audits = d?.audit || [];
    $('#main').innerHTML = `
      ${title('AUDIT LOG & SECURITY', '감사 로그 및 로컬 보안', '작업 이력과 오프라인 보안 통제 상태를 확인합니다.')}
      <div class="grid">
        <div class="card">
          <h2>보안 통제 현황</h2>
          <div class="checklist">
            <div><b>✓</b><span><b>단일 PC 로컬 운영:</b> 127.0.0.1 루프백 바인딩, 외부 CDN 및 외부 API 전송 완전 차단</span></div>
            <div><b>✓</b><span><b>원본 불변성:</b> SHA-256 해시 검증 및 버전 관리, 원본 파일 권한 0600 통제</span></div>
            <div><b>✓</b><span><b>사업 간 격리:</b> 사업 ID 기반 접근 권한 검사 및 비인가 조회 원천 차단</span></div>
            <div><b>✓</b><span><b>동일 출처 보안:</b> 브라우저 Origin 및 세션 토큰 강제 검증</span></div>
          </div>
        </div>
        <div class="card">
          <h2>작업 감사 이력 (최근 100건)</h2>
          <div class="stack" style="max-height: 400px; overflow-y: auto;">
            ${audits.map(a => `
              <div class="run">
                <div class="row" style="justify-content: space-between;">
                  <strong>${esc(a.action)}</strong>
                  <small>${date(a.created_at)}</small>
                </div>
                <small class="muted">대상: ${esc(a.target)} · 담당자: ${esc(a.actor || '로컬 담당자')}</small>
              </div>
            `).join('') || '<p class="muted">기록된 이력이 없습니다.</p>'}
          </div>
        </div>
      </div>
    `;
  }
}

// ==========================================
// 도우미 렌더러 함수들
// ==========================================

function renderApplicantMatrixSummary(d, limit = 5) {
  const docs = d.documents.filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const required = d.criteria[0]?.required || [];

  if (!applicants.length) {
    return empty('접수된 신청자가 없습니다.', '03 신청 서류 접수 메뉴에서 지원자 서류를 등록하세요.', '<button class="primary" data-action="upload-applicant">＋ 첫 서류 등록</button>');
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>신청자 식별자</th>
            <th>필수 서류 완비</th>
            <th>검토 상태</th>
            <th>관리</th>
          </tr>
        </thead>
        <tbody>
          ${applicants.slice(0, limit).map(app => {
            const appDocs = docs.filter(x => x.applicant === app);
            const categories = appDocs.map(x => x.category);
            const missing = required.filter(r => !categories.includes(r));
            const run = d.runs.find(r => r.applicant === app);
            const isComplete = required.length > 0 && missing.length === 0;

            return `
              <tr>
                <td><b>${esc(app)}</b><small>${appDocs.length}개 서류 제출</small></td>
                <td>
                  ${required.length === 0 ? '<span class="muted">기준 미설정</span>' : isComplete ? badge('완비 (충족)', 'good') : badge(missing.length + '건 누락', 'warn')}
                </td>
                <td>
                  ${run ? badge(statusMap[run.status] || run.status, run.status === 'approved' ? 'good' : 'warn') : badge('미검토', '')}
                </td>
                <td>
                  <button class="primary" data-action="start-review-for" data-applicant="${esc(app)}">AI 검토 ↗</button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderApplicantMatrix(d) {
  const docs = d.documents.filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const required = d.criteria[0]?.required || [];

  if (!applicants.length) {
    return empty('아직 접수된 신청자가 없습니다.', '신청 서류를 등록하면 지원자별 서류 완비 여부와 검토 상태가 자동으로 집계됩니다.', '<button class="primary" data-action="upload-applicant">＋ 신청 서류 등록</button>');
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>신청자 식별자</th>
            <th>제출 서류 목록</th>
            <th>필수서류 충족 여부</th>
            <th>최신 AI 검토</th>
            <th>작업</th>
          </tr>
        </thead>
        <tbody>
          ${applicants.map(app => {
            const appDocs = docs.filter(x => x.applicant === app);
            const categories = appDocs.map(x => x.category);
            const missing = required.filter(r => !categories.includes(r));
            const run = d.runs.find(r => r.applicant === app);
            const isComplete = required.length > 0 && missing.length === 0;

            return `
              <tr>
                <td>
                  <strong style="font-size:14px;">${esc(app)}</strong>
                  <small>${appDocs.length}개 제출 파일</small>
                </td>
                <td>
                  <div class="row" style="gap:4px;">
                    ${appDocs.map(doc => `
                      <span class="badge" title="${esc(doc.name)}">${esc(doc.category)} v${doc.version}</span>
                    `).join('')}
                  </div>
                </td>
                <td>
                  ${required.length === 0 
                    ? '<span class="muted">검토 기준 미설정</span>' 
                    : isComplete 
                      ? badge('모든 필수 서류 제출완료', 'good') 
                      : `<span class="badge warn">누락: ${esc(missing.join(', '))}</span>`}
                </td>
                <td>
                  ${run 
                    ? `<div class="row">${badge(statusMap[run.status] || run.status, run.status === 'approved' ? 'good' : 'warn')}<small>${run.mode}</small></div>` 
                    : badge('미검토', '')}
                </td>
                <td>
                  <div class="row">
                    <button class="primary" data-action="start-review-for" data-applicant="${esc(app)}">
                      ${run ? '재검토 실행' : 'AI 검토 실행'}
                    </button>
                    <button class="ghost" data-action="add-doc-for" data-applicant="${esc(app)}">서류 추가</button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function runList(runs) {
  if (!runs.length) return '<p class="muted">작업 내역이 없습니다.</p>';
  return runs.map(r => `
    <div class="run" data-select-run="${r.id}" style="cursor:pointer;">
      <div class="row" style="justify-content: space-between;">
        <strong>${esc(r.applicant)}</strong>
        ${badge(statusMap[r.status] || r.status, r.status === 'approved' ? 'good' : r.status === 'review' ? 'warn' : '')}
      </div>
      <div class="row" style="justify-content: space-between; margin-top:4px;">
        <small class="muted">${r.mode} · 기준 v${r.criteria?.version || '-'}</small>
        <small class="muted">${date(r.created_at)}</small>
      </div>
    </div>
  `).join('');
}

function renderRunDetail(r) {
  const isStale = state.data.criteria[0]?.id !== r.criteria?.id;
  return `
    <div class="card stack" style="border:0; padding:0;">
      <div class="row" style="justify-content: space-between;">
        <div>
          <h2>신청자: ${esc(r.applicant)} 검토 결과</h2>
          <small class="muted">작업 ID: ${r.id.slice(0, 10)} · 기준 v${r.criteria?.version} · ${r.mode}</small>
        </div>
        ${badge(statusMap[r.status] || r.status, r.status === 'approved' ? 'good' : 'warn')}
      </div>

      ${isStale ? '<div class="note" style="border-color:var(--warn); background:var(--warn-bg);"><b>주의:</b> 기준이 개정된 구버전 검토표입니다. 새 기준으로 재검토가 필요합니다.</div>' : ''}
      ${r.error ? `<p class="error">${esc(r.error)}</p>` : ''}

      ${r.result ? `
        <form id="decisionForm" data-id="${r.id}">
          <h3 style="margin-top: 14px;">1. 추출 결과 및 원문 대조</h3>
          <p class="muted" style="margin-bottom: 10px;">[원문 근거] 버튼을 누르면 우측 화면에 정확한 출처와 문맥이 하이라이트됩니다.</p>
          
          ${r.result.fields.map((f, i) => `
            <div class="result-field">
              <div class="fields">
                <div>
                  <label>${esc(f.name)} ${badge(f.source, 'teal')}</label>
                  <p style="font-size: 14px; font-weight: 600; margin: 4px 0;">
                    ${esc(f.value || '미확인')} ${badge(f.status, f.value ? 'good' : 'warn')}
                  </p>
                  <div class="row" style="gap: 4px; margin-top: 4px;">
                    ${f.evidence_ids.map((e, j) => `
                      <button type="button" class="source-btn" data-evidence="${e}">
                        🔍 [${j + 1}] 원문 근거 대조
                      </button>
                    `).join('') || '<span class="muted" style="font-size:11px;">연결된 원문 근거 없음</span>'}
                  </div>
                </div>
                <div>
                  <label>담당자 최종 확인값</label>
                  <input name="field_${i}" value="${esc(r.decision?.values?.[f.name] ?? f.value)}" ${r.status === 'approved' ? 'readonly' : ''} placeholder="원문 대조 후 확인값 입력">
                </div>
              </div>
            </div>
          `).join('')}

          <h3 style="margin-top: 18px;">2. 필수 제출 서류 충족 여부</h3>
          <div class="checklist" style="margin: 8px 0 16px;">
            ${r.result.checks.map(c => `
              <div>
                <span><b>${esc(c.name)}</b>: ${c.status}</span>
                ${badge(c.status, c.status === '제출 확인' ? 'good' : 'warn')}
              </div>
            `).join('')}
          </div>

          ${r.status !== 'approved' ? `
            <div class="fields" style="margin-top: 18px;">
              <label>검토 승인자 성명<input name="actor" required maxlength="60" value="${esc(r.decision?.actor || '사업관리자')}"></label>
              <label>검토 의견 및 반려 사유<input name="reason" maxlength="2000" placeholder="특이사항 또는 반려 사유 입력" value="${esc(r.decision?.reason || '')}"></label>
            </div>
            <div class="row" style="margin-top: 14px;">
              <button type="submit" class="primary" name="action" value="approve" ${isStale ? 'disabled' : ''}>대조 완료 · 검토표 승인</button>
              <button type="submit" class="ghost" name="action" value="reject" ${isStale ? 'disabled' : ''}>반려 처리</button>
            </div>
          ` : `
            <div class="note">
              <b>승인 완료:</b> ${esc(r.decision?.actor)} (${date(r.decision?.at)})<br>
              <small>${esc(r.decision?.reason || '특이사항 없음')}</small>
            </div>
          `}
        </form>

        <div class="row" style="margin-top: 16px;">
          <button data-export="${r.id}" class="accent">📥 ${r.status === 'approved' ? '승인된 서류 검토표' : '초안'} DOCX 내보내기</button>
        </div>
      ` : '<p class="muted">작업 처리 중이거나 결과가 없습니다.</p>'}
    </div>
  `;
}

// 우측 고정형 원문 대조 뷰어 (NotebookLM 스타일)
function renderGroundingViewer(r) {
  if (!state.activeEvidence) {
    return `
      <div class="viewer-header">
        <h3>원문 출처 대조 뷰어</h3>
        <span class="badge">대기 중</span>
      </div>
      <div class="empty" style="padding: 60px 20px;">
        <span style="font-size: 40px; color: var(--teal);">📄</span>
        <b style="margin-top: 10px;">근거 버튼을 클릭하세요</b>
        <p>좌측 추출값 아래의 [🔍 원문 근거 대조] 버튼을 누르면 이 화면에 원문 페이지와 앞뒤 문맥이 강조 표시됩니다.</p>
      </div>
    `;
  }

  const ev = state.activeEvidence;
  const doc = ev.document;
  const isPdf = doc?.name?.toLowerCase().endsWith('.pdf');

  return `
    <div class="viewer-header">
      <div>
        <h3>${esc(doc?.name || '문서')}</h3>
        <small class="muted">${esc(doc?.category || '')} · v${doc?.version} · ${esc(ev.location || '')}</small>
      </div>
      <button class="ghost" data-original="${doc?.id}">원본 다운로드</button>
    </div>

    ${ev.stale ? '<div class="note" style="border-color:var(--warn); background:var(--warn-bg);">이 근거는 구버전 문서의 인용입니다.</div>' : ''}

    ${isPdf ? `
      <div>
        <label>PDF 페이지 하이라이트</label>
        <div style="border:1px solid var(--border); border-radius:8px; overflow:hidden; background:#eee; text-align:center;">
          <img src="/api/projects/${state.p}/evidence/${ev.id}/image" style="width:100%; display:block;" alt="원문 하이라이트">
        </div>
      </div>
    ` : ''}

    <div style="margin-top: 14px;">
      <label>원문 인용구 및 전후 문맥</label>
      <div class="context-box">
        ${ev.before ? ev.before.map(b => `<div class="context-before">${esc(b.quote)}</div>`).join('') : ''}
        <div class="context-highlight">
          <span style="font-size:10px; background:#e0b024; color:white; padding:1px 4px; border-radius:3px; margin-right:4px;">인용</span>
          ${esc(ev.quote)}
        </div>
        ${ev.after ? ev.after.map(a => `<div class="context-after">${esc(a.quote)}</div>`).join('') : ''}
      </div>
    </div>
  `;
}

function renderDocumentTable(docs) {
  if (!docs.length) return empty('등록된 문서가 없습니다.', '상단 버튼을 눌러 문서를 등록하세요.');
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>문서명 / 버전</th>
            <th>종류 / 소속</th>
            <th>파싱 상태</th>
            <th>등록일</th>
            <th>관리</th>
          </tr>
        </thead>
        <tbody>
          ${docs.map(x => `
            <tr>
              <td>
                <b>${esc(x.name)}</b> ${badge('v' + x.version)}
                ${x.duplicate ? badge('중복후보', 'warn') : ''}
              </td>
              <td>${esc(x.category)} <small>${esc(x.applicant || '사업 공통')}</small></td>
              <td>
                ${badge(x.parse_status === 'ready' ? '읽기 완료' : (x.parse_status === 'failed' ? '추출 실패' : '처리 중'), x.parse_status === 'ready' ? 'good' : 'warn')}
                <small>${esc(x.error || '')}</small>
              </td>
              <td>${date(x.created_at)}</td>
              <td>
                <div class="row">
                  <button class="ghost" data-original="${x.id}">원본</button>
                  <button class="ghost danger" data-delete-doc="${x.id}" data-doc-name="${esc(x.name)}" title="보관함에서 이 문서 삭제">삭제</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ==========================================
// 다이얼로그 모달들
// ==========================================

function newProjectModal() {
  dialog(`
    <h2>🏛 새 메인 총괄 사업 만들기</h2>
    <p class="muted">연간 사업 계획 및 공통 기준을 관리할 메인 사업을 생성합니다.</p>
    <form id="projectForm" class="stack">
      <input type="hidden" name="parent_id" value="">
      
      <label>메인 총괄 사업명
        <input name="name" required maxlength="100" placeholder="예: 2026 청년 창업육성 통합 프로그램">
      </label>
      
      <label>총괄 사업 개요 및 설명
        <textarea name="description" maxlength="1000" placeholder="사업의 전체 취지와 총괄 목표를 입력하세요."></textarea>
      </label>

      <label>로컬 PC 보관 폴더 경로 (선택)
        <input name="local_folder" placeholder="예: /Users/ssohy/Documents/창업사업/2026_통합육성">
        <small class="muted">지정 시 이 사업에 등록되는 모든 공고 및 신청 서류 원본이 해당 로컬 폴더에 실시간 자동 백업됩니다. (폴더 자동 생성)</small>
      </label>

      <div class="row" style="margin-top: 10px;">
        <button class="primary">메인 사업 만들기</button>
        <button type="button" data-action="close">취소</button>
      </div>
    </form>
  `);
}

function newSubProjectModal() {
  const currentProject = state.data?.project;
  const currentParentId = currentProject?.parent_id ? currentProject.parent_id : currentProject?.id;
  const mains = state.projects.filter(x => !x.parent_id);

  dialog(`
    <h2>↳ 새 서브 트랙 사업 추가</h2>
    <p class="muted">특정 분야나 차수별 세부 트랙을 추가하여 별도 신청 접수 및 맞춤 심사를 진행합니다.</p>
    <form id="projectForm" class="stack">
      <label>상위 메인 총괄 사업 선택
        <select name="parent_id" required>
          ${mains.map(m => `<option value="${m.id}" ${m.id === currentParentId ? 'selected' : ''}>🏛 [메인 총괄] ${esc(m.name)}</option>`).join('')}
        </select>
        <small class="muted">이 서브 트랙이 소속될 상위 메인 총괄 사업을 지정합니다.</small>
      </label>

      <label>서브 트랙명
        <input name="name" required maxlength="100" placeholder="예: 1차 딥테크 혁신 트랙 / 2차 집중육성 트랙">
      </label>

      <label>트랙 세부 설명
        <textarea name="description" maxlength="1000" placeholder="해당 트랙의 특화 목표 및 지원 분야를 입력하세요."></textarea>
      </label>

      <label>로컬 PC 보관 폴더 경로 (선택)
        <input name="local_folder" placeholder="예: /Users/ssohy/Documents/창업사업/2026_서브트랙01">
        <small class="muted">지정 시 이 서브 트랙의 서류 원본이 해당 로컬 폴더에 실시간 자동 백업됩니다. (폴더 자동 생성)</small>
      </label>

      <div class="row" style="margin-top: 10px;">
        <button class="primary">서브 트랙 추가</button>
        <button type="button" data-action="close">취소</button>
      </div>
    </form>
  `);
}

function editProjectModal() {
  const current = state.projects.find(x => x.id === state.p);
  if (!current) return;
  const isSub = !!current.parent_id;
  const parentProject = isSub ? state.projects.find(x => x.id === current.parent_id) : null;
  const mainProjects = state.projects.filter(x => !x.parent_id && x.id !== current.id);
  const subProjects = state.projects.filter(x => x.parent_id === current.id);

  dialog(`
    <h2>사업 정보 수정</h2>
    <div style="margin-bottom: 12px;">
      <span class="badge ${isSub ? 'teal' : 'good'}" style="font-size: 13px;">
        ${isSub ? `↳ [서브 트랙] 상위: ${esc(parentProject?.name || '미지정')}` : `🏛 [메인 총괄] 산하 ${subProjects.length}개 서브 트랙`}
      </span>
    </div>

    <form id="editProjectForm" class="stack">
      <input type="hidden" name="id" value="${current.id}">
      
      <label>사업 구분 및 상위 메인 사업 연계
        <select name="parent_id">
          <option value="" ${!current.parent_id ? 'selected' : ''}>🏛 [메인 총괄] 독립 사업으로 운영</option>
          ${mainProjects.map(m => `<option value="${m.id}" ${current.parent_id === m.id ? 'selected' : ''}>↳ [서브 트랙] 상위 메인: ${esc(m.name)}</option>`).join('')}
        </select>
        <small class="muted">메인 총괄 사업으로 전환하거나 다른 메인 사업의 서브 트랙으로 변경할 수 있습니다.</small>
      </label>

      <label>사업명 (트랙명)
        <input name="name" required maxlength="100" value="${esc(current.name)}">
      </label>

      <label>사업 개요 및 설명
        <textarea name="description" maxlength="1000">${esc(current.description || '')}</textarea>
      </label>

      <label>로컬 PC 보관 폴더 경로 (선택)
        <input name="local_folder" value="${esc(current.local_folder || '')}" placeholder="예: /Users/ssohy/Documents/창업사업/2026_통합육성">
        <small class="muted">지정 시 공고 및 신청 서류가 해당 로컬 폴더에 실시간 자동 백업됩니다. (비워둘 시 백업 해제)</small>
      </label>

      <div class="row" style="margin-top: 14px; justify-content: space-between; align-items: center;">
        <div class="row" style="gap: 8px;">
          <button type="submit" class="primary">변경사항 저장</button>
          <button type="button" data-action="close">취소</button>
        </div>
        <button type="button" id="toggleDeleteAreaBtn" class="ghost danger" style="border: 1px solid var(--bad); padding: 8px 12px; border-radius: 6px;">사업 삭제</button>
      </div>

      <!-- 인라인 위험 삭제 확인 영역 -->
      <div id="deleteConfirmArea" style="display: none; margin-top: 16px; padding: 14px; border-radius: 8px; border: 1px solid var(--bad); background: rgba(239, 68, 68, 0.08);">
        ${subProjects.length > 0 ? `
          <div style="color: var(--bad); font-weight: 600; margin-bottom: 6px;">⚠️ 이 사업은 지금 삭제할 수 없습니다.</div>
          <p style="font-size: 13px; line-height: 1.5; margin: 0 0 10px 0;">
            산하에 <b>${subProjects.length}개의 서브 트랙</b>(<code>${subProjects.map(s => esc(s.name)).join(', ')}</code>)이 연결되어 있습니다.<br>
            먼저 서브 트랙 사업들을 삭제하거나 다른 상위 사업으로 변경해야 이 메인 사업을 삭제할 수 있습니다.
          </p>
          <button type="button" id="closeDeleteAreaBtn" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        ` : `
          <div style="color: var(--bad); font-weight: 600; margin-bottom: 6px;">⚠️ 정말 '${esc(current.name)}' 사업을 완전히 삭제하시겠습니까?</div>
          <p style="font-size: 13px; line-height: 1.5; margin: 0 0 12px 0;">
            이 사업과 관련된 모든 공고 지침, 등록된 신청 서류, 검토 기준, AI 평가 및 근거 기록이 <b>영구 삭제</b>되며 복구할 수 없습니다.
          </p>
          <div class="row" style="gap: 8px;">
            <button type="button" id="confirmDeleteProjectBtn" class="primary danger">네, 완전히 삭제합니다</button>
            <button type="button" id="closeDeleteAreaBtn" class="ghost" style="border: 1px solid var(--border);">삭제 취소</button>
          </div>
          <div id="deleteErrorMsg" style="color: var(--bad); font-size: 12px; margin-top: 8px; display: none;"></div>
        `}
      </div>
    </form>
  `);

  $('#toggleDeleteAreaBtn')?.addEventListener('click', () => {
    const area = $('#deleteConfirmArea');
    if (area) area.style.display = area.style.display === 'none' ? 'block' : 'none';
  });

  $('#closeDeleteAreaBtn')?.addEventListener('click', () => {
    const area = $('#deleteConfirmArea');
    if (area) area.style.display = 'none';
  });

  $('#confirmDeleteProjectBtn')?.addEventListener('click', async () => {
    const btn = $('#confirmDeleteProjectBtn');
    const errMsg = $('#deleteErrorMsg');
    btn.disabled = true;
    btn.textContent = '삭제 처리 중...';
    try {
      await del(`/api/projects/${current.id}`);
      toast(`'${current.name}' 사업이 완전히 삭제되었습니다.`);
      $('#modal').close();
      state.projects = state.projects.filter(x => x.id !== current.id);
      state.p = state.projects[0]?.id || '';
      await refresh();
      go('dashboard');
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '네, 완전히 삭제합니다';
      if (errMsg) {
        errMsg.style.display = 'block';
        errMsg.textContent = err.message || '사업 삭제에 실패했습니다.';
      } else {
        alert(err.message);
      }
    }
  });
}

function editCriteriaModal(criteriaId) {
  const c = state.data?.criteria?.find(x => x.id === criteriaId);
  if (!c) return;

  dialog(`
    <h2>검토 기준 (v${c.version}) 내용 수정</h2>
    <form id="editCriteriaForm" class="stack">
      <input type="hidden" name="id" value="${c.id}">
      
      <label>필수 제출 서류 목록 <small class="muted">쉼표(,)로 구분</small>
        <input name="required" required value="${esc(c.required.join(', '))}">
      </label>

      <label>추출할 핵심 정보 필드 <small class="muted">쉼표(,)로 구분</small>
        <input name="fields" required value="${esc(c.fields.join(', '))}">
      </label>

      <label>검토 기준 승인 담당자
        <input name="actor" required maxlength="60" value="${esc(c.actor)}">
      </label>

      <div class="row" style="margin-top: 10px; justify-content: space-between;">
        <div class="row" style="gap: 8px;">
          <button type="submit" class="primary">기준 수정 저장</button>
          <button type="button" data-action="close">취소</button>
        </div>
        <button type="button" id="deleteCriteriaBtn" class="ghost danger" style="border: 1px solid var(--bad); color: var(--bad);">이 버전 삭제</button>
      </div>
    </form>
  `);

  $('#deleteCriteriaBtn')?.addEventListener('click', () => {
    confirmDialog({
      title: '검토 기준 버전 삭제',
      message: `검토 기준 <b>v${c.version}</b> 버전을 삭제하시겠습니까?<br><span class="muted">삭제 후 최신 버전으로 롤백됩니다.</span>`,
      okText: '기준 버전 삭제',
      danger: true,
      onConfirm: async () => {
        await del(base() + '/criteria/' + c.id);
        toast(`기준 v${c.version}이 삭제되었습니다.`);
        await refresh();
      }
    });
  });
}

function uploadModal(isApplicant = false, defaultApplicant = '') {
  const currentProj = state.data?.project;
  const localFolderNote = currentProj?.local_folder ? `
    <div class="note" style="margin-top: 4px; font-size: 12px; background: #f0f7f5; border-color: var(--teal-light);">
      📁 <b>로컬 자동 보관 연계:</b> 업로드 원본 파일이 <code>${esc(currentProj.local_folder)}</code> 폴더에도 실시간 복사·저장됩니다.
    </div>
  ` : '';

  dialog(`
    <h2>${isApplicant ? '신청자 서류 등록' : '모집 공고 · 지침서 등록'}</h2>
    <form id="uploadForm" class="stack">
      <input type="hidden" name="previous" value="">
      <label class="upload">
        <b>로컬 파일 선택</b>
        <p class="muted">PDF, DOCX, HWPX, XLSX, TXT 지원 (최대 20MB)</p>
        <input type="file" name="file" required accept=".pdf,.docx,.hwpx,.xlsx,.txt,.md,.hwp,.png,.jpg,.jpeg">
      </label>
      ${localFolderNote}

      <div class="fields">
        <label>
          문서 종류
          <input name="category" required maxlength="100" placeholder="예: ${isApplicant ? '신청서, 사업계획서, 동의서' : '모집 공고문, 사업 운영 지침'}" value="${isApplicant ? '신청서' : '모집 공고'}">
        </label>
        <label>
          신청자 식별자 ${isApplicant ? '<span style="color:var(--bad);">*</span>' : '(공통 문서는 공란)'}
          <input name="applicant" maxlength="100" placeholder="${isApplicant ? '예: APP-2026-001 (접수번호 권장)' : '사업 공통 문서는 비워둡니다'}" value="${esc(defaultApplicant)}" ${isApplicant ? 'required' : ''}>
        </label>
      </div>

      <div class="row">
        <button class="primary">문서 등록 및 텍스트 추출</button>
        <button type="button" data-action="close">취소</button>
      </div>
    </form>
  `);
}

function newRunModal(defaultApplicant = '') {
  const applicants = [...new Set(state.data.documents.filter(d => d.allowed && d.applicant).map(d => d.applicant))];
  const criteria = state.data.criteria[0];

  if (!criteria) {
    toast('사업별 검토 기준을 먼저 승인해야 합니다.');
    go('criteria');
    return;
  }
  if (!applicants.length) {
    toast('접수된 신청자 서류가 없습니다. 서류를 먼저 등록하세요.');
    go('applicants');
    return;
  }

  dialog(`
    <h2>새 서류 검토 실행</h2>
    <form id="runForm" class="stack">
      <label>
        검토할 신청자 식별자 선택
        <select name="applicant" required>
          ${applicants.map(a => `<option value="${esc(a)}" ${a === defaultApplicant ? 'selected' : ''}>${esc(a)}</option>`).join('')}
        </select>
      </label>

      <label>검토 엔진 모드 선택</label>
      <div class="mode-cards">
        <label class="mode-card selected">
          <input type="radio" name="mode" value="B0" checked style="display:none;">
          <div class="mode-card-title">B0 · 규칙 기반 초고속 검토</div>
          <div class="mode-card-desc">LLM 모델 없이 정규식과 키워드 매핑으로 '필드명: 값'을 즉시 정확하게 추출합니다.</div>
        </label>
        <label class="mode-card ${state.health.models.length ? '' : 'disabled'}">
          <input type="radio" name="mode" value="B1" ${state.health.models.length ? '' : 'disabled'} style="display:none;">
          <div class="mode-card-title">B1 · 로컬 Ollama AI 검토</div>
          <div class="mode-card-desc">설치된 로컬 LLM을 사용하여 문맥을 이해하고 정형 JSON으로 필드를 추출합니다.</div>
        </label>
        <label class="mode-card ${state.health.models.length ? '' : 'disabled'}">
          <input type="radio" name="mode" value="B2" ${state.health.models.length ? '' : 'disabled'} style="display:none;">
          <div class="mode-card-title">B2 · 멀티 에이전트 교차 검증</div>
          <div class="mode-card-desc">추출 에이전트 + 검증 에이전트(Critic)가 원문 근거와 환각 여부를 상호 교차 검증합니다.</div>
        </label>
      </div>

      <div id="modelSelectArea" style="display:none;">
        <label>로컬 모델 선택
          <select name="model">
            ${state.health.models.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
          </select>
        </label>
      </div>

      <div class="note">
        적용 기준: <b>v${criteria.version}</b> (${criteria.required.length}개 서류, ${criteria.fields.length}개 필드)<br>
        <small class="muted">AI가 추출한 모든 결과는 원문과 대조되며, 최종 판단은 담당자가 수행합니다.</small>
      </div>

      <div class="row">
        <button class="primary">검토 시작</button>
        <button type="button" data-action="close">취소</button>
      </div>
    </form>
  `);

  // 모드 카드 클릭 이벤트
  document.querySelectorAll('.mode-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.mode-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      const radio = card.querySelector('input[type=radio]');
      if (radio) {
        radio.checked = true;
        const modelArea = $('#modelSelectArea');
        if (modelArea) modelArea.style.display = (radio.value === 'B1' || radio.value === 'B2') ? 'block' : 'none';
      }
    });
  });
}

// ==========================================
// 이벤트 리스너들
// ==========================================

document.addEventListener('click', async e => {
  const b = e.target.closest('button, [data-nav], [data-select-run], [data-switch-project]');
  if (!b) return;

  try {
    // 상단 및 사이드바 내비게이션
    if (b.dataset.nav) {
      go(b.dataset.nav);
    } else if (b.dataset.view) {
      go(b.dataset.view);
    } else if (b.dataset.switchProject) {
      state.p = b.dataset.switchProject;
      await refresh();
      go('dashboard');
    } else if (b.dataset.copyFolder) {
      await navigator.clipboard.writeText(b.dataset.copyFolder);
      toast('로컬 폴더 경로가 클립보드에 복사되었습니다.');
    } else if (b.dataset.action === 'new-project') {
      newProjectModal();
    } else if (b.dataset.action === 'edit-project') {
      editProjectModal();
    } else if (b.dataset.action === 'new-subproject') {
      newSubProjectModal();
    } else if (b.dataset.action === 'upload-criteria') {
      uploadModal(false);
    } else if (b.dataset.action === 'upload-applicant') {
      uploadModal(true);
    } else if (b.dataset.action === 'start-review-for') {
      newRunModal(b.dataset.applicant);
    } else if (b.dataset.action === 'add-doc-for') {
      uploadModal(true, b.dataset.applicant);
    } else if (b.dataset.action === 'new-run') {
      newRunModal();
    } else if (b.dataset.action === 'close') {
      $('#modal').close();
    } else if (b.dataset.doctab) {
      state.docTab = b.dataset.doctab;
      render();
    } else if (b.dataset.selectRun) {
      state.selectedRun = b.dataset.selectRun;
      state.activeEvidence = null;
      render();
    } else if (b.dataset.evidence) {
      // 원문 근거 대조 뷰어 로드
      const eid = b.dataset.evidence;
      const ctx = await api(base() + '/evidence/' + eid + '/context');
      state.activeEvidence = { ...ctx.current, before: ctx.before, after: ctx.after, document: ctx.document };
      const viewer = $('#groundingViewer');
      if (viewer) {
        const curRun = state.data.runs.find(x => x.id === state.selectedRun);
        viewer.innerHTML = renderGroundingViewer(curRun);
      }
    } else if (b.dataset.original) {
      window.open(base() + '/documents/' + b.dataset.original + '/original', '_blank');
    } else if (b.dataset.deleteDoc) {
      const docName = b.dataset.docName || '이 문서';
      const docId = b.dataset.deleteDoc;
      confirmDialog({
        title: '문서 보관함 삭제',
        message: `<b>${esc(docName)}</b> 문서를 보관함에서 완전히 삭제하시겠습니까?<br><span class="muted">텍스트 추출 데이터, 증빙 조각(evidence) 및 원본 파일이 영구 삭제됩니다.</span>`,
        okText: '문서 삭제',
        danger: true,
        onConfirm: async () => {
          await del(base() + '/documents/' + docId);
          toast('문서가 안전하게 삭제되었습니다.');
          await refresh();
        }
      });
    } else if (b.dataset.loadCriteria) {
      const c = state.data?.criteria?.find(x => x.id === b.dataset.loadCriteria);
      if (c) {
        const form = $('#criteriaForm');
        if (form) {
          form.querySelector('[name=required]').value = c.required.join(', ');
          form.querySelector('[name=fields]').value = c.fields.join(', ');
          form.querySelector('[name=actor]').value = c.actor || '';
          const checkboxes = form.querySelectorAll('input[name=documents]');
          checkboxes.forEach(cb => {
            cb.checked = (c.documents || []).includes(cb.value);
          });
          toast(`기준 v${c.version} 설정을 폼으로 불러왔습니다.`);
          form.scrollIntoView({ behavior: 'smooth' });
        }
      }
    } else if (b.dataset.editCriteria) {
      editCriteriaModal(b.dataset.editCriteria);
    } else if (b.dataset.deleteCriteria) {
      const cid = b.dataset.deleteCriteria;
      const c = state.data?.criteria?.find(x => x.id === cid);
      if (c) {
        confirmDialog({
          title: '검토 기준 버전 삭제',
          message: `검토 기준 <b>v${c.version}</b> 버전을 삭제하시겠습니까?<br><span class="muted">삭제 후 최신 버전으로 롤백됩니다.</span>`,
          okText: '기준 버전 삭제',
          danger: true,
          onConfirm: async () => {
            await del(base() + '/criteria/' + cid);
            toast(`검토 기준 v${c.version}이 삭제되었습니다.`);
            await refresh();
          }
        });
      }
    } else if (b.dataset.access) {
      await post(base() + '/documents/' + b.dataset.access + '/access', { allowed: b.dataset.allowed === 'true' });
      toast('열람 권한이 변경되었습니다.');
      await refresh();
    } else if (b.dataset.export) {
      window.open(base() + '/runs/' + b.dataset.export + '/export', '_blank');
    } else if (b.dataset.exportPlan) {
      window.open(base() + '/planning/export', '_blank');
    }
  } catch (err) {
    toast(err.message);
  }
});

// 폼 서브밋 처리
document.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const submitter = e.submitter;

  try {
    if (form.id === 'projectForm') {
      const fd = new FormData(form);
      const payload = {
        name: fd.get('name'),
        description: fd.get('description'),
        parent_id: fd.get('parent_id') || null,
        local_folder: fd.get('local_folder')?.trim() || ''
      };
      const created = await post('/api/projects', payload);
      $('#modal').close();
      toast('사업이 생성되었습니다.');
      state.p = created.id;
      await refresh();
      go(payload.parent_id ? 'planning' : 'dashboard');
    } else if (form.id === 'editProjectForm') {
      const fd = new FormData(form);
      const payload = {
        name: fd.get('name'),
        description: fd.get('description'),
        parent_id: fd.get('parent_id') || '',
        local_folder: fd.get('local_folder')?.trim() || ''
      };
      await patch('/api/projects/' + fd.get('id'), payload);
      $('#modal').close();
      toast('사업 정보가 수정되었습니다.');
      await refresh();
    } else if (form.id === 'editCriteriaForm') {
      const fd = new FormData(form);
      const req = fd.get('required').split(',').map(s => s.trim()).filter(Boolean);
      const flds = fd.get('fields').split(',').map(s => s.trim()).filter(Boolean);
      await patch(base() + '/criteria/' + fd.get('id'), {
        required: req,
        fields: flds,
        actor: fd.get('actor')
      });
      $('#modal').close();
      toast('검토 기준 내용이 수정되었습니다.');
      await refresh();
    } else if (form.id === 'planningForm') {
      const fd = new FormData(form);
      const status = submitter?.value || 'draft';
      const payload = {
        goal: fd.get('goal'),
        target_audience: fd.get('target_audience'),
        target_count: fd.get('target_count'),
        total_budget: fd.get('total_budget'),
        schedule: fd.get('schedule'),
        status: status,
        actor: fd.get('actor') || '사업관리자'
      };
      await post(base() + '/planning', payload);
      toast(status === 'approved' ? '사업 기획이 확정·승인되었습니다!' : '기획 초안이 저장되었습니다.');
      await refresh();
    } else if (form.id === 'criteriaForm') {
      const fd = new FormData(form);
      const docs = fd.getAll('documents');
      const req = fd.get('required').split(',').map(s => s.trim()).filter(Boolean);
      const flds = fd.get('fields').split(',').map(s => s.trim()).filter(Boolean);
      await post(base() + '/criteria', {
        documents: docs,
        required: req,
        fields: flds,
        actor: fd.get('actor')
      });
      toast('검토 기준이 승인되었습니다.');
      await refresh();
    } else if (form.id === 'uploadForm') {
      const fd = new FormData(form);
      await fetch(base() + '/documents', {
        method: 'POST',
        headers: { 'X-VentureOps': 'local' },
        body: fd
      });
      $('#modal').close();
      toast('문서가 등록되고 텍스트가 추출되었습니다.');
      await refresh();
    } else if (form.id === 'runForm') {
      const fd = new FormData(form);
      const applicant = fd.get('applicant');
      const mode = fd.get('mode') || 'B0';
      const model = fd.get('model') || '';
      const run = await post(base() + '/runs', {
        applicant,
        mode,
        model,
        request_id: 'req_' + Date.now()
      });
      $('#modal').close();
      toast('AI 서류 검토 작업이 시작되었습니다.');
      state.selectedRun = run.id;
      go('runs');
      await refresh();
    } else if (form.id === 'decisionForm') {
      const fd = new FormData(form);
      const action = submitter?.value || 'approve';
      const runId = form.dataset.id;
      const values = {};
      for (const [k, v] of fd.entries()) {
        if (k.startsWith('field_')) {
          const idx = parseInt(k.replace('field_', ''), 10);
          const fName = state.data.runs.find(r => r.id === runId)?.result?.fields?.[idx]?.name;
          if (fName) values[fName] = v;
        }
      }
      await post(base() + '/runs/' + runId + '/decision', {
        action,
        actor: fd.get('actor'),
        reason: fd.get('reason'),
        values
      });
      toast(action === 'approve' ? '검토표가 최종 승인되었습니다!' : '반려 처리되었습니다.');
      await refresh();
    } else if (form.id === 'searchForm') {
      const fd = new FormData(form);
      const q = fd.get('q');
      const results = await api(base() + '/search?q=' + encodeURIComponent(q));
      const box = $('#searchResults');
      if (!results.length) {
        box.innerHTML = empty('검색 결과가 없습니다.', '다른 키워드로 검색해 보세요.');
      } else {
        box.innerHTML = results.map(r => `
          <div class="run" style="margin-top:10px;">
            <div class="row" style="justify-content:space-between;">
              <strong>위치: ${esc(r.location)}</strong>
              <button class="ghost" data-evidence="${r.id}">근거 확인</button>
            </div>
            <p style="white-space:pre-wrap; margin:8px 0; font-size:13px;">${esc(r.quote)}</p>
          </div>
        `).join('');
      }
    }
  } catch (err) {
    toast(err.message);
  }
});

// 상단 프로젝트 셀렉트 변경 시
$('#project').onchange = async e => {
  state.p = e.target.value;
  state.selectedRun = null;
  state.activeEvidence = null;
  await refresh();
};

$('#newProject').onclick = newProjectModal;
$('#newSubProject').onclick = newSubProjectModal;
$('#editProject').onclick = editProjectModal;

// 백그라운드 런 폴링
setInterval(async () => {
  if (state.data?.runs?.some(r => ['queued', 'running'].includes(r.status))) {
    state.data = await api(base() + '/overview');
    render();
  }
}, 2000);

// 초기 실행
(async () => {
  try {
    state.health = await api('/api/health');
  } catch {
    state.health = { models: [] };
  }
  await refresh();
})();