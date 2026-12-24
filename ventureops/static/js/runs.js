/**
 * ventureops/static/js/runs.js
 * 04 서류대조 종합 워크스페이스
 * 
 * [2대 통합 뷰]
 * 1. 📑 1단계: 신청 서류 접수 및 대조 매트릭스 (신청자별 접수 서류 등록, 관리, 필수서류 완비 여부 대조 및 일괄 AI 검토)
 * 2. 🔍 2단계: 사실 확인 및 원문 대조 (NotebookLM 3-Pane Fact Sheet + 원본 서류 뷰어 + 100% 원문 AI 서기)
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('runs');
  renderRunsWorkspace();
});

let currentRunsTab = 'intake'; // 'intake' (접수 매트릭스) 또는 '3pane' (사실확인)
let activeDocId = null;
let activeChunkId = null;
let currentDocChunks = [];
let runsDocViewMode = 'paper'; // 'paper' (연속 문서 뷰) 또는 'chunk' (청크 분할 뷰)

/**
 * 서류대조 메인 워크스페이스 렌더러
 */
async function renderRunsWorkspace() {
  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const runs = (d.runs || []).filter(r => r && !r.restricted);
  const docs = (d.documents || []).filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const urlParams = new URLSearchParams(window.location.search);
  const targetRunId = urlParams.get('runId');
  const targetApplicant = urlParams.get('applicant');
  const tabParam = urlParams.get('tab');

  // 유효한 신청자 목록 (서류 등록 신청자 + 검토 run의 유효 applicant) 고유화
  const validApplicants = [...new Set([
    ...applicants,
    ...runs.map(r => r.applicant).filter(Boolean)
  ])].sort();

  // 각 신청자별 최신 유효 run 및 전체 검토 이력 매핑
  const applicantRunMap = {};
  validApplicants.forEach(app => {
    const appRuns = runs.filter(r => r.applicant === app);
    appRuns.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    applicantRunMap[app] = {
      latestRun: appRuns[0] || null,
      allRuns: appRuns
    };
  });

  // 탭 상태 결정: URL 파라미터 우선 -> runId/applicant가 있으면 3pane -> 검토 내역이 있으면 3pane, 없으면 intake
  if (tabParam === 'intake' || tabParam === 'matrix') {
    currentRunsTab = 'intake';
  } else if (tabParam === '3pane' || tabParam === 'grounding' || targetRunId || targetApplicant) {
    currentRunsTab = '3pane';
  } else {
    currentRunsTab = runs.length > 0 ? '3pane' : 'intake';
  }

  // 선택된 신청자 및 검토 run 결정
  let selectedApplicant = targetApplicant;
  let selectedRun = null;

  if (targetRunId) {
    selectedRun = runs.find(x => x.id === targetRunId && x.applicant);
    if (selectedRun) selectedApplicant = selectedRun.applicant;
  }

  if (!selectedApplicant && validApplicants.length > 0) {
    selectedApplicant = validApplicants[0];
  }

  if (selectedApplicant && !selectedRun) {
    selectedRun = applicantRunMap[selectedApplicant]?.latestRun || null;
  }

  if (!selectedRun && runs.length > 0) {
    selectedRun = runs.find(r => r.applicant) || runs[0];
    if (selectedRun?.applicant) selectedApplicant = selectedRun.applicant;
  }

  state.selectedRun = selectedRun ? selectedRun.id : null;
  state.selectedApplicant = selectedApplicant || null;

  // 현재 검토/신청자에 포함된 문서들
  const allDocs = (d.documents || []).filter(x => x.allowed);
  const applicantDocs = selectedApplicant 
    ? allDocs.filter(x => x.applicant === selectedApplicant || !x.applicant)
    : (selectedRun ? allDocs.filter(x => x.applicant === selectedRun.applicant || !x.applicant) : allDocs);

  if (!activeDocId && applicantDocs.length > 0) {
    activeDocId = applicantDocs[0].id;
  }

  // 상단 2단 탭 바 HTML
  const unreviewedApplicants = applicants.filter(app => !(runs || []).some(r => r.applicant === app && r.status !== 'failed'));
  const workspaceTabsHtml = `
    <div style="background: #ffffff; border: 1px solid var(--border); border-radius: 8px; padding: 6px 12px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
      <div class="row" style="justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div class="row" style="gap: 6px;">
          <button type="button" id="tabSwitchIntakeBtn" class="${currentRunsTab === 'intake' ? 'primary' : 'ghost'}" style="
            padding: 8px 14px; font-size: 13px; font-weight: 700; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;
            ${currentRunsTab === 'intake' ? 'background: #0d9488; border-color: #0d9488; color: #fff;' : 'border: 1px solid var(--border); color: #475569;'}
          ">
            <span>📑</span> 1단계: 신청 서류 접수 및 대조 매트릭스
            <span class="badge" style="background: ${currentRunsTab === 'intake' ? 'rgba(255,255,255,0.25)' : '#e2e8f0'}; color: ${currentRunsTab === 'intake' ? '#fff' : '#475569'}; font-size: 11px; margin-left: 2px;">
              ${applicants.length}명 접수
            </span>
          </button>

          <button type="button" id="tabSwitch3PaneBtn" class="${currentRunsTab === '3pane' ? 'primary' : 'ghost'}" style="
            padding: 8px 14px; font-size: 13px; font-weight: 700; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;
            ${currentRunsTab === '3pane' ? 'background: #0d9488; border-color: #0d9488; color: #fff;' : 'border: 1px solid var(--border); color: #475569;'}
          ">
            <span>🔍</span> 2단계: 사실 확인 및 원문 대조 (NotebookLM 3-Pane)
            <span class="badge" style="background: ${currentRunsTab === '3pane' ? 'rgba(255,255,255,0.25)' : '#e2e8f0'}; color: ${currentRunsTab === '3pane' ? '#fff' : '#475569'}; font-size: 11px; margin-left: 2px;">
              ${runs.length}건 검토
            </span>
          </button>
        </div>

        <div class="row" style="gap: 8px;">
          <button type="button" class="primary" id="globalUploadDocBtn" style="padding: 7px 14px; font-size: 13px; display: inline-flex; align-items: center; gap: 6px;">
            <span>＋</span> 신청 서류 등록
          </button>
        </div>
      </div>
    </div>
  `;

  // 1단계: 접수 및 대조 매트릭스 화면 렌더링
  if (currentRunsTab === 'intake') {
    main.innerHTML = `
      ${title(
        'DOCUMENT INTAKE & COMPLIANCE MATRIX',
        '📋 신청 서류 접수 및 필수요건 대조 현황',
        '신청자별 제출 서류를 확인·등록하고, <b>AI 검토를 실행</b>하여 필수 서류 충족 여부와 지원 자격을 자동으로 판정·대조합니다.',
        `<div class="row" style="gap: 8px; flex-wrap: wrap;">
          <button type="button" class="primary" id="openUploadApplicantBtn">＋ 신청 서류 등록</button>
          ${unreviewedApplicants.length > 0 ? `
            <button type="button" class="primary" id="batchRunAIBtn" style="background: var(--teal); border-color: var(--teal);">
              ⚡ 미검토 신청자 일괄 AI 검토 (${unreviewedApplicants.length}건)
            </button>
          ` : ''}
          <button type="button" class="outline" id="goto3PaneHeaderBtn">2단계 원문 대조(3-Pane)로 ↗</button>
        </div>`
      )}

      ${workspaceTabsHtml}

      <div class="card">
        <div class="card-head" style="align-items: flex-start; gap: 12px; flex-wrap: wrap;">
          <div>
            <h2>신청자별 접수 및 필수요건 대조 매트릭스</h2>
            <p class="muted" style="margin: 4px 0 0 0; font-size: 13px;">
              <b>서류 접수 절차:</b> 서류를 등록한 후 <b>[⚡ AI 검토 실행]</b>을 클릭하면 AI가 서류 원문을 분석하여 <b>필수서류 충족 여부</b>와 지원 자격을 자동 판정합니다. 검토 완료 건은 <b>[🔍 원문 대조]</b>를 눌러 100% 원문 근거를 확인할 수 있습니다.
            </p>
          </div>
          <div class="row" style="gap: 8px;">
            <button type="button" class="ghost" id="refreshMatrixBtn" title="새로고침" style="border: 1px solid var(--border); padding: 7px 12px; font-size: 13px;">🔄 새로고침</button>
            <button type="button" class="primary" id="openUploadApplicantBtn2">＋ 새 신청자 서류 접수</button>
          </div>
        </div>

        <div id="applicantMatrixContainer" style="margin-top: 16px;">
          ${renderApplicantMatrix(d)}
        </div>
      </div>
    `;

    // 탭 이벤트 바인딩
    bindCommonTabEvents();

    // 1단계 전용 이벤트 바인딩
    $('#openUploadApplicantBtn')?.addEventListener('click', () => openUploadDocModal(true));
    $('#openUploadApplicantBtn2')?.addEventListener('click', () => openUploadDocModal(true));
    $('#openUploadApplicantModalBtn')?.addEventListener('click', () => openUploadDocModal(true));
    $('#goto3PaneHeaderBtn')?.addEventListener('click', () => switchRunsTab('3pane'));

    $('#refreshMatrixBtn')?.addEventListener('click', async () => {
      toast('접수 현황을 갱신합니다...');
      state.data = await get(`/api/projects/${state.p}/overview`);
      renderRunsWorkspace();
    });

    $('#batchRunAIBtn')?.addEventListener('click', () => {
      openBatchAIReviewModal(unreviewedApplicants);
    });

    // 테이블 내 버튼 이벤트 위임 (서류 추가/삭제, 참여자 관리/삭제, AI 검토 실행, 원문 대조 점프)
    const container = $('#applicantMatrixContainer');
    if (container) {
      container.addEventListener('click', async (e) => {
        // 1) 개별 서류 삭제 (✕ 버튼)
        const delDocBtn = e.target.closest('.btn-delete-single-doc');
        if (delDocBtn) {
          e.stopPropagation();
          const docId = delDocBtn.getAttribute('data-doc-id');
          const docName = delDocBtn.getAttribute('data-doc-name');
          deleteDocumentConfirm(docId, docName, async () => {
            state.data = await get(`/api/projects/${state.p}/overview`);
            renderRunsWorkspace();
          });
          return;
        }

        // 2) 참여자 및 제출 서류 전체 삭제 (🗑️ 삭제 버튼)
        const delAppBtn = e.target.closest('.btn-delete-applicant');
        if (delAppBtn) {
          e.stopPropagation();
          const app = delAppBtn.getAttribute('data-applicant');
          deleteApplicantConfirm(app, async () => {
            state.data = await get(`/api/projects/${state.p}/overview`);
            renderRunsWorkspace();
          });
          return;
        }

        // 3) 참여자 서류 목록 관리 팝업 (📁 서류 관리)
        const manageBtn = e.target.closest('.btn-manage-docs');
        if (manageBtn) {
          e.stopPropagation();
          const app = manageBtn.getAttribute('data-applicant');
          openApplicantDocsModal(app, async () => {
            state.data = await get(`/api/projects/${state.p}/overview`);
            renderRunsWorkspace();
          });
          return;
        }

        // 4) 서류 추가
        const addBtn = e.target.closest('.btn-add-doc');
        if (addBtn) {
          const app = addBtn.getAttribute('data-applicant');
          openAddDocModal(app);
          return;
        }

        // 5) AI 검토 실행
        const runBtn = e.target.closest('.btn-run-ai');
        if (runBtn) {
          const app = runBtn.getAttribute('data-applicant');
          openAIReviewModal(app);
          return;
        }

        // 6) 원문 대조 이동
        const viewBtn = e.target.closest('a[href*="/runs"]');
        if (viewBtn) {
          e.preventDefault();
          const href = viewBtn.getAttribute('href');
          const runIdMatch = href.match(/runId=([^&]+)/);
          const rId = runIdMatch ? decodeURIComponent(runIdMatch[1]) : null;
          switchRunsTab('3pane', rId);
          return;
        }
      });
    }
    return;
  }

  // 2단계: NotebookLM 3-Pane 사실 확인 화면 렌더링
  main.innerHTML = `
    ${title(
      'DOCUMENT GROUNDING WORKBENCH',
      '📋 서류대조 및 사실 확인 (NotebookLM 3-Pane)',
      '제출 서류 원문에서 발췌한 사실 기록부(Fact Sheet)를 대조하고, <b>100% 원문 근거와 대화형 AI 서기</b>를 활용해 사실관계를 확인합니다.',
      `<div class="row" style="gap: 8px; flex-wrap: wrap;">
        <button type="button" class="primary" id="openUploadDocBtn3" style="background: var(--teal); border-color: var(--teal);">＋ 신청 서류 등록</button>
        <button type="button" class="primary" id="openNewRunBtn">＋ 새 AI 검토 실행</button>
        <button type="button" class="ghost" id="backToIntakeBtn" style="border: 1px solid var(--border);">📑 서류 접수 매트릭스로</button>
      </div>`
    )}

    ${workspaceTabsHtml}

    <!-- 상단 신청자/작업 선택 바 -->
    <div class="card" style="padding: 12px 18px; margin-bottom: 14px; background: #f8fafc;">
      <div class="row" style="justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
        <div class="row" style="gap: 10px; align-items: center; flex-wrap: wrap;">
          <strong style="font-size: 13px; color: var(--navy); white-space: nowrap;">검토 대상 신청자:</strong>
          <select id="runSelector" style="padding: 6px 12px; font-weight: 600; border-radius: 6px; border: 1px solid var(--border);">
            ${validApplicants.length > 0 ? validApplicants.map(app => {
              const info = applicantRunMap[app];
              const r = info?.latestRun;
              const isSelected = (selectedApplicant === app);
              if (r) {
                const statusLabel = r.status === 'approved' ? '승인' : r.status === 'rejected' ? '반려' : '대조 대기';
                const countBadge = info.allRuns.length > 1 ? ` · 이력 ${info.allRuns.length}회` : '';
                return `
                  <option value="${r.id}" ${isSelected ? 'selected' : ''} data-applicant="${esc(app)}">
                    [${statusLabel}] ${esc(app)} (${r.mode || 'B1'}${countBadge})
                  </option>
                `;
              } else {
                return `
                  <option value="__no_run__:${esc(app)}" ${isSelected ? 'selected' : ''} data-applicant="${esc(app)}">
                    [미검토] ${esc(app)} (검토 필요)
                  </option>
                `;
              }
            }).join('') : '<option value="">접수된 신청자 없음</option>'}
          </select>

          ${(selectedApplicant && applicantRunMap[selectedApplicant]?.allRuns.length > 1) ? `
            <div class="row" style="gap: 4px; align-items: center;">
              <span class="muted" style="font-size: 12px; white-space: nowrap;">차수:</span>
              <select id="runHistorySelector" style="padding: 4px 8px; font-size: 12px; border-radius: 5px; border: 1px solid var(--border); background: #ffffff;">
                ${applicantRunMap[selectedApplicant].allRuns.map((hr, idx) => `
                  <option value="${hr.id}" ${hr.id === selectedRun?.id ? 'selected' : ''}>
                    ${idx === 0 ? '★ 최신 회차' : `${applicantRunMap[selectedApplicant].allRuns.length - idx}차 검토`} (${new Date(hr.created_at).toLocaleDateString('ko-KR', {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit'})})
                  </option>
                `).join('')}
              </select>
            </div>
          ` : ''}
        </div>

        <div class="row" style="gap: 8px;">
          ${selectedRun ? `
            <button type="button" id="openOnePagerBtn" class="primary" style="background: var(--teal); border-color: var(--teal); padding: 6px 14px; font-size: 13px;">
              📄 심사용 1페이지 요약표(One-Pager) 출력
            </button>
          ` : ''}
          ${selectedApplicant ? `
            <button type="button" id="deleteCurrentApplicantRunsBtn" class="ghost" style="border: 1px solid #fca5a5; color: #dc2626; padding: 6px 12px; font-size: 13px;" title="현재 신청자('${esc(selectedApplicant)}') 서류 및 검토 삭제">
              🗑️ 신청자 삭제
            </button>
          ` : ''}
          <button type="button" class="ghost" id="openNewRunBtn2" style="border: 1px solid var(--border); padding: 6px 12px; font-size: 13px;">
            ＋ 새 서류 검토
          </button>
        </div>
      </div>
    </div>

    <!-- NotebookLM 3-Pane 레이아웃 -->
    <div class="notebook-workspace">
      <!-- 좌측: Sources & 원문 뷰어 (320px) -->
      <div class="notebook-pane">
        <div class="notebook-pane-head">
          <div class="row" style="justify-content: space-between; align-items: center;">
            <strong style="font-size: 13px;">📑 원본 서류 뷰어</strong>
            <div class="row" style="gap: 4px;">
              <button type="button" id="toggleRunsPaperViewBtn" class="ghost" style="padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; ${runsDocViewMode === 'paper' ? 'background: #e0f2fe; color: #0369a1; font-weight: 700;' : ''}" title="원문 문맥을 끊김 없이 연속된 문서 형태로 열람">
                📄 연속 문서
              </button>
              <button type="button" id="toggleRunsChunkViewBtn" class="ghost" style="padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; ${runsDocViewMode === 'chunk' ? 'background: #e0f2fe; color: #0369a1; font-weight: 700;' : ''}" title="개별 인용구 청크 타일 목록으로 열람">
                📑 청크 분할
              </button>
            </div>
          </div>
          <p class="muted" style="margin: 4px 0 0 0; font-size: 11px;">출처 각주를 누르면 해당 원문 위치로 스크롤 점프 & 하이라이트됩니다.</p>
        </div>

        <!-- 서류 탭 목록 -->
        <div style="max-height: 120px; overflow-y: auto; margin-bottom: 10px;">
          ${applicantDocs.map(doc => `
            <div style="display: flex; align-items: center; gap: 4px; margin-bottom: 4px;">
              <button type="button" class="doc-tab-btn ${doc.id === activeDocId ? 'active' : ''}" data-doc-id="${doc.id}" style="flex: 1; text-align: left; margin: 0;">
                <div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  ${doc.applicant ? '👤' : '🏛️'} ${esc(doc.category)}: ${esc(doc.name)}
                </div>
                <small class="muted" style="font-size: 10px;">v${doc.version} · ${doc.applicant || '공통 문서'}</small>
              </button>
              <button type="button" class="ghost btn-pane-del-doc" data-doc-id="${doc.id}" data-doc-name="${esc(doc.name)}" title="이 서류('${esc(doc.name)}') 삭제" style="padding: 4px 7px; color: #dc2626; border: 1px solid #fca5a5; font-size: 11px; height: 100%;">✕</button>
            </div>
          `).join('') || '<p class="muted" style="font-size:12px;">등록된 문서가 없습니다.</p>'}
        </div>

        <!-- 선택된 문서 청크 본문 뷰어 -->
        <div class="notebook-pane-body" id="documentViewerBody">
          <div style="text-align: center; padding: 20px;" class="muted">문서 내용을 불러오는 중...</div>
        </div>
      </div>

      <!-- 중앙: 사실 기록부 (Fact Sheet) & 필수서류 대조 & 승인 (1fr) -->
      <div class="notebook-pane" style="overflow-y: auto;">
        <div class="notebook-pane-head">
          <div class="row" style="justify-content: space-between; align-items: center;">
            <strong style="font-size: 14px;">📝 사실 기록부 (Fact Sheet)</strong>
            ${selectedRun ? badge(statusMap[selectedRun.status] || selectedRun.status, selectedRun.status === 'approved' ? 'good' : selectedRun.status === 'rejected' ? 'bad' : 'warn') : ''}
          </div>
          <p class="muted" style="margin: 4px 0 0 0; font-size: 12px;">
            AI가 서류 원문에서 독해·발췌한 팩트입니다. <b>[📍 원문]</b> 버튼을 누르면 좌측 원본 뷰어로 즉시 이동합니다.
          </p>
        </div>

        <div class="notebook-pane-body">
          ${selectedRun ? renderNotebookFactSheet(selectedRun) : `
            <div style="text-align: center; padding: 48px 24px; background: #fafafa; border-radius: 12px; border: 2px dashed #cbd5e1; margin-top: 20px;">
              <span style="font-size: 40px; display: block; margin-bottom: 12px;">📑</span>
              <h3 style="font-size: 16px; color: var(--navy); margin-bottom: 8px;">
                ${selectedApplicant ? `'${esc(selectedApplicant)}' 신청자의 AI 검토 결과가 없습니다.` : '선택된 검토 작업이 없습니다.'}
              </h3>
              <p class="muted" style="font-size: 13px; max-width: 460px; margin: 0 auto 20px auto; line-height: 1.5;">
                ${selectedApplicant ? '등록된 서류를 바탕으로 필수 서류 완비 여부와 지원 자격을 AI로 대조·판정하세요.' : '신청 서류를 먼저 등록한 후 AI 검토를 실행해 주세요.'}
              </p>
              <div class="row" style="justify-content: center; gap: 10px;">
                ${selectedApplicant ? `
                  <button type="button" class="primary btn-trigger-applicant-run" data-applicant="${esc(selectedApplicant)}" style="padding: 9px 18px; font-size: 13px; background: var(--teal); border-color: var(--teal);">⚡ 지금 AI 검토 실행</button>
                ` : `
                  <button type="button" class="primary" id="emptyPaneUploadBtn" style="padding: 9px 18px; font-size: 13px;">＋ 신청 서류 등록하기</button>
                `}
                <button type="button" class="ghost" id="emptyPaneGotoIntakeBtn" style="border: 1px solid var(--border); padding: 9px 18px; font-size: 13px;">📑 서류 접수 매트릭스로 이동</button>
              </div>
            </div>
          `}
        </div>
      </div>

      <!-- 우측: 100% 원문 출처 기반 AI 서기 대화 (340px) -->
      <div class="notebook-pane">
        <div class="notebook-pane-head">
          <div class="row" style="justify-content: space-between; align-items: center;">
            <strong style="font-size: 13px;">🤖 공고·서류 전담 AI 실무 서기</strong>
            <span class="badge good" style="font-size: 10px;">100% 원문 근거</span>
          </div>
          <p class="muted" style="margin: 4px 0 0 0; font-size: 11px;">서류 원문에 기반하여 질문에 답변하고 각주를 제공합니다.</p>
        </div>

        <!-- 추천 질문 칩 -->
        <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 10px;">
          <button type="button" class="ghost quick-query-chip" style="font-size: 11px; padding: 2px 7px; border: 1px solid var(--border); border-radius: 12px;">#총사업비 및 자부담</button>
          <button type="button" class="ghost quick-query-chip" style="font-size: 11px; padding: 2px 7px; border: 1px solid var(--border); border-radius: 12px;">#대표자 전공·경력</button>
          <button type="button" class="ghost quick-query-chip" style="font-size: 11px; padding: 2px 7px; border: 1px solid var(--border); border-radius: 12px;">#사업 핵심 아이템</button>
          <button type="button" class="ghost quick-query-chip" style="font-size: 11px; padding: 2px 7px; border: 1px solid var(--border); border-radius: 12px;">#필수서류 충족 여부</button>
        </div>

        <!-- 대화 내역 -->
        <div class="notebook-pane-body" id="chatMessagesArea" style="background: #fafafa; border-radius: 8px; padding: 10px; border: 1px solid #e2e8f0;">
          <div class="chat-msg agent">
            <b>🤖 AI 실무 서기:</b><br>
            안녕하세요! 등록된 공고 규정과 <b>${esc(selectedRun?.applicant || '신청자')}</b>의 제출 서류를 정밀 독해하고 있습니다. 궁금하신 내용을 질문하시면 원문 출처와 함께 답변해 드립니다.
          </div>
        </div>

        <!-- 질문 입력창 -->
        <form id="askCopilotForm" style="display: flex; gap: 6px; margin-top: 10px;">
          <input id="copilotQueryInput" placeholder="서류 내용에 대해 질문하세요..." style="flex: 1; padding: 8px 10px; font-size: 12px; border-radius: 6px; border: 1px solid var(--border);">
          <button type="submit" id="sendCopilotBtn" class="primary" style="padding: 8px 12px; font-size: 12px; white-space: nowrap;">전송</button>
        </form>
      </div>
    </div>
  `;

  // 탭 이벤트 바인딩
  bindCommonTabEvents();

  // 3단계 전용 이벤트 바인딩
  $('#openUploadDocBtn3')?.addEventListener('click', () => openUploadDocModal(true));
  $('#backToIntakeBtn')?.addEventListener('click', () => switchRunsTab('intake'));
  $('#emptyPaneUploadBtn')?.addEventListener('click', () => openUploadDocModal(true));
  $('#emptyPaneGotoIntakeBtn')?.addEventListener('click', () => switchRunsTab('intake'));

  $('#runSelector')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val.startsWith('__no_run__:')) {
      const app = val.replace('__no_run__:', '');
      switchRunsTab('3pane', null, app);
    } else {
      const opt = e.target.selectedOptions?.[0];
      const app = opt?.getAttribute('data-applicant');
      switchRunsTab('3pane', val, app);
    }
  });

  $('#runHistorySelector')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val) switchRunsTab('3pane', val, selectedApplicant);
  });

  document.querySelectorAll('.btn-trigger-applicant-run').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const app = e.currentTarget.getAttribute('data-applicant');
      if (app) openAIReviewModal(app);
    });
  });

  $('#deleteCurrentApplicantRunsBtn')?.addEventListener('click', () => {
    const app = selectedApplicant || selectedRun?.applicant;
    if (!app) return;
    deleteApplicantConfirm(app, async () => {
      state.data = await get(`/api/projects/${state.p}/overview`);
      switchRunsTab('intake');
    });
  });

  $('#openNewRunBtn')?.addEventListener('click', () => openNewRunModal(selectedApplicant || targetApplicant || ''));
  $('#openNewRunBtn2')?.addEventListener('click', () => openNewRunModal(selectedApplicant || targetApplicant || ''));

  $('#openOnePagerBtn')?.addEventListener('click', () => {
    if (selectedRun) openOnePagerModal(selectedRun);
  });

  // 뷰어 모드 토글
  $('#toggleRunsPaperViewBtn')?.addEventListener('click', () => {
    runsDocViewMode = 'paper';
    $('#toggleRunsPaperViewBtn').style.cssText = 'padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; background: #e0f2fe; color: #0369a1; font-weight: 700;';
    $('#toggleRunsChunkViewBtn').style.cssText = 'padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; background: #fff; color: inherit;';
    if (activeDocId) loadDocumentChunks(activeDocId);
  });
  $('#toggleRunsChunkViewBtn')?.addEventListener('click', () => {
    runsDocViewMode = 'chunk';
    $('#toggleRunsChunkViewBtn').style.cssText = 'padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; background: #e0f2fe; color: #0369a1; font-weight: 700;';
    $('#toggleRunsPaperViewBtn').style.cssText = 'padding: 2px 6px; font-size: 11px; border: 1px solid var(--border); border-radius: 4px; background: #fff; color: inherit;';
    if (activeDocId) loadDocumentChunks(activeDocId);
  });

  // 3-Pane 상단 신청자 삭제 버튼
  $('#deleteCurrentApplicantRunsBtn')?.addEventListener('click', () => {
    if (!selectedRun?.applicant) return;
    deleteApplicantConfirm(selectedRun.applicant, async () => {
      state.data = await get(`/api/projects/${state.p}/overview`);
      switchRunsTab('intake');
    });
  });

  // 3-Pane 좌측 개별 서류 삭제 버튼
  document.querySelectorAll('.btn-pane-del-doc').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const docId = btn.getAttribute('data-doc-id');
      const docName = btn.getAttribute('data-doc-name');
      deleteDocumentConfirm(docId, docName, async () => {
        state.data = await get(`/api/projects/${state.p}/overview`);
        renderRunsWorkspace();
      });
    });
  });

  // 서류 탭 클릭
  document.querySelectorAll('.doc-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeDocId = btn.getAttribute('data-doc-id');
      document.querySelectorAll('.doc-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadDocumentChunks(activeDocId);
    });
  });

  // 추천 질문 칩 클릭
  document.querySelectorAll('.quick-query-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const q = chip.textContent.replace('#', '').trim();
      const input = $('#copilotQueryInput');
      if (input) {
        input.value = q;
        $('#askCopilotForm')?.dispatchEvent(new Event('submit'));
      }
    });
  });

  // AI 코파일럿 질문 폼
  $('#askCopilotForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#copilotQueryInput');
    const query = input.value.trim();
    if (!query) return;

    input.value = '';
    appendChatMessage('user', query);

    const btn = $('#sendCopilotBtn');
    btn.disabled = true;

    try {
      const res = await post(`/api/projects/${state.p}/ask`, {
        query: query,
        applicant: selectedRun?.applicant || null,
        doc_id: activeDocId || null
      });

      appendAgentMessage(res.answer, res.sources || []);
    } catch (err) {
      appendChatMessage('agent', `⚠️ 답변 생성 실패: ${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  });

  // 초기 활성 문서 로드
  if (activeDocId) {
    loadDocumentChunks(activeDocId);
  }

  // 결정 폼 제출
  const decisionForm = $('#decisionForm');
  if (decisionForm) {
    decisionForm.onsubmit = async (e) => {
      e.preventDefault();
      const runId = decisionForm.dataset.id;
      const clickedAction = e.submitter?.value || 'approve';
      const fd = new FormData(decisionForm);

      const values = {};
      selectedRun?.result?.fields?.forEach((f, i) => {
        values[f.name] = fd.get(`field_${i}`) || '';
      });

      const payload = {
        action: clickedAction,
        actor: fd.get('actor')?.trim() || '사업관리자',
        reason: fd.get('reason')?.trim() || '',
        values: values
      };

      try {
        await post(`/api/projects/${state.p}/runs/${runId}/decision`, payload);
        toast(`서류 검토 결과가 '${clickedAction === 'approve' ? '승인' : '반려'}' 처리되었습니다.`);
        state.data = await get(`/api/projects/${state.p}/overview`);
        renderRunsWorkspace();
      } catch (err) {
        alert(err.message || '결정 처리에 실패했습니다.');
      }
    };
  }
}

/**
 * 공통 탭 스위처 이벤트 바인딩
 */
function bindCommonTabEvents() {
  $('#tabSwitchIntakeBtn')?.addEventListener('click', () => switchRunsTab('intake'));
  $('#tabSwitch3PaneBtn')?.addEventListener('click', () => switchRunsTab('3pane'));
  $('#globalUploadDocBtn')?.addEventListener('click', () => openUploadDocModal(true));
}

/**
 * 탭 전환 함수 (부드러운 화면 전환 및 URL 동기화)
 */
function switchRunsTab(targetTab, runId = null, applicant = null) {
  currentRunsTab = targetTab;
  const currentParams = new URLSearchParams(window.location.search);
  currentParams.set('tab', targetTab);
  if (runId) {
    currentParams.set('runId', runId);
  } else {
    currentParams.delete('runId');
  }
  if (applicant) {
    currentParams.set('applicant', applicant);
  } else if (targetTab === 'intake') {
    currentParams.delete('applicant');
  }
  const newUrl = `${window.location.pathname}?${currentParams.toString()}`;
  window.history.pushState({}, '', newUrl);
  renderRunsWorkspace();
}
window.switchRunsTab = switchRunsTab;

/**
 * 특정 문서의 본문 불러오기 (연속 문서 뷰 & 청크 분할 뷰)
 */
async function loadDocumentChunks(docId, highlightChunkId = null) {
  const container = $('#documentViewerBody');
  if (!container) return;

  container.innerHTML = '<div style="text-align:center; padding:20px;" class="muted">문서 내용을 파싱하여 표시 중...</div>';

  try {
    const data = await get(`/api/projects/${state.p}/documents/${docId}/chunks`);
    currentDocChunks = data.chunks || [];

    if (!currentDocChunks.length) {
      container.innerHTML = '<div style="text-align:center; padding:20px;" class="muted">추출된 텍스트 본문이 없습니다.</div>';
      return;
    }

    if (runsDocViewMode === 'paper') {
      container.innerHTML = `
        <div class="paper-document-view" style="
          background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', sans-serif;
        ">
          <div style="border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 800; font-size: 13px; color: var(--navy);">${esc(data.document?.name || '문서')}</span>
            <span class="badge" style="font-size: 10px;">${esc(data.document?.category || '일반')}</span>
          </div>

          <div class="paper-body" style="font-size: 13px; line-height: 1.85; color: #1e293b;">
            ${currentDocChunks.map((chunk, idx) => `
              <div class="paper-paragraph highlight-chunk ${chunk.id === highlightChunkId ? 'active-chunk' : ''}" id="chunk-${chunk.id}" data-chunk-id="${chunk.id}" style="
                position: relative; padding: 6px 8px; margin-bottom: 8px; border-radius: 4px; transition: background 0.25s, box-shadow 0.25s; border-left: 3px solid transparent;
              ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                  <span class="paper-loc-badge" style="font-size: 10px; font-weight: 700; color: #64748b; background: #f1f5f9; padding: 1px 5px; border-radius: 3px;">
                    📍 ${esc(chunk.location || `p.${chunk.page || 1}`)}
                  </span>
                  <span style="font-size: 10px; color: #94a3b8;">#${idx + 1}</span>
                </div>
                <div style="white-space: pre-wrap; word-break: break-word;">${esc(chunk.quote)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      container.innerHTML = currentDocChunks.map((chunk, idx) => `
        <div class="highlight-chunk ${chunk.id === highlightChunkId ? 'active-chunk' : ''}" id="chunk-${chunk.id}" data-chunk-id="${chunk.id}" style="
          padding: 10px 12px; margin-bottom: 10px; border-radius: 6px; border: 1px solid #e2e8f0; background: #fff; transition: all 0.2s;
        ">
          <div class="row" style="justify-content: space-between; margin-bottom: 4px;">
            <small class="muted" style="font-weight: 600; color: var(--navy);">📍 ${esc(chunk.location || `p.${chunk.page || 1}`)}</small>
            <small class="muted" style="font-size: 11px;">구간 #${idx + 1}</small>
          </div>
          <div style="font-size: 12.5px; line-height: 1.65; color: #334155; white-space: pre-wrap;">${esc(chunk.quote)}</div>
        </div>
      `).join('');
    }

    if (highlightChunkId) {
      const targetElem = document.getElementById(`chunk-${highlightChunkId}`);
      if (targetElem) {
        targetElem.classList.add('active-chunk');
        targetElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  } catch (err) {
    container.innerHTML = `<div style="color:var(--bad); padding:16px;">문서를 불러오지 못했습니다: ${esc(err.message)}</div>`;
  }
}

/**
 * 인용구 클릭 시 해당 원문 위치로 스크롤 & 하이라이트 (1:1 점프)
 */
async function jumpToEvidence(evId) {
  if (!evId) return;

  try {
    const ctx = await get(`/api/projects/${state.p}/evidence/${evId}/context`);
    const docId = ctx.document?.id;

    if (docId && docId !== activeDocId) {
      activeDocId = docId;
      document.querySelectorAll('.doc-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-doc-id') === docId);
      });
      await loadDocumentChunks(docId, evId);
    } else {
      document.querySelectorAll('.highlight-chunk').forEach(c => c.classList.remove('active-chunk'));
      const target = document.getElementById(`chunk-${evId}`);
      if (target) {
        target.classList.add('active-chunk');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    toast(`원문 근거 위치(${ctx.current?.location || '문서'})로 이동했습니다.`);
  } catch (err) {
    console.error('jumpToEvidence failed', err);
  }
}
window.jumpToEvidence = jumpToEvidence;

/**
 * 중앙 Fact Sheet (사실 기록부) 렌더링
 */
function renderNotebookFactSheet(run) {
  const fields = run.result?.fields || [];
  const checks = run.result?.checks || [];
  const mathChecks = run.result?.math_checks || [];
  const dec = run.decision || {};
  const isDecided = run.status === 'approved' || run.status === 'rejected';

  return `
    <div class="stack" style="gap: 16px;">
      <!-- 1. 지원자 기본 사실 발췌 표 -->
      <div style="background: #ffffff; border: 1px solid var(--border); border-radius: 8px; padding: 14px;">
        <div class="row" style="justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <strong style="font-size: 13px; color: var(--navy);">1. 주요 사실 발췌 (Extracted Facts)</strong>
          <small class="muted">총 ${fields.length}개 항목 발췌됨</small>
        </div>

        <form id="decisionForm" data-id="${run.id}" class="stack" style="gap: 10px;">
          <div class="table-wrap">
            <table style="font-size: 12px;">
              <thead>
                <tr style="background: #f8fafc;">
                  <th style="width: 25%;">검토 항목</th>
                  <th style="width: 40%;">AI 발췌값 & 원문 근거</th>
                  <th style="width: 35%;">담당자 최종 확인값</th>
                </tr>
              </thead>
              <tbody>
                ${fields.map((f, i) => {
                  const evId = f.evidence_ids?.[0];
                  const savedVal = dec.values?.[f.name] ?? f.value ?? '';
                  return `
                    <tr>
                      <td>
                        <b>${esc(f.name)}</b>
                        <small class="muted" style="display:block; font-size:10px;">${f.source || '서류 독해'}</small>
                      </td>
                      <td>
                        <div style="font-weight: 600; color: #1e293b; margin-bottom: 4px;">
                          ${f.value ? esc(f.value) : '<span style="color:var(--bad);">미확인 (직접 입력 필요)</span>'}
                        </div>
                        ${evId ? `
                          <button type="button" class="cite-badge" onclick="jumpToEvidence('${evId}')">
                            📍 원문 근거 확인
                          </button>
                        ` : '<span class="muted" style="font-size:11px;">근거 없음</span>'}
                      </td>
                      <td>
                        <input name="field_${i}" value="${esc(savedVal)}" placeholder="확인값 입력" style="font-size: 12px; padding: 4px 8px; width: 100%; border: 1px solid var(--border); border-radius: 4px;">
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <!-- 2. 필수 서류 제출 여부 대조 -->
          <div style="margin-top: 10px; border-top: 1px solid var(--border); padding-top: 12px;">
            <strong style="font-size: 13px; color: var(--navy); display: block; margin-bottom: 8px;">2. 필수 서류 완비 판정</strong>
            <div class="table-wrap">
              <table style="font-size: 12px;">
                <thead>
                  <tr style="background: #f8fafc;">
                    <th>필수 서류명</th>
                    <th>제출 확인 상태</th>
                    <th>판정 근거 인용구</th>
                  </tr>
                </thead>
                <tbody>
                  ${checks.map(c => {
                    const evId = c.evidence_ids?.[0];
                    const isPassed = c.status === '제출 확인';
                    return `
                      <tr>
                        <td><b>${esc(c.name)}</b></td>
                        <td>
                          <span class="badge ${isPassed ? 'good' : 'bad'}" style="font-size: 11px;">
                            ${isPassed ? '✅ 완비' : '⚠️ 미비/누락'}
                          </span>
                        </td>
                        <td>
                          <div style="font-size: 11.5px; color: #475569; margin-bottom: 2px;">${esc(c.detail || '')}</div>
                          ${evId ? `
                            <button type="button" class="cite-badge" onclick="jumpToEvidence('${evId}')">
                              📍 해당 인용구 확인
                            </button>
                          ` : ''}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <!-- 3. 예산표 산술 대조 검증 -->
          ${mathChecks.length > 0 ? `
            <div style="margin-top: 10px; border-top: 1px solid var(--border); padding-top: 12px;">
              <strong style="font-size: 13px; color: var(--navy); display: block; margin-bottom: 8px;">3. 예산표 산술 정합성 검증</strong>
              <div style="display: flex; flex-direction: column; gap: 6px;">
                ${mathChecks.map(m => `
                  <div style="padding: 8px 10px; border-radius: 6px; background: ${m.valid ? '#f0fdf4' : '#fef2f2'}; border: 1px solid ${m.valid ? '#bbf7d0' : '#fecaca'}; font-size: 12px;">
                    <div style="display: flex; justify-content: space-between;">
                      <b>${esc(m.name)}</b>
                      <span class="badge ${m.valid ? 'good' : 'bad'}">${m.valid ? '일치' : '불일치/오류'}</span>
                    </div>
                    <div class="muted" style="font-size: 11px; margin-top: 2px;">${esc(m.details || '')}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <!-- 최종 심의 결정 액션 -->
          <div style="margin-top: 14px; padding: 12px; background: #f8fafc; border-radius: 6px; border: 1px solid var(--border);">
            <div class="row" style="gap: 12px; align-items: center; margin-bottom: 8px;">
              <label style="font-size: 12px; font-weight: 600; white-space: nowrap;">검토 확인자:
                <input name="actor" value="${esc(dec.actor || '사업관리자')}" style="padding: 4px 8px; font-size: 12px; border: 1px solid var(--border); border-radius: 4px; margin-left: 4px;">
              </label>
              <label style="font-size: 12px; font-weight: 600; flex: 1;">검토 의견:
                <input name="reason" value="${esc(dec.reason || '')}" placeholder="승인 또는 반려 사유 기록" style="padding: 4px 8px; font-size: 12px; width: 70%; border: 1px solid var(--border); border-radius: 4px; margin-left: 4px;">
              </label>
            </div>

            <div class="row" style="justify-content: flex-end; gap: 8px;">
              <button type="submit" name="action" value="reject" class="danger" style="padding: 6px 14px; font-size: 12px; border-radius: 4px;">
                반려 처리
              </button>
              <button type="submit" name="action" value="approve" class="primary" style="padding: 6px 16px; font-size: 12px; border-radius: 4px;">
                대조 확인 및 승인
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 1페이지 요약표 모달
 */
function openOnePagerModal(run) {
  const fields = run.result?.fields || [];
  const checks = run.result?.checks || [];
  const dec = run.decision || {};

  dialog(`
    <div style="max-width: 680px; font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', sans-serif;">
      <div style="border-bottom: 2px solid var(--navy); padding-bottom: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;">
        <h2 style="margin: 0; font-size: 16px; color: var(--navy);">[심사용 1-Pager] ${esc(run.applicant)} 서류 대조 보고서</h2>
        <span class="badge ${run.status === 'approved' ? 'good' : 'warn'}">${statusMap[run.status] || run.status}</span>
      </div>

      <div class="stack" style="gap: 12px; font-size: 12.5px;">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f8fafc; padding: 10px; border-radius: 6px;">
          <div><b>신청자:</b> ${esc(run.applicant)}</div>
          <div><b>검토 일시:</b> ${date(run.created_at)}</div>
          <div><b>검토 엔진:</b> ${esc(run.mode)} (v${run.criteria?.version || 1})</div>
          <div><b>최종 확인자:</b> ${esc(dec.actor || '미확인')}</div>
        </div>

        <strong style="color: var(--navy); margin-top: 6px;">■ 핵심 추출 정보</strong>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <tbody>
            ${fields.map(f => `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 6px; font-weight: 600; width: 35%; background: #f1f5f9;">${esc(f.name)}</td>
                <td style="padding: 6px;">${esc(dec.values?.[f.name] ?? f.value ?? '-')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <strong style="color: var(--navy); margin-top: 6px;">■ 필수서류 완비 여부</strong>
        <div class="row" style="gap: 6px; flex-wrap: wrap;">
          ${checks.map(c => `
            <span class="badge ${c.status === '제출 확인' ? 'good' : 'bad'}" style="font-size: 11px;">
              ${c.status === '제출 확인' ? '✅' : '❌'} ${esc(c.name)}
            </span>
          `).join('')}
        </div>

        ${dec.reason ? `
          <div style="background: #fdf2f8; border: 1px solid #fbcfe8; padding: 8px 10px; border-radius: 6px; margin-top: 8px;">
            <b>심사의견:</b> ${esc(dec.reason)}
          </div>
        ` : ''}
      </div>

      <div class="row" style="margin-top: 18px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        <button type="button" class="primary" onclick="window.print()">인쇄 / PDF 저장</button>
      </div>
    </div>
  `);
}

function appendChatMessage(sender, text) {
  const area = $('#chatMessagesArea');
  if (!area) return;

  const div = document.createElement('div');
  div.className = `chat-msg ${sender}`;
  div.innerHTML = sender === 'user' 
    ? `<b>👤 질문자:</b><br>${esc(text)}`
    : `<b>🤖 AI 실무 서기:</b><br>${esc(text)}`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function appendAgentMessage(text, sources = []) {
  const area = $('#chatMessagesArea');
  if (!area) return;

  const div = document.createElement('div');
  div.className = 'chat-msg agent';

  let formatted = esc(text);
  sources.forEach((s, idx) => {
    const mark = `[출처 ${idx + 1}]`;
    const btnHtml = `<button type="button" class="cite-badge" onclick="jumpToEvidence('${s.evidence_id}')">📍 ${esc(s.location || `출처${idx+1}`)}</button>`;
    formatted = formatted.split(mark).join(btnHtml);
  });

  div.innerHTML = `<b>🤖 AI 실무 서기:</b><br>${formatted}`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function selectRunItem(runId) {
  switchRunsTab('3pane', runId);
}

/**
 * 기본 검토 기준 자동 생성 및 승인 (기준 미등록 상태 방어)
 */
async function ensureDefaultCriteria() {
  if (state.data?.criteria?.length) return state.data.criteria[0];
  
  const commonDocs = (state.data?.documents || []).filter(x => !x.applicant && x.allowed).map(d => d.id);
  const defaultPayload = {
    documents: commonDocs,
    required: ['신청서', '사업계획서', '사업자등록증', '납세증명서'],
    fields: ['기업명', '대표자', '사업아이템', '총사업비'],
    actor: '시스템 (기본 승인)'
  };

  try {
    const res = await post(`/api/projects/${state.p}/criteria`, defaultPayload);
    state.data = await get(`/api/projects/${state.p}/overview`);
    toast('표준 검토 기준(v1)이 자동 승인되었습니다.');
    return res;
  } catch (err) {
    console.error('Failed to auto-create criteria:', err);
    return null;
  }
}

/**
 * 특정 신청자 식별자를 기본값으로 갖는 서류 업로드 모달
 */
function openAddDocModal(applicantName) {
  openUploadDocModal(true, applicantName);
}
window.openAddDocModal = openAddDocModal;

/**
 * 서류 업로드 모달 (단일/복수 지원자 서류 원스톱 업로드)
 */
function openUploadDocModal(isApplicant = true, defaultApplicant = '') {
  const currentProj = state.data?.project;
  const localFolderNote = currentProj?.local_folder ? `
    <div class="note" style="margin-top: 4px; font-size: 12px; background: #f0f7f5; border-color: var(--teal-light);">
      📁 <b>로컬 자동 보관 연계:</b> 업로드 원본 파일이 <code>${esc(currentProj.local_folder)}</code> 폴더에도 실시간 복사·저장됩니다.
    </div>
  ` : '';

  dialog(`
    <h2>${isApplicant ? (defaultApplicant ? `신청자 '${esc(defaultApplicant)}' 서류 추가` : '신청자 서류 등록') : '모집 공고 · 지침서 등록'}</h2>
    <form id="uploadDocForm" class="stack">
      <label class="upload" style="display:block; padding:20px; border:2px dashed var(--border); border-radius:8px; text-align:center; cursor:pointer; background: #fafafa;">
        <span style="font-size: 28px; display: block; margin-bottom: 4px;">📂</span>
        <b>로컬 파일 선택</b>
        <p class="muted" style="margin:4px 0 10px 0; font-size:12px;">PDF, DOCX, HWPX, XLSX, TXT 지원 (최대 20MB)</p>
        <input type="file" name="file" required accept=".pdf,.docx,.hwpx,.xlsx,.txt,.md,.hwp,.png,.jpg,.jpeg" style="margin:0 auto;">
      </label>
      ${localFolderNote}

      <div class="fields">
        <label>
          문서 종류 (필수 서류명 권장)
          <input name="category" required maxlength="100" placeholder="예: ${isApplicant ? '신청서, 사업계획서, 사업자등록증' : '모집 공고문, 사업 운영 지침'}" value="${isApplicant ? '사업계획서' : '모집 공고'}">
        </label>
        <label>
          신청자 식별자 ${isApplicant ? '<span style="color:var(--bad);">*</span>' : '(공통 문서는 공란)'}
          <input name="applicant" maxlength="100" placeholder="${isApplicant ? '예: APP-2026-001 (접수번호 권장)' : '사업 공통 문서는 비워둡니다'}" value="${esc(defaultApplicant)}" ${isApplicant ? 'required' : ''}>
        </label>
      </div>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitUploadDocBtn" class="primary">문서 등록 및 텍스트 추출</button>
      </div>
    </form>
  `);

  $('#uploadDocForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitUploadDocBtn');
    btn.disabled = true;
    btn.textContent = '업로드 및 파싱 처리 중...';
    const fd = new FormData(e.target);

    try {
      const res = await fetch(`/api/projects/${state.p}/documents`, {
        method: 'POST',
        headers: { 'X-VentureOps': 'local' },
        body: fd
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw Error(err.detail || '업로드 실패');
      }
      toast('서류가 성공적으로 등록 및 파싱되었습니다.');
      $('#modal').close();

      // 화면 리렌더링
      state.data = await get(`/api/projects/${state.p}/overview`);
      renderRunsWorkspace();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 등록 및 텍스트 추출';
      alert(err.message);
    }
  };
}
window.openUploadDocModal = openUploadDocModal;

/**
 * AI 검토 실행 모달 (단일 신청자)
 */
async function openAIReviewModal(applicantName) {
  let criteria = state.data?.criteria?.[0];
  if (!criteria) {
    criteria = await ensureDefaultCriteria();
  }

  const existingRun = (state.data?.runs || []).find(r => r.applicant === applicantName);
  let health = { ollama: false, models: [] };
  try {
    health = await get('/api/system/health');
  } catch (e) {}

  const healthModels = health.models || [];
  const hasOllama = health.ollama && healthModels.length > 0;

  dialog(`
    <h2>⚡ AI 서류 검토 실행: ${esc(applicantName)}</h2>
    <p class="muted" style="margin: 0 0 16px 0; font-size: 13px;">
      신청자가 제출한 서류 원문 텍스트를 인공지능이 분석하여 <b>필수서류 충족 여부</b>와 지원 자격 항목을 검증합니다.
    </p>

    <form id="executeAIReviewForm" class="stack">
      <input type="hidden" name="applicant" value="${esc(applicantName)}">

      <label>적용 검토 기준 버전
        <input readonly value="검토 기준 v${criteria?.version || 1} (필수 서류 ${criteria?.required?.length || 0}건, 추출 필드 ${criteria?.fields?.length || 0}개)" style="background: #f8fafc; color: var(--text);">
      </label>

      <label>AI 검토 엔진 모드 선택</label>
      <div class="mode-cards" style="display: flex; flex-direction: column; gap: 8px;">
        <label class="mode-card selected" style="padding: 12px; border: 2px solid var(--teal); border-radius: 8px; cursor: pointer; background: #f2f8f5;">
          <input type="radio" name="mode" value="B0" checked style="margin-right: 6px;">
          <strong>B0 · 스마트 규칙 기반 초고속 검토 (권장 · 즉시 완료)</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">
            정규식 및 키워드 매핑을 통해 서류 원문 인용구를 대조하고 필수 서류 완비 여부를 즉시 판정합니다.
          </p>
        </label>

        <label class="mode-card" style="padding: 12px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;">
          <input type="radio" name="mode" value="B1" style="margin-right: 6px;">
          <strong>B1 · 로컬 Ollama 모델 심층 추출</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">
            로컬 오프라인 망분리 LLM을 구동하여 비정형 서식의 복잡한 문맥과 자격 요건을 정밀 추출합니다. ${hasOllama ? '<span class="badge good" style="font-size:10px;">Ollama 연결됨</span>' : '<span class="badge warn" style="font-size:10px;">Ollama 미실행 (선택 시 B0 자동 전환)</span>'}
          </p>
        </label>
      </div>

      <div id="modelSelectGroup" style="display: none; margin-top: 8px;">
        <label>로컬 LLM 모델
          <select name="model">
            ${healthModels.length > 0 ? healthModels.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('') : '<option value="">설치된 로컬 모델 없음 (B0 권장)</option>'}
          </select>
        </label>
      </div>

      <div id="aiReviewProgressMsg" style="display: none; padding: 12px; border-radius: 8px; background: rgba(13,148,136,0.1); border: 1px solid var(--teal); color: var(--teal); font-size: 13px; text-align: center;">
        <div style="font-weight: 600; margin-bottom: 4px;">⏳ AI가 제출 서류 원문을 정밀 분석하고 있습니다...</div>
        <div style="font-size: 12px; color: var(--muted);">필수 서류 충족 여부 대조 및 주요 자격 요건 추출 진행 중</div>
      </div>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitRunAIBtn" class="primary">
          ${existingRun ? '🔄 AI 재검토 시작' : '⚡ AI 검토 실행'}
        </button>
      </div>
    </form>
  `);

  const form = $('#executeAIReviewForm');
  const modeRadios = form.querySelectorAll('input[name="mode"]');
  const modelGroup = $('#modelSelectGroup');

  modeRadios.forEach(radio => {
    radio.addEventListener('change', () => {
      form.querySelectorAll('.mode-card').forEach(c => {
        c.style.border = '1px solid var(--border)';
        c.style.background = 'transparent';
      });
      const parent = radio.closest('.mode-card');
      if (parent) {
        parent.style.border = '2px solid var(--teal)';
        parent.style.background = '#f2f8f5';
      }
      modelGroup.style.display = radio.value === 'B1' ? 'block' : 'none';
    });
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitRunAIBtn');
    const progressBox = $('#aiReviewProgressMsg');
    btn.disabled = true;
    btn.textContent = '검토 진행 중...';
    progressBox.style.display = 'block';

    const fd = new FormData(form);
    const mode = fd.get('mode');
    const model = mode === 'B0' ? '' : (fd.get('model') || '');

    const payload = {
      applicant: applicantName,
      mode: mode,
      model: model,
      request_id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).substring(2))
    };

    try {
      const runRes = await post(`/api/projects/${state.p}/runs`, payload);
      await new Promise(r => setTimeout(r, 1200));

      toast(`신청자 '${applicantName}'의 AI 검토가 완료되었습니다.`);
      $('#modal').close();

      state.data = await get(`/api/projects/${state.p}/overview`);
      // 완료 후 해당 신청자의 3-Pane 원문 대조 화면으로 바로 전환!
      switchRunsTab('3pane', runRes.id);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'AI 검토 재시도';
      progressBox.style.display = 'none';
      alert('AI 검토 실행 중 오류가 발생했습니다: ' + (err.message || err));
    }
  };
}
window.openAIReviewModal = openAIReviewModal;

/**
 * 미검토 신청자 일괄 AI 검토 모달
 */
async function openBatchAIReviewModal(applicantNames) {
  let criteria = state.data?.criteria?.[0];
  if (!criteria) {
    criteria = await ensureDefaultCriteria();
  }

  dialog(`
    <h2>⚡ 미검토 신청자 일괄 AI 검토 (${applicantNames.length}명)</h2>
    <p class="muted" style="margin: 0 0 14px 0; font-size: 13px;">
      아직 AI 검토가 실행되지 않은 다음 <b>${applicantNames.length}명의 신청자</b>에 대해 B0 고속 검토 엔진을 일괄 실행합니다.
    </p>

    <div style="max-height: 160px; overflow-y: auto; padding: 10px; background: #f8fafc; border-radius: 8px; border: 1px solid var(--border); font-size: 13px; margin-bottom: 16px;">
      <ul style="margin: 0; padding-left: 20px;">
        ${applicantNames.map(a => `<li><b>${esc(a)}</b></li>`).join('')}
      </ul>
    </div>

    <div id="batchProgressArea" style="display: none; padding: 12px; border-radius: 8px; background: rgba(13,148,136,0.1); border: 1px solid var(--teal); font-size: 13px; text-align: center; margin-bottom: 12px;">
      <div id="batchProgressText" style="font-weight: 600; color: var(--teal);">순차적으로 AI 서류 검토를 실행하고 있습니다...</div>
    </div>

    <div class="row" style="justify-content: flex-end; gap: 8px;">
      <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
      <button type="button" id="startBatchRunBtn" class="primary">일괄 검토 시작 (${applicantNames.length}건)</button>
    </div>
  `);

  $('#startBatchRunBtn').onclick = async () => {
    const btn = $('#startBatchRunBtn');
    const pArea = $('#batchProgressArea');
    const pText = $('#batchProgressText');
    btn.disabled = true;
    pArea.style.display = 'block';

    let successCount = 0;
    for (let i = 0; i < applicantNames.length; i++) {
      const app = applicantNames[i];
      pText.textContent = `[${i + 1}/${applicantNames.length}] '${app}' 서류 검토 및 필수서류 충족 여부 판정 중...`;
      try {
        await post(`/api/projects/${state.p}/runs`, {
          applicant: app,
          mode: 'B0',
          model: '',
          request_id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).substring(2))
        });
        successCount++;
        await new Promise(r => setTimeout(r, 600));
      } catch (err) {
        console.error(`일괄 검토 실패: ${app}`, err);
      }
    }

    toast(`${successCount}명의 신청자에 대한 AI 검토가 일괄 완료되었습니다.`);
    $('#modal').close();

    state.data = await get(`/api/projects/${state.p}/overview`);
    renderRunsWorkspace();
  };
}
window.openBatchAIReviewModal = openBatchAIReviewModal;

/**
 * 새 AI 서류 검토 모달 (선택 실행)
 */
async function openNewRunModal(defaultApplicant = '') {
  const applicants = [...new Set((state.data?.documents || []).filter(d => d.allowed && d.applicant).map(d => d.applicant))];
  
  if (!applicants.length) {
    toast('접수된 신청자 서류가 없습니다. 먼저 서류를 등록하세요.');
    openUploadDocModal(true);
    return;
  }

  let criteria = state.data?.criteria?.[0];
  if (!criteria) {
    criteria = await ensureDefaultCriteria();
  }

  let health = { ollama: false, models: [] };
  try {
    health = await get('/api/system/health');
  } catch (e) {}

  const hasOllama = health.ollama && health.models && health.models.length > 0;

  dialog(`
    <h2>새 AI 서류 검토 실행</h2>
    <form id="newRunModalForm" class="stack">
      <label>
        검토할 신청자 식별자 선택
        <select name="applicant" required style="width: 100%; padding: 8px;">
          ${applicants.map(a => `<option value="${esc(a)}" ${a === defaultApplicant ? 'selected' : ''}>${esc(a)}</option>`).join('')}
        </select>
      </label>

      <label>검토 엔진 모드 선택</label>
      <div class="mode-cards" style="display: flex; flex-direction: column; gap: 8px;">
        <label class="mode-card selected" style="padding: 12px; border: 2px solid var(--teal); border-radius: 8px; cursor: pointer; background: #f2f8f5;">
          <input type="radio" name="mode" value="B0" checked style="margin-right: 6px;">
          <strong>B0 · 스마트 규칙 기반 초고속 검토 (권장 · 즉시 완료)</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">동의어 매핑과 고속 정규식·표 구조 분석으로 신청 서류의 핵심 필드를 즉시 대조합니다. (외부/로컬 모델 불필요)</p>
        </label>
        <label class="mode-card" style="padding: 12px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;">
          <input type="radio" name="mode" value="B1" style="margin-right: 6px;">
          <strong>B1 · 로컬 Ollama 모델 심층 독해 (Local LLM)</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">로컬 LLM이 비정형 서류의 문맥을 읽고 항목을 정밀 추출합니다. ${hasOllama ? '<span class="badge good" style="font-size:10px;">Ollama 연결됨</span>' : '<span class="badge warn" style="font-size:10px;">Ollama 미실행 (선택 시 B0 자동 전환)</span>'}</p>
        </label>
      </div>

      <div id="modelSelectGroup" style="display: none; margin-top: 6px;">
        <label>
          로컬 LLM 모델 선택
          <select name="model" style="width: 100%; padding: 8px;">
            ${hasOllama ? health.models.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('') : '<option value="">설치된 Ollama 모델 없음</option>'}
          </select>
        </label>
      </div>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitNewRunBtn" class="primary">AI 서류 독해 및 대조 시작</button>
      </div>
    </form>
  `);

  const modeRadios = document.querySelectorAll('input[name="mode"]');
  const modelGroup = $('#modelSelectGroup');
  modeRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.querySelectorAll('.mode-card').forEach(c => {
        c.classList.remove('selected');
        c.style.border = '1px solid var(--border)';
        c.style.background = '#fff';
      });
      const card = e.target.closest('.mode-card');
      if (card) {
        card.classList.add('selected');
        card.style.border = '2px solid var(--teal)';
        card.style.background = '#f2f8f5';
      }
      if (e.target.value === 'B1') {
        if (modelGroup) modelGroup.style.display = 'block';
      } else {
        if (modelGroup) modelGroup.style.display = 'none';
      }
    });
  });

  $('#newRunModalForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitNewRunBtn');
    btn.disabled = true;
    btn.textContent = '검토 진행 중...';

    const fd = new FormData(e.target);
    const mode = fd.get('mode') || 'B0';
    const applicant = fd.get('applicant');
    const selectedModel = fd.get('model') || '';

    try {
      const res = await post(`/api/projects/${state.p}/runs`, {
        applicant: applicant,
        mode: mode,
        model: selectedModel,
        request_id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).substring(2))
      });

      await new Promise(r => setTimeout(r, 1200));
      toast(`신청자 '${applicant}'의 서류 독해 및 대조 작업이 완료되었습니다.`);
      $('#modal').close();
      switchRunsTab('3pane', res.id);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'AI 서류 독해 및 대조 시작';
      alert(err.message || '검토 실행 실패');
    }
  };
}
window.openNewRunModal = openNewRunModal;
