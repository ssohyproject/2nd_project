/**
 * ventureops/static/js/runs.js
 * 04 원문 대조 및 사실 확인 (NotebookLM 3-Pane Workspace)
 * 
 * [3-Pane 구조]
 * 좌측: Sources & 원본 문서 뷰어 (클릭 시 해당 인용구로 스크롤 & 하이라이트 핑)
 * 중앙: 사실 기록부 (Fact Sheet), 필수서류 대조, 예산표 산술 대조, 1페이지 요약표
 * 우측: 100% 원문 출처 기반 AI 서기 질의응답 (NotebookLM Copilot)
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('runs');
  renderRunsWorkspace();
});

let activeDocId = null;
let activeChunkId = null;
let currentDocChunks = [];

async function renderRunsWorkspace() {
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

  // 현재 검토에 포함된 문서들
  const allDocs = (d.documents || []).filter(x => x.allowed);
  const applicantDocs = selectedRun 
    ? allDocs.filter(x => x.applicant === selectedRun.applicant || !x.applicant)
    : allDocs;

  if (!activeDocId && applicantDocs.length > 0) {
    activeDocId = applicantDocs[0].id;
  }

  main.innerHTML = `
    ${title(
      'STEP 04 · DOCUMENT GROUNDING WORKBENCH',
      '서류 원문 대조 및 사실 확인',
      'AI가 서류 원문에서 발췌한 사실 기록부(Fact Sheet)를 대조하고, <b>NotebookLM 방식의 1:1 원문 근거와 대화형 AI 서기</b>를 활용해 사실관계를 확인합니다.',
      `<div class="row" style="gap: 8px;">
        <button type="button" class="primary" id="openNewRunBtn">＋ 새 AI 검토 실행</button>
        <button type="button" class="outline" onclick="location.href='/selection?p=' + encodeURIComponent(state.p)">다음 단계: 05 최종 선정으로 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('runs')}

    <!-- 상단 신청자/작업 선택 바 -->
    <div class="card" style="padding: 12px 18px; margin-bottom: 14px; background: #f8fafc;">
      <div class="row" style="justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
        <div class="row" style="gap: 10px; align-items: center;">
          <strong style="font-size: 13px; color: var(--navy); white-space: nowrap;">검토 대상 신청자:</strong>
          <select id="runSelector" style="padding: 6px 12px; font-weight: 600; border-radius: 6px; border: 1px solid var(--border);">
            ${runs.length > 0 ? runs.map(r => `
              <option value="${r.id}" ${r.id === selectedRun?.id ? 'selected' : ''}>
                [${r.status === 'approved' ? '승인' : r.status === 'rejected' ? '반려' : '대조 대기'}] ${esc(r.applicant)} (${r.mode} · v${r.criteria?.version || 1})
              </option>
            `).join('') : '<option value="">진행된 검토 작업 없음</option>'}
          </select>
        </div>

        <div class="row" style="gap: 8px;">
          ${selectedRun ? `
            <button type="button" id="openOnePagerBtn" class="primary" style="background: var(--teal); border-color: var(--teal); padding: 6px 14px; font-size: 13px;">
              📄 심사용 1페이지 요약표(One-Pager) 출력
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
            <span class="badge" style="font-size: 11px;">${applicantDocs.length}개 문서</span>
          </div>
          <p class="muted" style="margin: 4px 0 0 0; font-size: 11px;">원문 발췌 근거가 노란색으로 하이라이트됩니다.</p>
        </div>

        <!-- 서류 탭 목록 -->
        <div style="max-height: 110px; overflow-y: auto; margin-bottom: 10px;">
          ${applicantDocs.map(doc => `
            <button type="button" class="doc-tab-btn ${doc.id === activeDocId ? 'active' : ''}" data-doc-id="${doc.id}">
              <div style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${doc.applicant ? '👤' : '🏛️'} ${esc(doc.category)}: ${esc(doc.name)}
              </div>
              <small class="muted" style="font-size: 10px;">v${doc.version} · ${doc.applicant || '공통 문서'}</small>
            </button>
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
          ${selectedRun ? renderNotebookFactSheet(selectedRun) : empty('검토 작업을 선택하세요.', '상단에서 검토할 신청자를 선택하거나 새 검토를 실행하세요.')}
        </div>
      </div>

      <!-- 우측: 100% 원문 출처 기반 AI 서기 대화 (340px) -->
      <div class="notebook-pane">
        <div class="notebook-pane-head">
          <div class="row" style="justify-content: space-between; align-items: center;">
            <strong style="font-size: 13px;">🤖 AI 실무 서기 (Copilot)</strong>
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

  // 이벤트 바인딩
  $('#runSelector')?.addEventListener('change', (e) => {
    selectRunItem(e.target.value);
  });

  $('#openNewRunBtn')?.addEventListener('click', () => openNewRunModal(targetApplicant || ''));
  $('#openNewRunBtn2')?.addEventListener('click', () => openNewRunModal(targetApplicant || ''));

  $('#openOnePagerBtn')?.addEventListener('click', () => {
    if (selectedRun) openOnePagerModal(selectedRun);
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
        state.data = await get(`/api/projects/${state.p}`);
        renderRunsWorkspace();
      } catch (err) {
        alert(err.message || '결정 처리에 실패했습니다.');
      }
    };
  }
}

/**
 * 특정 문서의 청크 본문 불러오기
 */
