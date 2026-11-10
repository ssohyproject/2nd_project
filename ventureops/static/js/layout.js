/**
 * ventureops/static/js/layout.js
 * 공통 사이드바 네비게이션 및 헤더 레이아웃 모듈
 */

const NAV_GROUPS = [
  {
    title: '총괄 현황',
    items: [
      { id: 'dashboard', label: '총괄 대시보드', icon: '▥', path: '/dashboard', num: '' },
    ]
  },
  {
    title: '1. 사업 준비 (Planning)',
    items: [
      { id: 'planning', label: '01 사업 기획', icon: '01', path: '/planning', num: '01' },
      { id: 'criteria', label: '02 공고 및 평가기준', icon: '02', path: '/criteria', num: '02' },
    ]
  },
  {
    title: '2. 심사 운영 (Screening)',
    items: [
      { id: 'applicants', label: '03 서류 접수', icon: '03', path: '/applicants', num: '03' },
      { id: 'runs', label: '04 NotebookLM 서류 대조', icon: '04', path: '/runs', num: '04' },
      { id: 'selection', label: '05 최종 선정', icon: '05', path: '/selection', num: '05' },
    ]
  },
  {
    title: '3. 사후 관리 (Settlement)',
    items: [
      { id: 'settlement', label: '06 사후 정산·종료', icon: '06', path: '/settlement', num: '06' },
    ]
  },
  {
    title: '지능형 문서함 & 설정',
    items: [
      { id: 'search', label: '문서 대조 검색 (NotebookLM)', icon: '🔍', path: '/search', num: '' },
      { id: 'documents', label: '전체 문서 보관함', icon: '📁', path: '/documents', num: '' },
      { id: 'settings', label: '시스템 설정·감사', icon: '⚙', path: '/settings', num: '' },
    ]
  }
];

const NAV_ITEMS = NAV_GROUPS.flatMap(g => g.items);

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

  // 그룹형 네비게이션 HTML 생성
  const navHtml = NAV_GROUPS.map((group, gIdx) => {
    const itemsHtml = group.items.map(item => {
      const isActive = item.id === activeId ? 'active' : '';
      const badge = item.num ? `<span class="step-num">${item.num}</span>` : `<span style="opacity:0.7; font-size:13px; margin-right:4px;">${item.icon}</span>`;
      const targetUrl = `${item.path}?p=${encodeURIComponent(state.p)}`;
      return `
        <a href="${targetUrl}" class="${isActive}" data-page="${item.id}" style="
          display: flex; align-items: center; gap: 8px; text-decoration: none;
          color: ${item.id === activeId ? '#7ef5d4' : '#a8bfbd'};
          background: ${item.id === activeId ? '#1e5359' : 'transparent'};
          padding: 7px 11px; font-size: 13px; font-weight: ${item.id === activeId ? '700' : '500'};
          border-radius: 6px; transition: all 0.15s; margin-bottom: 2px;
        ">
          ${badge}
          <span>${esc(item.label)}</span>
        </a>
      `;
    }).join('');

    return `
      <div style="margin-bottom: 12px;">
        <div style="font-size: 10px; font-weight: 700; color: #648791; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 8px 3px 8px; margin-bottom: 2px;">
          ${esc(group.title)}
        </div>
        ${itemsHtml}
      </div>
    `;
  }).join('');

  aside.innerHTML = `
    <a href="/dashboard?p=${encodeURIComponent(state.p)}" class="brand" style="text-decoration:none;">
      <b>V</b>
      <div>
        ventureops
        <small>ENTERPRISE LOCAL AI</small>
      </div>
    </a>

    <div style="margin-bottom: 20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
        <span class="overline">사업 선택 (메인 · 서브)</span>
        ${current ? `<button type="button" id="layoutEditProjectBtn" style="background:none; border:none; color:var(--accent); font-size:11px; cursor:pointer; padding:0;">✎ 사업 수정</button>` : ''}
      </div>
      
      <select id="layoutProjectSelect" style="margin: 0 0 10px 0; background: var(--navy-light); border: 1px solid #335965; color: white; padding: 9px; border-radius: 8px; width: 100%; font-size: 13px;">
        ${selectOptionsHtml}
      </select>

      <div style="display: flex; gap: 6px;">
        <button type="button" id="layoutNewMainProjBtn" class="outline" style="flex: 1; padding: 7px 4px; font-size: 11px;">+ 메인 사업</button>
        <button type="button" id="layoutNewSubProjBtn" class="outline" style="flex: 1; padding: 7px 4px; font-size: 11px;">+ 서브 트랙</button>
      </div>
    </div>

    <div class="overline" style="margin-bottom: 8px;">LIFECYCLE PIPELINE</div>
    <nav style="display: flex; flex-direction: column; gap: 4px;">
      ${navHtml}
    </nav>

    <div class="sidebar-bottom">
      <div><span class="dot"></span>시스템 정상 운영중</div>
      <p>온프레미스 망분리 모드<br>모든 파일과 DB는 로컬 PC에서 안전하게 처리됩니다.</p>
      <div style="display: flex; align-items: center;">
        <span class="avatar">운영</span>
        <span>사업관리 전담팀</span>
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
