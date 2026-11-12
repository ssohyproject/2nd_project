/**
 * ventureops/static/js/layout.js
 * 공통 사이드바 네비게이션 및 헤더 레이아웃 모듈
 */

// 3대 핵심 메뉴 체계 (사용자 요청 반영: 회의실 / 서류대조 / 전체 문서검색함)
const CORE_NAV_ITEMS = [
  {
    id: 'chamber',
    label: '회의실',
    icon: '🏛️',
    path: '/chamber'
  },
  {
    id: 'runs',
    label: '서류대조',
    icon: '📋',
    path: '/runs'
  },
  {
    id: 'search',
    label: '전체 문서검색함',
    icon: '🔍',
    path: '/search'
  }
];

const UTILITY_NAV_ITEMS = [
  { id: 'dashboard', label: '총괄 대시보드', icon: '📊', path: '/dashboard' },
  { id: 'settings', label: '시스템 설정', icon: '⚙️', path: '/settings' }
];

/**
 * 레이아웃 초기화 (사이드바, 헤더 렌더링 및 사업 목록 바인딩)
 * @param {string} currentPageId - 현재 활성화된 페이지 ID ('dashboard', 'planning' 등)
 */
async function initLayout(currentPageId) {
  // 1. 사업 목록 및 시스템 상태 로드
  await initProjects();
  
  // 2. 사이드바 렌더링
  renderSidebar(currentPageId);

  // 3. 상단 헤더 렌더링
  renderHeader();

  // 4. 모달 닫기 공통 이벤트 바인딩
  bindModalClose();
}

