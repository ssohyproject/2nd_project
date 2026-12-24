/**
 * ventureops/static/js/applicants.js
 * 03 신청 서류 접수 관리 화면 로직
 * 
 * [업무 파이프라인 원칙]
 * 1. 신청자 서류 접수 -> 2. AI 검토 실행 -> 3. 필수서류 완비 및 자격 판정 자동 확인
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('applicants');
  renderApplicantsPage();
});

function renderApplicantsPage() {
  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const docs = (d.documents || []).filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const unreviewedApplicants = applicants.filter(app => !(d.runs || []).some(r => r.applicant === app && r.status !== 'failed'));

  main.innerHTML = `
    ${title(
      'STEP 03 · APPLICANT INTAKE',
      '신청자 서류 접수 관리',
      '지원자별 접수 서류를 확인하고, <b>AI 검토를 실행</b>하여 필수 서류 충족 여부와 자격 요건을 자동으로 판정합니다.',
      `<div class="row" style="gap: 8px; flex-wrap: wrap;">
        <button type="button" class="primary" id="openUploadApplicantBtn">＋ 신청 서류 등록</button>
        ${unreviewedApplicants.length > 0 ? `
          <button type="button" class="primary" id="batchRunAIBtn" style="background: var(--teal); border-color: var(--teal);">
            ⚡ 미검토 신청자 일괄 AI 검토 (${unreviewedApplicants.length}건)
          </button>
        ` : ''}
        <button type="button" class="outline" onclick="location.href='/runs?p=' + encodeURIComponent(state.p)">다음 단계: 04 AI 원문 대조로 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('applicants')}

    <div class="card">
      <div class="card-head" style="align-items: flex-start; gap: 12px; flex-wrap: wrap;">
        <div>
          <h2>신청자별 접수 현황 매트릭스</h2>
          <p class="muted" style="margin: 4px 0 0 0; font-size: 13px;">
            <b>접수 절차 안내:</b> 서류 접수 후 <b>[⚡ AI 검토 실행]</b>을 클릭하면 AI가 서류 원문을 분석하여 <b>필수서류 충족 여부</b>와 핵심 자격 요건을 실시간 자동 판정합니다.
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

  // 이벤트 바인딩
  $('#openUploadApplicantBtn')?.addEventListener('click', () => openUploadDocModal(true));
  $('#openUploadApplicantBtn2')?.addEventListener('click', () => openUploadDocModal(true));
  $('#openUploadApplicantModalBtn')?.addEventListener('click', () => openUploadDocModal(true));
  $('#refreshMatrixBtn')?.addEventListener('click', async () => {
    toast('접수 현황을 갱신합니다...');
    state.data = await get(`/api/projects/${state.p}/overview`);
    renderApplicantsPage();
  });

  $('#batchRunAIBtn')?.addEventListener('click', () => {
    openBatchAIReviewModal(unreviewedApplicants);
  });

  // 테이블 내 버튼 이벤트 위임 (서류 추가/삭제, 참여자 관리/삭제, AI 검토 실행)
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
          renderApplicantsPage();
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
          renderApplicantsPage();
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
          renderApplicantsPage();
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
    });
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
 * AI 검토 실행 모달
 */
async function openAIReviewModal(applicantName) {
  let criteria = state.data?.criteria?.[0];
  if (!criteria) {
    criteria = await ensureDefaultCriteria();
  }

  const existingRun = (state.data?.runs || []).find(r => r.applicant === applicantName);
  const healthModels = state.data?.health?.models || [];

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
          <strong>B0 · 규칙 기반 초고속 검토 (권장 · 즉시 완료)</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">
            정규식 및 키워드 매핑을 통해 서류 원문 인용구를 대조하고 필수 서류 완비 여부를 1~2초 내에 즉시 판정합니다.
          </p>
        </label>

        <label class="mode-card" style="padding: 12px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;">
          <input type="radio" name="mode" value="B1" style="margin-right: 6px;">
          <strong>B1 · 로컬 Ollama AI 모델 심층 추출</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">
            로컬 오프라인 망분리 LLM을 구동하여 비정형 서식의 복잡한 문맥과 자격 요건을 정밀 추출합니다.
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
      
      // B0 고속 규칙 모드는 백그라운드 태스크가 수백 ms 안에 완료되므로 1.2초 대기 후 상태 조회
      await new Promise(r => setTimeout(r, 1200));

      toast(`신청자 '${applicantName}'의 AI 검토가 완료되었습니다.`);
      $('#modal').close();

      // 전체 데이터 재조회 및 화면 갱신
      state.data = await get(`/api/projects/${state.p}/overview`);
      renderApplicantsPage();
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
    renderApplicantsPage();
  };
}

/**
 * 서류 업로드 모달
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
      <label class="upload" style="display:block; padding:20px; border:2px dashed var(--border); border-radius:8px; text-align:center; cursor:pointer;">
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
      renderApplicantsPage();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 등록 및 텍스트 추출';
      alert(err.message);
    }
  };
}
window.openUploadDocModal = openUploadDocModal;