async function loadDocumentChunks(docId, highlightChunkId = null) {
  const container = $('#documentViewerBody');
  if (!container) return;

  container.innerHTML = '<div style="text-align:center; padding:20px;" class="muted">문서 내용을 파싱하여 표시 중...</div>';

  try {
    const data = await get(`/api/projects/${state.p}/documents/${docId}/chunks`);
    currentDocChunks = data.chunks || [];

    if (!currentDocChunks.length) {
      container.innerHTML = '<div style="text-align:center; padding:20px;" class="muted">추출된 텍스트 청크가 없습니다.</div>';
      return;
    }

    container.innerHTML = currentDocChunks.map((chunk, idx) => `
      <div class="highlight-chunk ${chunk.id === highlightChunkId ? 'active-chunk' : ''}" id="chunk-${chunk.id}" data-chunk-id="${chunk.id}">
        <div class="row" style="justify-content: space-between; margin-bottom: 4px;">
          <small class="muted" style="font-weight: 600;">📍 ${esc(chunk.location || `p.${chunk.page || 1}`)}</small>
          <small class="muted">#${idx + 1}</small>
        </div>
        <div style="font-size: 12px; line-height: 1.6; color: #334155; white-space: pre-wrap;">${esc(chunk.quote)}</div>
      </div>
    `).join('');

    if (highlightChunkId) {
      const targetElem = document.getElementById(`chunk-${highlightChunkId}`);
      if (targetElem) {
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
      // 이미 같은 문서인 경우 스크롤만 이동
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
                        <input name="field_${i}" value="${esc(savedVal)}" placeholder="확인값 입력" style="padding: 5px 8px; font-size: 12px; width: 100%; border-radius: 4px; border: 1px solid var(--border);" ${isDecided ? 'readonly' : ''}>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <!-- 2. 필수 서류 제출 대조 -->
          <div style="margin-top: 10px; padding: 12px; background: #f8fafc; border-radius: 6px; border: 1px solid var(--border);">
            <div class="row" style="justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <strong style="font-size: 12px; color: var(--navy);">2. 필수 서류 제출 대조 결과</strong>
              <small class="muted">${checks.length}종 점검</small>
            </div>
            <div class="row" style="gap: 6px; flex-wrap: wrap;">
              ${checks.map(c => `
                <div style="display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 4px; font-size: 11px; border: 1px solid ${c.status === '제출 확인' ? '#bbf7d0' : '#fecaca'}; background: ${c.status === '제출 확인' ? '#f0fdf4' : '#fef2f2'};">
                  <b>${esc(c.name)}:</b>
                  <span style="font-weight: 600; color: ${c.status === '제출 확인' ? 'var(--good)' : 'var(--bad)'};">${esc(c.status)}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- 3. 예산표 단순 사칙연산 대조 (Numeric Sanity Check) -->
          <div style="margin-top: 8px; padding: 10px 12px; background: #f0fdf4; border-radius: 6px; border: 1px solid #bbf7d0;">
            <div class="row" style="justify-content: space-between; align-items: center;">
              <strong style="font-size: 12px; color: #166534;">3. 사업비 예산표 사칙연산 단순 대조</strong>
              <span class="badge good" style="font-size: 10px;">산술 검증</span>
            </div>
            ${mathChecks.map(m => `
              <p style="margin: 4px 0 0 0; font-size: 11px; color: #15803d; line-height: 1.4;">
                • ${esc(m.detail)}
              </p>
            `).join('')}
          </div>

          <!-- 4. 담당자 최종 결정 및 의견 -->
          <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border);">
            <div class="fields">
              <label>확인 담당자
                <input name="actor" value="${esc(dec.actor || '사업관리자')}" required style="padding: 6px 10px; font-size: 12px;" ${isDecided ? 'readonly' : ''}>
              </label>
              <label>최종 검토 의견 (승인 또는 반려 사유)
                <input name="reason" value="${esc(dec.reason || '')}" placeholder="검토 종합 의견 기재" style="padding: 6px 10px; font-size: 12px;" ${isDecided ? 'readonly' : ''}>
              </label>
            </div>

            <div class="row" style="justify-content: flex-end; gap: 8px; margin-top: 12px;">
              ${!isDecided ? `
                <button type="submit" name="action" value="reject" class="ghost danger" style="padding: 7px 16px; font-size: 12px; border: 1px solid var(--bad);">
                  ❌ 반려 처리
                </button>
                <button type="submit" name="action" value="approve" class="primary" style="padding: 7px 20px; font-size: 12px;">
                  ✅ 사실 확인 및 승인
                </button>
              ` : `
                <div class="badge ${run.status === 'approved' ? 'good' : 'bad'}" style="padding: 6px 14px; font-size: 12px;">
                  ${run.status === 'approved' ? '✓ 최종 승인 완료된 검토표입니다' : '✗ 반려 처리된 검토표입니다'} (${date(dec.at)})
                </div>
              `}
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
}

/**
 * 심사용 1페이지 요약표(One-Pager) 모달
 */
function openOnePagerModal(run) {
  const fields = run.result?.fields || [];
  const checks = run.result?.checks || [];
  const dec = run.decision || {};

  const getField = (name) => {
    const f = fields.find(x => x.name.includes(name));
    return f ? (dec.values?.[f.name] || f.value || '-') : '-';
  };

  dialog(`
    <div style="max-width: 650px;">
      <div class="row" style="justify-content: space-between; align-items: center; border-bottom: 2px solid var(--primary); padding-bottom: 10px; margin-bottom: 16px;">
        <h2 style="margin: 0; font-size: 18px; color: var(--navy);">📄 심사위원용 지원자 1페이지 요약표 (One-Pager)</h2>
        <span class="badge teal" style="font-size: 11px;">심사 참고용</span>
      </div>

      <div id="printableOnePager" style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 20px; font-size: 13px; line-height: 1.6;">
        <div class="row" style="justify-content: space-between; margin-bottom: 14px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
          <div>
            <div style="font-size: 11px; color: var(--muted);">신청자 식별자</div>
            <strong style="font-size: 16px; color: var(--primary);">${esc(run.applicant)}</strong>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 11px; color: var(--muted);">검토 기준 버전</div>
            <span class="badge">기준 v${run.criteria?.version || 1}</span>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 14px;">
          <tbody>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="width: 25%; font-weight: 600; background: #f8fafc; padding: 6px 10px;">기업명 (팀명)</td>
              <td style="width: 25%; padding: 6px 10px;">${esc(getField('기업명') || getField('회사명') || run.applicant)}</td>
              <td style="width: 25%; font-weight: 600; background: #f8fafc; padding: 6px 10px;">대표자 성명</td>
              <td style="width: 25%; padding: 6px 10px;">${esc(getField('대표자'))}</td>
            </tr>
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="font-weight: 600; background: #f8fafc; padding: 6px 10px;">창업일자 (업력)</td>
              <td style="padding: 6px 10px;">${esc(getField('창업') || getField('설립'))}</td>
              <td style="font-weight: 600; background: #f8fafc; padding: 6px 10px;">소재지 (지역)</td>
              <td style="padding: 6px 10px;">${esc(getField('소재지') || getField('지역'))}</td>
            </tr>
          </tbody>
        </table>

        <div style="margin-bottom: 12px;">
          <div style="font-weight: 600; margin-bottom: 4px; color: var(--navy);">■ 주요 사업 아이템 및 추진 개요</div>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; font-size: 12px; min-height: 50px;">
            ${esc(getField('아이템') || getField('사업') || getField('개요') || '원문 독해 결과 요약 정보')}
          </div>
        </div>

        <div style="margin-bottom: 12px;">
          <div style="font-weight: 600; margin-bottom: 4px; color: var(--navy);">■ 필수 서류 완비 현황</div>
          <div class="row" style="gap: 6px; flex-wrap: wrap;">
            ${checks.map(c => `
              <span class="badge ${c.status === '제출 확인' ? 'good' : 'warn'}" style="font-size: 11px;">
                ${esc(c.name)}: ${esc(c.status)}
              </span>
            `).join('')}
          </div>
        </div>

        <div style="border-top: 1px dashed #cbd5e1; padding-top: 10px; margin-top: 14px;">
          <div class="row" style="justify-content: space-between; font-size: 11px; color: var(--muted);">
            <span>담당자 종합 의견: ${esc(dec.reason || '특이사항 없음')}</span>
            <span>판정 상태: <b>${statusMap[run.status] || run.status}</b></span>
          </div>
        </div>
      </div>

      <div class="row" style="justify-content: flex-end; gap: 8px; margin-top: 16px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        <button type="button" class="primary" onclick="window.print()">🖨️ 인쇄하기</button>
        <a href="/api/projects/${state.p}/export/run/${run.id}" download class="button primary" style="background: var(--teal); border-color: var(--teal); text-decoration: none;">
          📥 Word (DOCX) 다운로드
        </a>
      </div>
    </div>
  `);
}

/**
 * 우측 AI 질의응답 말풍선 추가
 */
function appendChatMessage(sender, text) {
  const area = $('#chatMessagesArea');
  if (!area) return;

  const div = document.createElement('div');
  div.className = `chat-msg ${sender}`;
  div.innerHTML = `<b>${sender === 'user' ? '👤 담당자' : '🤖 AI 실무 서기'}:</b><br>${esc(text).replace(/\n/g, '<br>')}`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function appendAgentMessage(text, sources = []) {
  const area = $('#chatMessagesArea');
  if (!area) return;

  let formatted = esc(text).replace(/\n/g, '<br>');
  // [출처 N] 형태를 클릭 가능한 각주 링크로 변환
  sources.forEach(src => {
    const citePattern = new RegExp(`\\[출처 ${src.cite}\\]`, 'g');
    formatted = formatted.replace(citePattern, `
      <a href="javascript:void(0)" class="cite-badge" onclick="jumpToEvidence('${src.id}')" title="${esc(src.document_name)} ${src.location || ''}">
        [출처 ${src.cite}]
      </a>
    `);
  });

  const div = document.createElement('div');
  div.className = 'chat-msg agent';
  div.innerHTML = `<b>🤖 AI 실무 서기:</b><br>${formatted}`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function selectRunItem(runId) {
  const currentPath = window.location.pathname;
  window.location.href = `${currentPath}?p=${encodeURIComponent(state.p)}&runId=${encodeURIComponent(runId)}`;
}

async function openNewRunModal(defaultApplicant = '') {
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

  let health = { ollama: false, models: [] };
  try {
    health = await get('/api/system/health');
  } catch (e) {
    // health check failure fallback
  }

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
      window.location.href = `/runs?p=${encodeURIComponent(state.p)}&runId=${encodeURIComponent(res.id)}`;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'AI 서류 독해 및 대조 시작';
      alert(err.message || '검토 실행 실패');
    }
  };
}