function renderSidebar(activeId) {
  const aside = $('aside.sidebar') || $('aside');
  if (!aside) return;

  const current = state.projects.find(x => x.id === state.p);
  const mainProjects = state.projects.filter(p => !p.parent_id);
  const subProjects = state.projects.filter(p => p.parent_id);

  // 계층형 셀렉트 옵션 구성
  let selectOptionsHtml = '';
  if (state.projects.length === 0) {
    selectOptionsHtml = '<option value="">(등록된 사업 없음)</option>';
  } else {
    mainProjects.forEach(m => {
      const subs = subProjects.filter(s => s.parent_id === m.id);
      const isSelected = state.p === m.id ? 'selected' : '';
      selectOptionsHtml += `<option value="${m.id}" ${isSelected} style="font-weight: bold; background: #1c4552;">🏛 [메인] ${esc(m.name)}</option>`;
      subs.forEach(s => {
        const isSubSelected = state.p === s.id ? 'selected' : '';
        selectOptionsHtml += `<option value="${s.id}" ${isSubSelected} style="background: #112d36;">&nbsp;&nbsp;&nbsp;↳ [서브] ${esc(s.name)}</option>`;
      });
    });
    // 혹시 상위가 누락된 서브가 있을 경우
    const orphanSubs = subProjects.filter(s => !mainProjects.some(m => m.id === s.parent_id));
    orphanSubs.forEach(s => {
      const isSubSelected = state.p === s.id ? 'selected' : '';
      selectOptionsHtml += `<option value="${s.id}" ${isSubSelected}>↳ [서브] ${esc(s.name)}</option>`;
    });
  }

  // 3대 핵심 메뉴 렌더링 (회의실, 서류대조, 전체 문서검색함)
  const isChamberActive = ['chamber', 'planning', 'criteria', 'settlement'].includes(activeId);
  const isRunsActive = ['runs', 'applicants', 'selection'].includes(activeId);
  const isSearchActive = ['search', 'documents'].includes(activeId);

  const coreNavHtml = CORE_NAV_ITEMS.map(item => {
    let isActive = false;
    if (item.id === 'chamber') isActive = isChamberActive;
    else if (item.id === 'runs') isActive = isRunsActive;
    else if (item.id === 'search') isActive = isSearchActive;

    const targetUrl = `${item.path}?p=${encodeURIComponent(state.p)}`;

    let subLinksHtml = '';
    if (item.id === 'runs') {
      const urlParams = new URLSearchParams(window.location.search);
      const curTab = urlParams.get('tab');
      const isIntakeTab = curTab === 'intake' || activeId === 'applicants';
      const is3PaneTab = curTab === '3pane' || (activeId === 'runs' && !isIntakeTab);

      subLinksHtml = `
        <div class="nav-sub-items" style="margin-left: 20px; margin-bottom: 6px; display: flex; flex-direction: column; gap: 2px;">
          <a href="/runs?p=${encodeURIComponent(state.p)}&tab=intake" style="
            font-size: 12px; color: ${isIntakeTab ? '#7ef5d4' : '#94a3b8'}; text-decoration: none;
            padding: 4px 8px; border-radius: 4px; font-weight: ${isIntakeTab ? '700' : '400'};
            background: ${isIntakeTab ? 'rgba(30, 83, 89, 0.45)' : 'transparent'}; display: flex; align-items: center; gap: 6px;
          ">
            <span>📑</span> <span>서류 접수 및 대조</span>
          </a>
          <a href="/runs?p=${encodeURIComponent(state.p)}&tab=3pane" style="
            font-size: 12px; color: ${is3PaneTab ? '#7ef5d4' : '#94a3b8'}; text-decoration: none;
            padding: 4px 8px; border-radius: 4px; font-weight: ${is3PaneTab ? '700' : '400'};
            background: ${is3PaneTab ? 'rgba(30, 83, 89, 0.45)' : 'transparent'}; display: flex; align-items: center; gap: 6px;
          ">
            <span>🔍</span> <span>사실 확인 (3-Pane)</span>
          </a>
        </div>
      `;
    }

    return `
      <div>
        <a href="${targetUrl}" class="nav-item ${isActive ? 'active' : ''}" data-page="${item.id}" style="
          display: flex; align-items: center; gap: 12px; text-decoration: none;
          color: ${isActive ? '#7ef5d4' : '#cbd5e1'};
          background: ${isActive ? 'rgba(30, 83, 89, 0.6)' : 'transparent'};
          border-left: 3px solid ${isActive ? '#7ef5d4' : 'transparent'};
          padding: 10px 14px; font-size: 14px; font-weight: ${isActive ? '700' : '500'};
          border-radius: ${isActive ? '0 8px 8px 0' : '6px'};
          transition: all 0.15s ease; margin-bottom: ${subLinksHtml ? '3px' : '3px'};
        ">
          <span style="font-size: 17px; line-height: 1;">${item.icon}</span>
          <span style="letter-spacing: -0.2px;">${esc(item.label)}</span>
        </a>
        ${subLinksHtml}
      </div>
    `;
  }).join('');

  const utilityNavHtml = UTILITY_NAV_ITEMS.map(item => {
    const isActive = item.id === activeId;
    const targetUrl = `${item.path}?p=${encodeURIComponent(state.p)}`;
    return `
      <a href="${targetUrl}" class="nav-item-sub ${isActive ? 'active' : ''}" data-page="${item.id}" style="
        display: flex; align-items: center; gap: 10px; text-decoration: none;
        color: ${isActive ? '#7ef5d4' : '#94a3b8'};
        background: ${isActive ? 'rgba(30, 83, 89, 0.35)' : 'transparent'};
        padding: 8px 12px; font-size: 13px; font-weight: ${isActive ? '700' : '500'};
        border-radius: 6px; transition: all 0.15s ease; margin-bottom: 2px;
      ">
        <span style="font-size: 14px; opacity: 0.85;">${item.icon}</span>
        <span>${esc(item.label)}</span>
      </a>
    `;
  }).join('');

  aside.innerHTML = `
    <a href="/chamber?p=${encodeURIComponent(state.p)}" class="brand" style="text-decoration:none; margin-bottom: 20px;">
      <b>V</b>
      <div>
        ventureops
        <small>LOCAL AI SUITE</small>
      </div>
    </a>

    <div style="margin-bottom: 22px; padding-bottom: 16px; border-bottom: 1px solid rgba(255,255,255,0.08);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
        <span class="overline" style="color: #94a3b8; font-size: 11px;">관리 사업</span>
        <div style="display: flex; gap: 8px;">
          ${current ? `<button type="button" id="layoutEditProjectBtn" style="background:none; border:none; color:#7ef5d4; font-size:11px; cursor:pointer; padding:0;" title="현재 사업 정보 수정">✎ 수정</button>` : ''}
          <button type="button" id="layoutNewMainProjBtn" style="background:none; border:none; color:#7ef5d4; font-size:11px; cursor:pointer; padding:0; font-weight:600;" title="신규 사업 추가">+ 새 사업</button>
        </div>
      </div>
      
      <select id="layoutProjectSelect" style="margin: 0; background: var(--navy-light); border: 1px solid #335965; color: white; padding: 8px 10px; border-radius: 6px; width: 100%; font-size: 13px;">
        ${selectOptionsHtml}
      </select>
    </div>

    <div class="overline" style="margin-bottom: 8px; color: #94a3b8; font-size: 11px;">핵심 업무</div>
    <nav style="display: flex; flex-direction: column; gap: 2px; margin-bottom: 20px;">
      ${coreNavHtml}
    </nav>

    <div class="overline" style="margin-bottom: 8px; color: #64748b; font-size: 10.5px;">보조 도구</div>
    <div style="display: flex; flex-direction: column; gap: 2px; margin-bottom: 16px;">
      ${utilityNavHtml}
    </div>

    <div class="sidebar-bottom" style="margin-top: auto; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.08);">
      <div style="display:flex; align-items:center; gap:6px; font-size: 11px; color: #a8dadc;">
        <span class="dot"></span>오프라인 로컬 보안 (127.0.0.1)
      </div>
    </div>
  `;

  // 이벤트 바인딩
  const selectEl = $('#layoutProjectSelect');
  if (selectEl) {
    selectEl.onchange = (e) => {
      const newPid = e.target.value;
      if (newPid && newPid !== state.p) {
        setProject(newPid);
        const currentPath = window.location.pathname;
        window.location.href = `${currentPath}?p=${encodeURIComponent(newPid)}`;
      }
    };
  }

  $('#layoutEditProjectBtn')?.addEventListener('click', editProjectModal);
  $('#layoutNewMainProjBtn')?.addEventListener('click', newProjectModal);
  $('#layoutNewSubProjBtn')?.addEventListener('click', newSubProjectModal);
}

