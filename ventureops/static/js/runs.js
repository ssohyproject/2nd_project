/**
 * ventureops/static/js/runs.js
 * 04 AI 서류 검토 및 원문 대조 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('runs');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const runs = d.runs || [];
  const urlParams = new URLSearchParams(window.location.search);
  const targetRunId = urlParams.get('runId');
  const targetApplicant = urlParams.get('applicant');

  let selectedRun = null;
  if (targetRunId) {
    selectedRun = runs.find(x => x.id === targetRunId);
  }
  if (!selectedRun && targetApplicant) {
    selectedRun = runs.find(x => x.applicant === targetApplicant);
  }
  if (!selectedRun && runs.length > 0) {
    selectedRun = runs[0];
  }
  state.selectedRun = selectedRun ? selectedRun.id : null;

  main.innerHTML = `
    ${title(
      'STEP 04 · AI REVIEW & GROUNDING',
      'AI 서류 검토 및 원문 대조',
      'AI가 추출한 정보와 필수 서류를 원문과 1:1 대조하고, 담당자가 확인값을 입력하여 최종 승인합니다.',
      `<div class="row" style="gap: 8px;">
        <button type="button" class="primary" id="openNewRunBtn">＋ 새 서류 검토 실행</button>
        <button type="button" class="outline" onclick="location.href='/selection?p=' + encodeURIComponent(state.p)">다음 단계: 05 선정 및 확정으로 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('runs')}

    <div class="split-view" style="display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 20px; align-items: flex-start;">
      <div class="split-left">
        <div class="card" style="margin-bottom: 16px;">
          <div class="card-head" style="margin-bottom: 12px;">
            <h2>검토 작업 목록</h2>
            <button type="button" class="ghost" id="openNewRunBtn2" style="border: 1px solid var(--border);">＋ 새 검토</button>
          </div>
          <div class="stack" style="max-height: 240px; overflow-y: auto; padding-right: 4px;">
            ${runs.map(r => `
              <div class="run" onclick="selectRunItem('${r.id}')" style="cursor:pointer; padding: 12px; border-radius: 8px; margin-bottom: 6px; border: 1px solid ${r.id === selectedRun?.id ? 'var(--teal)' : 'var(--border)'}; background: ${r.id === selectedRun?.id ? '#f4faf7' : 'rgba(0,0,0,0.01)'}; transition: all 0.15s;">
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
        </div>

        <div id="runDetailContainer">
          ${selectedRun ? renderRunDetail(selectedRun) : '<div class="card"><p class="muted">선택된 검토 작업이 없습니다.</p></div>'}
        </div>
      </div>

      <div class="split-right card" id="groundingViewer" style="position: sticky; top: 20px; min-height: 500px;">
        ${renderGroundingViewer(selectedRun)}
      </div>
    </div>
  `;

  $('#openNewRunBtn')?.addEventListener('click', () => openNewRunModal(targetApplicant || ''));
  $('#openNewRunBtn2')?.addEventListener('click', () => openNewRunModal(targetApplicant || ''));

  // 1:1 원문 근거 버튼 이벤트 위임
  document.body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-evidence]');
    if (btn) {
      const eid = btn.dataset.evidence;
      try {
        const ctx = await get(`/api/projects/${state.p}/evidence/${eid}/context`);
        state.activeEvidence = { ...ctx.current, before: ctx.before, after: ctx.after, document: ctx.document };
        const viewer = $('#groundingViewer');
        if (viewer) {
          viewer.innerHTML = renderGroundingViewer(selectedRun);
        }
      } catch (err) {
        alert(err.message || '원문 근거를 불러오지 못했습니다.');
      }
    }

    const exportBtn = e.target.closest('[data-export]');
    if (exportBtn) {
      const runId = exportBtn.dataset.export;
      window.location.href = `/api/projects/${state.p}/export/run/${runId}`;
    }
  });

  // 승인/반려 결정 폼 제출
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
        toast(clickedAction === 'approve' ? '검토 결과가 승인 완료되었습니다.' : '반려 처리되었습니다.');
        window.location.reload();
      } catch (err) {
        alert(err.message || '결정 처리에 실패했습니다.');
      }
    };
  }

  // 만약 URL 파라미터로 applicant가 넘어왔고 아직 실행 이력이 없다면 검토 모달 자동 오픈 제안
  if (targetApplicant && (!runs.some(r => r.applicant === targetApplicant))) {
    openNewRunModal(targetApplicant);
  }
});

function selectRunItem(runId) {
  const currentPath = window.location.pathname;
  window.location.href = `${currentPath}?p=${encodeURIComponent(state.p)}&runId=${encodeURIComponent(runId)}`;
}

function openNewRunModal(defaultApplicant = '') {
  const applicants = [...new Set((state.data?.documents || []).filter(d => d.allowed && d.applicant).map(d => d.applicant))];
  const criteria = state.data?.criteria?.[0];

  if (!criteria) {
    alert('사업별 검토 기준을 먼저 승인해야 합니다.');
    location.href = `/criteria?p=${encodeURIComponent(state.p)}`;
    return;
  }
  if (!applicants.length) {
    alert('접수된 신청자 서류가 없습니다. 03 서류 접수 메뉴에서 서류를 먼저 등록하세요.');
    location.href = `/applicants?p=${encodeURIComponent(state.p)}`;
    return;
  }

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
        <label class="mode-card selected" style="padding: 12px; border: 1px solid var(--teal); border-radius: 8px; cursor: pointer; background: #f2f8f5;">
          <input type="radio" name="mode" value="B0" checked>
          <strong style="margin-left: 6px;">B0 · 규칙 기반 초고속 검토 (권장)</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">정규식과 고속 키워드 매핑으로 신청 서류의 핵심 필드를 즉시 대조합니다.</p>
        </label>
        <label class="mode-card" style="padding: 12px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;">
          <input type="radio" name="mode" value="B1">
          <strong style="margin-left: 6px;">B1 · 로컬 Ollama AI 검토</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">로컬 온프레미스 LLM을 사용하여 문맥을 심층 이해하고 정형 JSON을 추출합니다.</p>
        </label>
        <label class="mode-card" style="padding: 12px; border: 1px solid var(--border); border-radius: 8px; cursor: pointer;">
          <input type="radio" name="mode" value="B2">
          <strong style="margin-left: 6px;">B2 · 멀티 에이전트 교차 검증</strong>
          <p class="muted" style="margin: 4px 0 0 24px; font-size: 12px;">추출 에이전트와 비판 에이전트가 원문 근거와 환각 여부를 상호 교차 검증합니다.</p>
        </label>
      </div>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="startRunSubmitBtn" class="primary">검토 실행 시작</button>
      </div>
    </form>
  `);

  $('#newRunModalForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#startRunSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'AI 검토 실행 중 (문서 분석 중)...';
    const fd = new FormData(e.target);

    try {
      const res = await post(`/api/projects/${state.p}/runs`, {
        applicant: fd.get('applicant'),
        mode: fd.get('mode') || 'B0'
      });
      toast(`신청자 '${fd.get('applicant')}'의 AI 검토 작업이 완료되었습니다.`);
      $('#modal').close();
      selectRunItem(res.id);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '검토 실행 시작';
      alert(err.message || '검토 실행에 실패했습니다.');
    }
  };
}
