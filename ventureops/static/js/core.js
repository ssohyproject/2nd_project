// ==========================================
// VentureOps Core (상태, API 통신, 기본 유틸)
// ==========================================

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const date = s => s ? new Date(s).toLocaleString('ko-KR', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
}) : '-';

const badge = (text, type = '') => `<span class="badge ${type}">${esc(text)}</span>`;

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

const state = {
  projects: [],
  p: '',
  data: null,
  health: { models: [] },
  selectedRun: null,
  activeEvidence: null
};

const base = () => `/api/projects/${state.p}`;

function getProjectParam() {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('p') || localStorage.getItem('ventureops_active_project') || '';
}

function setProject(id) {
  state.p = id;
  if (id) {
    localStorage.setItem('ventureops_active_project', id);
  } else {
    localStorage.removeItem('ventureops_active_project');
  }
}

async function initProjects() {
  try {
    // 1. 사업 목록 조회
    state.projects = await get('/api/projects');
    
    // 2. 현재 활성 사업 ID 결정
    const paramPid = getProjectParam();
    if (paramPid && state.projects.some(p => p.id === paramPid)) {
      state.p = paramPid;
    } else if (state.projects.length > 0) {
      state.p = state.projects[0].id;
    } else {
      state.p = '';
    }
    setProject(state.p);

    // 3. 프로젝트 상세 개요 데이터 로드
    if (state.p) {
      try {
        state.data = await get(base() + '/overview');
      } catch (err) {
        console.warn('Overview load warning:', err);
        state.data = null;
      }
    } else {
      state.data = null;
    }

    // 4. 시스템 헬스 체크
    try {
      state.health = await get('/api/system/health');
    } catch {
      state.health = { models: [], ollama: false };
    }
  } catch (err) {
    console.error('initProjects error:', err);
  }
}

function toast(msg) {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.hidden = false;
  setTimeout(() => { if (t) t.hidden = true; }, 4000);
}

function dialog(content) {
  const m = $('#modal');
  if (!m) return;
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
      <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">${esc(cancelText)}</button>
      <button type="button" id="confirmDialogOkBtn" class="${danger ? 'primary danger' : 'primary'}">${esc(okText)}</button>
    </div>
  `);

  $('#confirmDialogOkBtn')?.addEventListener('click', async () => {
    const btn = $('#confirmDialogOkBtn');
    btn.disabled = true;
    btn.textContent = '처리 중...';
    try {
      await onConfirm();
      $('#modal')?.close();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = okText;
      alert(err.message || '요청 처리에 실패했습니다.');
    }
  });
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
    let msg = '요청 처리에 실패했습니다.';
    if (typeof d.detail === 'string') {
      msg = d.detail;
    } else if (Array.isArray(d.detail)) {
      msg = d.detail.map(x => x.msg || x.message || JSON.stringify(x)).join(', ');
    }
    if (r.status === 401) {
      toast('세션이 갱신되었습니다. 화면을 새로고침합니다.');
      setTimeout(() => location.reload(), 800);
    }
    throw Error(msg);
  }
  return r.json();
}

const get = (path) => api(path, { method: 'GET' });
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

const patch = async (path, body) => {
  try {
    return await api(path, { method: 'PATCH', body: JSON.stringify(body) });
  } catch (err) {
    if (err.message && (err.message.includes('Not Found') || err.message.includes('Method Not Allowed'))) {
      return await api(path + '/update', { method: 'POST', body: JSON.stringify(body) });
    }
    throw err;
  }
};

const del = async (path) => {
  try {
    return await api(path, { method: 'DELETE' });
  } catch (err) {
    if (err.message && (err.message.includes('Not Found') || err.message.includes('Method Not Allowed'))) {
      return await api(path + '/delete', { method: 'POST' });
    }
    throw err;
  }
};