function renderHeader() {
  const header = $('header');
  if (!header) return;

  const current = state.projects.find(x => x.id === state.p);
  const isSub = !!current?.parent_id;
  const parentProject = isSub ? state.projects.find(x => x.id === current.parent_id) : null;

  let projectBadgeHtml = '';
  if (current) {
    if (isSub) {
      projectBadgeHtml = `
        <span class="badge teal" style="font-size: 11px;">서브 트랙</span>
        <span style="font-size: 13px; color: var(--muted);">${esc(parentProject?.name || '상위사업')} &gt;</span>
        <b style="font-size: 15px; color: var(--navy);">${esc(current.name)}</b>
      `;
    } else {
      projectBadgeHtml = `
        <span class="badge good" style="font-size: 11px;">메인 총괄</span>
        <b style="font-size: 15px; color: var(--navy);">${esc(current.name)}</b>
      `;
    }
  } else {
    projectBadgeHtml = `<span class="badge muted">선택된 사업 없음</span>`;
  }

  // 폴더 연동 상태 배지
  let folderBadgeHtml = '';
  if (current?.local_folder) {
    folderBadgeHtml = `
      <div onclick="editProjectModal()" style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; background: rgba(30, 126, 89, 0.1); border: 1px solid rgba(30, 126, 89, 0.3); color: var(--good); font-size: 12px; cursor: pointer;" title="${esc(current.local_folder)}">
        <span>📁 연동:</span>
        <code style="max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${esc(current.local_folder)}</code>
      </div>
    `;
  } else if (current) {
    folderBadgeHtml = `
      <div onclick="editProjectModal()" style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; background: rgba(184, 110, 30, 0.1); border: 1px solid rgba(184, 110, 30, 0.3); color: var(--warn); font-size: 12px; cursor: pointer;" title="클릭하여 PC 로컬 폴더를 연동하세요">
        <span>📁 로컬 폴더 미연동 (클릭하여 설정)</span>
      </div>
    `;
  }

  header.innerHTML = `
    <div style="display: flex; align-items: center; gap: 12px;">
      ${projectBadgeHtml}
      ${folderBadgeHtml}
    </div>
    <div style="display: flex; align-items: center; gap: 16px;">
      <div style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--good);">
        <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--good);"></span>
        <span>로컬 보안망 운영</span>
      </div>
      <div style="font-size: 12px; color: var(--muted); border-left: 1px solid var(--border); padding-left: 14px;">
        VentureOps Enterprise Local
      </div>
    </div>
  `;
}

function bindModalClose() {
  const modal = $('#modal');
  if (!modal) return;
  modal.onclick = (e) => {
    if (e.target.dataset.action === 'close' || e.target === modal) {
      modal.close();
    }
  };
}
