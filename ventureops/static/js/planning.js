/**
 * ventureops/static/js/planning.js
 * 01 사업 기획 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('planning');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const proj = d.project;
  const plan = proj.planning || {};

  main.innerHTML = `
    ${title(
      'STEP 01 · PLANNING',
      '사업 기획 및 추진계획 수립',
      '사업 목적, 선발 규모, 예산, 일정을 정의하고 사업계획서 초안을 확정합니다. <b>전문 멀티 에이전트 토론 회의실</b>을 통해 최적의 기획안 초안을 도출할 수 있습니다.',
      `<div class="row" style="gap: 8px;">
        <button type="button" class="outline" id="openBrainstormBtn" style="border-color: var(--teal); color: var(--teal); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
          🤖 AI 기획 브레인스토밍 토론실
        </button>
        <a href="/api/projects/${state.p}/export/plan" download class="button ghost" style="border: 1px solid var(--border); padding: 8px 14px; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
          📄 사업계획서 DOCX 다운로드
        </a>
        <button type="button" class="primary" onclick="location.href='/criteria?p=' + encodeURIComponent(state.p)">다음 단계: 02 모집공고 및 기준으로 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('planning')}

    <div class="grid" style="grid-template-columns: 3fr 2fr; gap: 20px;">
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

        <div class="row" style="margin-top: 10px; gap: 8px;">
          <button type="submit" class="primary" name="submitStatus" value="approved">기획 확정 및 승인 저장</button>
          <button type="submit" class="ghost" name="submitStatus" value="draft" style="border: 1px solid var(--border);">임시 저장 (초안)</button>
        </div>
        <p class="muted" style="font-size: 12px; margin-top: 6px;">확정된 지원 대상과 일정은 다음 단계인 '02 모집공고' 및 '검토 기준'의 기초 데이터로 연계됩니다.</p>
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
                      <td><a href="/api/projects/${d.parent.id}/documents/${x.id}/raw" download class="button ghost" style="padding: 2px 8px; font-size: 12px; border: 1px solid var(--border);">원본</a></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : '<p class="muted">상위 사업에 등록된 공통 지침 문서가 없습니다.</p>'}
        ` : `
          <p class="muted">현재 사업은 <b>메인 총괄 사업</b>입니다. 이 사업에 등록된 공통 지침 문서는 모든 산하 서브 트랙에 자동으로 공유됩니다.</p>
          <button type="button" class="outline" id="uploadCriteriaDocBtn">＋ 총괄 공통 지침서 업로드</button>
        `}

        <h2 style="margin-top: 24px;">기획안 이력</h2>
        <div class="run" style="padding: 14px; background: rgba(0,0,0,0.02); border-radius: 8px; border: 1px solid var(--border);">
          <div class="row" style="justify-content: space-between;">
            <strong>${plan.status === 'approved' ? '기획 승인본' : '초안'}</strong>
            <small class="muted">${date(plan.updated_at || proj.created_at)}</small>
          </div>
          <p style="margin: 8px 0; font-size: 13px; line-height: 1.5;">${esc(plan.goal ? plan.goal.slice(0, 150) + '...' : '작성된 목적 없음')}</p>
          <small class="muted">작성자: ${esc(plan.actor || '미지정')}</small>
        </div>
      </section>
    </div>
  `;

  // 폼 제출 핸들러
  const form = $('#planningForm');
  let clickedStatus = 'draft';
  form.querySelectorAll('button[type="submit"]').forEach(btn => {
    btn.onclick = () => { clickedStatus = btn.value; };
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      goal: fd.get('goal')?.trim() || '',
      target_audience: fd.get('target_audience')?.trim() || '',
      target_count: fd.get('target_count')?.trim() || '',
      total_budget: fd.get('total_budget')?.trim() || '',
      schedule: fd.get('schedule')?.trim() || '',
      status: clickedStatus,
      actor: fd.get('actor')?.trim() || '사업관리자'
    };

    try {
      await post(`/api/projects/${state.p}/planning`, payload);
      toast(clickedStatus === 'approved' ? '사업 기획이 확정·승인되었습니다!' : '기획 초안이 저장되었습니다.');
      window.location.reload();
    } catch (err) {
      alert(err.message || '기획 저장에 실패했습니다.');
    }
  };

  $('#uploadCriteriaDocBtn')?.addEventListener('click', () => openUploadCommonDocModal());
  $('#openBrainstormBtn')?.addEventListener('click', () => openBrainstormModal());
});

function openBrainstormModal() {
  const currentPlan = state.data?.project?.planning || {};
  dialog(`
    <h2>🤖 AI 기획 브레인스토밍 & 서비스디자인 랩</h2>
    <p class="muted" style="margin: 0 0 12px 0; font-size: 13px;">
      <b>전문 멀티 에이전트 교차 심의 토론</b>과 <b>합성사용자(FGI) 및 어피니티 다이어그램</b>으로 기획안을 다각도로 검증하고 고도화합니다.
    </p>

    <form id="brainstormForm" class="stack" style="gap: 12px;">
      <label>
        사업 기획 어젠다 / 핵심 주제
        <input name="topic" required placeholder="예: 지역 자원 연계 청년 창업 육성 사업, AI 기반 혁신 스타트업 발굴" value="${esc(currentPlan.goal || state.data?.project?.name || '')}">
      </label>

      <div class="fields">
        <label>
          주요 지원 타겟
          <input name="target" placeholder="예: 창업 3년 이내 초기 청년 창업팀" value="${esc(currentPlan.target_audience || '만 39세 이하 청년 창업팀')}">
        </label>
        <label>
          예산 규모
          <input name="budget" placeholder="예: 총 사업비 5억원 내외" value="${esc(currentPlan.total_budget || '총 사업비 5억원 내외')}">
        </label>
      </div>

      <div style="display: flex; align-items: center; gap: 8px;">
        <label style="font-size: 11.5px; margin: 0; color: var(--navy); font-weight: 600; white-space: nowrap;">목표 심의 라운드:</label>
        <select id="modalRoundsSelect" style="flex: 1; padding: 6px 8px; font-size: 12px; border: 1px solid var(--border); border-radius: 6px; background: #f8fafc;">
          <option value="1">1라운드 (신속 약식 심의: 핵심 쟁점 즉시 도출)</option>
          <option value="2">2라운드 (교차 반론 & 2단계 사다리 절충안 공방)</option>
          <option value="3" selected>3라운드 (정립-반정립-종합 기본 심의)</option>
          <option value="5">5라운드 (환수/제재 및 가점 쿼터 심화 공방)</option>
          <option value="7">7라운드 (사후관리·공공조달 전원 서명 끝장 합의)</option>
        </select>
      </div>

      <div class="row" style="justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 4px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        <button type="submit" id="startBrainstormBtn" class="primary" style="background: var(--teal); border-color: var(--teal);">
          🚀 멀티 에이전트 실시간 토론 개시
        </button>
        <button type="button" id="startServiceDesignBtn" class="primary" style="background: #6366f1; border-color: #6366f1;">
          🧩 어피니티 다이어그램 & 합성사용자 FGI
        </button>
      </div>
    </form>

    <div id="brainstormResultArea" style="display: none; margin-top: 16px; border-top: 1px solid var(--border); padding-top: 14px;">
      <!-- 서브 탭 헤더 (여정 맵 제거) -->
      <div style="display: flex; gap: 6px; border-bottom: 2px solid #e2e8f0; margin-bottom: 12px; padding-bottom: 4px; overflow-x: auto;">
        <button type="button" id="tabDialogueBtn" class="tab-sub active" style="padding: 6px 12px; border: none; background: transparent; font-size: 12px; font-weight: 700; cursor: pointer; color: var(--navy); border-bottom: 2px solid var(--teal); margin-bottom: -6px;">💬 에이전트 심의 토론</button>
        <button type="button" id="tabAffinityBtn" class="tab-sub" style="padding: 6px 12px; border: none; background: transparent; font-size: 12px; font-weight: 600; cursor: pointer; color: var(--muted); margin-bottom: -6px;">🧩 어피니티 다이어그램</button>
        <button type="button" id="tabSyntheticBtn" class="tab-sub" style="padding: 6px 12px; border: none; background: transparent; font-size: 12px; font-weight: 600; cursor: pointer; color: var(--muted); margin-bottom: -6px;">👥 합성사용자 FGI 패널</button>
      </div>

      <!-- 탭 컨텐츠 1: 토론 피드 및 연장/단축 바 -->
      <div id="tabDialogueContent" class="tab-sub-pane" style="display: block;">
        <div id="dialogueFeed" style="display: flex; flex-direction: column; gap: 10px; max-height: 320px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);"></div>
        <div id="modalDialogueControls" style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--border); flex-wrap: wrap; gap: 6px;">
          <span class="muted" style="font-size: 11px;">토론 제어:</span>
          <div style="display: flex; gap: 4px;">
            <button type="button" id="btnModalEarlyStop" class="ghost" style="padding: 3px 8px; font-size: 10.5px; border: 1px solid #f87171; color: #dc2626; background: #fef2f2; font-weight: 700; border-radius: 4px; cursor: pointer;">
              🛑 즉시 조기 종료 및 의결
            </button>
            <button type="button" id="btnModalNextRound" class="ghost" style="padding: 3px 8px; font-size: 10.5px; border: 1px solid var(--teal); color: var(--teal); background: #f2f8f5; font-weight: 600; border-radius: 4px; cursor: pointer;">
              ⚡ +1R 속개
            </button>
            <button type="button" id="btnModalNextTwoRounds" class="ghost" style="padding: 3px 8px; font-size: 10.5px; border: 1px solid #6366f1; color: #4f46e5; background: #eef2ff; font-weight: 600; border-radius: 4px; cursor: pointer;">
              ⏩ +2R 심화
            </button>
          </div>
        </div>
      </div>

      <!-- 탭 컨텐츠 2: 어피니티 다이어그램 (가로형 횡스크롤 캔버스) -->
      <div id="tabAffinityContent" class="tab-sub-pane" style="display: none;">
        <div id="affinityBoard" style="display: flex; gap: 12px; overflow-x: auto; padding-bottom: 8px; min-height: 280px; max-height: 420px; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border); scroll-behavior: smooth;"></div>
      </div>

      <!-- 탭 컨텐츠 3: 합성사용자 FGI 패널 -->
      <div id="tabSyntheticContent" class="tab-sub-pane" style="display: none;">
        <div id="syntheticUsersFeed" style="display: flex; flex-direction: column; gap: 10px; max-height: 340px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);"></div>
      </div>

      <div class="card" style="margin-top: 14px; padding: 12px; background: #f2f8f5; border: 1px solid var(--teal);">
        <strong style="color: var(--teal); font-size: 13px;">📋 도출 기획안 초안</strong>
        <div id="draftPlanSummary" style="font-size: 12px; line-height: 1.6; margin-top: 6px;"></div>
        <button type="button" id="applyPlanToFormBtn" class="primary" style="width: 100%; margin-top: 10px;">
          ✨ 이 기획안 초안을 입력 폼에 즉시 적용하기
        </button>
      </div>
    </div>
  `);

  const switchTab = (tabId) => {
    const tabs = [
      { btn: $('#tabDialogueBtn'), pane: $('#tabDialogueContent') },
      { btn: $('#tabAffinityBtn'), pane: $('#tabAffinityContent') },
      { btn: $('#tabSyntheticBtn'), pane: $('#tabSyntheticContent') }
    ];
    tabs.forEach(t => {
      if (!t.btn || !t.pane) return;
      if (t.btn.id === tabId) {
        t.btn.style.color = 'var(--navy)';
        t.btn.style.borderBottom = '2px solid var(--teal)';
        t.btn.style.fontWeight = '700';
        t.pane.style.display = 'block';
      } else {
        t.btn.style.color = 'var(--muted)';
        t.btn.style.borderBottom = 'none';
        t.btn.style.fontWeight = '600';
        t.pane.style.display = 'none';
      }
    });
  };

  $('#tabDialogueBtn')?.addEventListener('click', () => switchTab('tabDialogueBtn'));
  $('#tabAffinityBtn')?.addEventListener('click', () => switchTab('tabAffinityBtn'));
  $('#tabSyntheticBtn')?.addEventListener('click', () => switchTab('tabSyntheticBtn'));

  let latestDraftPlan = null;
  let modalDialogue = [];

  const bindDraftPlan = (p) => {
    latestDraftPlan = p;
    const draftArea = $('#draftPlanSummary');
    if (!draftArea || !p) return;
    draftArea.innerHTML = `
      <div><b>• 목표:</b> ${esc(p.goal)}</div>
      <div><b>• 대상:</b> ${esc(p.target_audience)} (${esc(p.target_count)})</div>
      <div><b>• 예산:</b> ${esc(p.total_budget)}</div>
      <div><b>• 일정:</b> ${esc(p.schedule)}</div>
    `;

    $('#applyPlanToFormBtn').onclick = () => {
      const form = $('#planningForm');
      if (form && latestDraftPlan) {
        if (latestDraftPlan.goal) form.querySelector('[name="goal"]').value = latestDraftPlan.goal;
        if (latestDraftPlan.target_audience) form.querySelector('[name="target_audience"]').value = latestDraftPlan.target_audience;
        if (latestDraftPlan.target_count) form.querySelector('[name="target_count"]').value = latestDraftPlan.target_count;
        if (latestDraftPlan.total_budget) form.querySelector('[name="total_budget"]').value = latestDraftPlan.total_budget;
        if (latestDraftPlan.schedule) form.querySelector('[name="schedule"]').value = latestDraftPlan.schedule;
      }
      toast('기획안 초안이 입력 폼에 반영되었습니다!');
      $('#modal').close();
    };
  };

  // 1) 3R 토론 실행
  $('#brainstormForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#startBrainstormBtn');
    btn.disabled = true;
    const selectedRounds = parseInt($('#modalRoundsSelect')?.value || '3', 10);
    btn.textContent = `3인 에이전트 ${selectedRounds}R 회의 진행 중...`;

    const fd = new FormData(e.target);
    const payload = {
      topic: fd.get('topic')?.trim() || '',
      target: fd.get('target')?.trim() || '',
      budget: fd.get('budget')?.trim() || '',
      rounds: selectedRounds
    };

    try {
      const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
      const resArea = $('#brainstormResultArea');
      const feed = $('#dialogueFeed');
      
      if (resArea && feed) {
        resArea.style.display = 'block';
        feed.innerHTML = '';
        switchTab('tabDialogueBtn');
        modalDialogue = res.dialogue || [];
        
        await renderModalDialogueCards(modalDialogue, feed, 0);
        bindDraftPlan(res.draft_plan);
      }
    } catch (err) {
      alert(err.message || '브레인스토밍 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 멀티 에이전트 실시간 토론 개시';
    }
  };

  // 모달 내 대화 카드 순차 렌더러
  async function renderModalDialogueCards(messages, feed, startIdx = 0) {
    const roundTitles = {
      1: '🥊 [1라운드: 입론 & 맹점 폭로] 전략 입론 vs 예산 현실성 vs 평가 변별력 교차 검증',
      2: '⚡ [2라운드: 교차 반론 & 절충안] 상호 비판 수용 및 2단계 사다리형 대안 공방',
      3: '🤝 [3라운드: 조건부 수용 & 합의] 예산 안전장치·평가지표 결합 1차 의결',
      4: '⚖️ [4라운드: 심화 공방] 부정수급 환수 및 성실실패 소명 규정',
      5: '🎯 [5라운드: 심화 공방] 로컬 및 재창업 20% 쿼터제 심의',
      6: '🌐 [6라운드: 심화 공방] 공공조달 사후관리 마일스톤 연계',
      7: '📜 [7라운드: 최종 의결] 3인 만장일치 완결형 기획안 공식 서명 선포'
    };

    let lastRound = 0;
    feed.querySelectorAll('[data-r]').forEach(el => {
      const r = parseInt(el.getAttribute('data-r'), 10);
      if (r > lastRound) lastRound = r;
    });

    for (let i = startIdx; i < messages.length; i++) {
      const d = messages[i];
      const rNum = d.round || 1;
      if (rNum !== lastRound) {
        lastRound = rNum;
        const rh = document.createElement('div');
        rh.setAttribute('data-r', lastRound);
        rh.style.cssText = 'padding: 4px 8px; font-weight: 700; font-size: 11px; color: var(--navy); background: #e2e8f0; border-radius: 4px; margin: 6px 0 2px 0; border-left: 3px solid var(--navy);';
        rh.textContent = roundTitles[rNum] || `[심의 라운드 ${rNum}]`;
        feed.appendChild(rh);
      }

      const card = document.createElement('div');
      const isStrat = d.role.includes('전략');
      const isBudg = d.role.includes('예산');
      const bColor = isStrat ? 'var(--teal)' : isBudg ? '#eab308' : '#6366f1';
      card.style.cssText = `background: #fff; padding: 9px 11px; border-radius: 6px; border-left: 4px solid ${bColor}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; animation: fadeIn 0.25s ease;`;
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px;">
          <span style="font-weight: 700; font-size: 11.5px; color: var(--navy);">${d.avatar || '🤖'} ${esc(d.role)}</span>
          <span class="badge" style="font-size: 9.5px;">Round ${rNum}</span>
        </div>
        <div style="font-size: 11.5px; line-height: 1.5; color: #1e293b;">${esc(d.message)}</div>
      `;
      feed.appendChild(card);
      feed.scrollTop = feed.scrollHeight;
      await new Promise(r => setTimeout(r, 120));
    }
  }

  // 모달 내 조기 종료(단축) 핸들러
  $('#btnModalEarlyStop')?.addEventListener('click', async () => {
    if (!modalDialogue || modalDialogue.length === 0) {
      alert('먼저 토론을 개시해 주세요.');
      return;
    }
    if (!confirm('현 시점 논의를 바탕으로 토론을 즉시 종료하고 기획안 합의를 의결하시겠습니까?')) return;
    const formEl = $('#brainstormForm');
    const fd = formEl ? new FormData(formEl) : null;
    const btn = $('#btnModalEarlyStop');
    btn.disabled = true;
    btn.textContent = '조기 의결 중...';
    try {
      const res = await post(`/api/projects/${state.p}/planning/brainstorm`, {
        topic: fd?.get('topic')?.trim() || '',
        target: fd?.get('target')?.trim() || '',
        budget: fd?.get('budget')?.trim() || '',
        existing_messages: modalDialogue,
        early_stop: true
      });
      const startIdx = modalDialogue.length;
      modalDialogue = res.dialogue || [];
      await renderModalDialogueCards(modalDialogue, $('#dialogueFeed'), startIdx);
      bindDraftPlan(res.draft_plan);
      toast('🛑 토론이 조기 종료되고 기획안이 의결되었습니다.');
    } catch (err) {
      alert(err.message || '조기 종료 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🛑 즉시 조기 종료 및 의결';
    }
  });

  // 모달 내 연장(+1R, +2R) 핸들러
  const handleModalExtension = async (extCount) => {
    if (!modalDialogue || modalDialogue.length === 0) {
      alert('먼저 토론을 개시해 주세요.');
      return;
    }
    const formEl = $('#brainstormForm');
    const fd = formEl ? new FormData(formEl) : null;
    const btn = extCount === 2 ? $('#btnModalNextTwoRounds') : $('#btnModalNextRound');
    if (btn) {
      btn.disabled = true;
      btn.textContent = extCount === 2 ? '+2R 진행 중...' : '+1R 속개 중...';
    }
    try {
      const res = await post(`/api/projects/${state.p}/planning/brainstorm`, {
        topic: fd?.get('topic')?.trim() || '',
        target: fd?.get('target')?.trim() || '',
        budget: fd?.get('budget')?.trim() || '',
        existing_messages: modalDialogue,
        extension_rounds: extCount
      });
      const startIdx = modalDialogue.length;
      modalDialogue = res.dialogue || [];
      await renderModalDialogueCards(modalDialogue, $('#dialogueFeed'), startIdx);
      bindDraftPlan(res.draft_plan);
      toast(`심화 라운드(${res.rounds_completed}R) 토론이 이어졌습니다.`);
    } catch (err) {
      alert(err.message || '추가 라운드 실패');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = extCount === 2 ? '⏩ +2R 심화' : '⚡ +1R 속개';
      }
    }
  };
  $('#btnModalNextRound')?.addEventListener('click', () => handleModalExtension(1));
  $('#btnModalNextTwoRounds')?.addEventListener('click', () => handleModalExtension(2));

  // 2) 서비스디자인 툴킷 & 합성사용자 FGI 실행
  $('#startServiceDesignBtn')?.addEventListener('click', async () => {
    const formEl = $('#brainstormForm');
    const fd = new FormData(formEl);
    const payload = {
      topic: fd.get('topic')?.trim() || '',
      target: fd.get('target')?.trim() || '',
      budget: fd.get('budget')?.trim() || ''
    };
    if (!payload.topic) {
      alert('사업 기획 어젠다를 입력해주세요.');
      return;
    }

    const btn = $('#startServiceDesignBtn');
    btn.disabled = true;
    btn.textContent = 'FGI 패널 & 어피니티 분석 가동 중...';

    try {
      const res = await post(`/api/projects/${state.p}/planning/service-design`, payload);
      const resArea = $('#brainstormResultArea');
      resArea.style.display = 'block';

      // (A) 어피니티 다이어그램 렌더링 (가로형 횡스크롤 캔버스)
      const affBoard = $('#affinityBoard');
      if (affBoard && res.affinity_clusters) {
        affBoard.innerHTML = res.affinity_clusters.map(c => `
          <div style="flex: 0 0 280px; max-width: 300px; background: #ffffff; border: 1px solid ${c.border_color || '#cbd5e1'}; border-top: 4px solid ${c.border_color || 'var(--teal)'}; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
            <div style="font-weight: 700; font-size: 12px; color: var(--navy); display: flex; align-items: center; justify-content: space-between;">
              <span>${esc(c.theme || c.cluster || '')}</span>
              <span class="badge" style="background: ${(c.border_color || '#0d9488')}20; color: ${c.border_color || '#0d9488'}; font-size: 10px;">${(c.cards || []).length}장</span>
            </div>
            ${c.summary ? `<div style="font-size: 11px; color: var(--muted); line-height: 1.35; font-style: italic;">📌 ${esc(c.summary)}</div>` : ''}
            <div style="display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow-y: auto; padding: 2px;">
              ${(c.cards || []).map(card => {
                const role = typeof card === 'string' ? '' : (card.role || card.author || '');
                const content = typeof card === 'string' ? card : (card.content || '');
                const code = card.code || '';
                return `
                  <div style="background: ${card.color || '#fef9c3'}; border: 1px solid rgba(0,0,0,0.08); padding: 7px 9px; border-radius: 4px; font-size: 11px; line-height: 1.4; color: #1e293b; box-shadow: 1px 2px 4px rgba(0,0,0,0.05);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                      ${code ? `<span style="font-weight: 800; font-size: 9px; color: #312e81;">#${esc(code)}</span>` : ''}
                      ${role ? `<span style="font-weight: 600; font-size: 9.5px; color: #475569;">${esc(role)}</span>` : ''}
                    </div>
                    <div>${esc(content)}</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `).join('');
      }

      // (B) 합성사용자 FGI 패널 렌더링
      const synFeed = $('#syntheticUsersFeed');
      if (synFeed && res.synthetic_users) {
        synFeed.innerHTML = res.synthetic_users.map(u => {
          const score = u.barrier_score ?? u.hurdle_score ?? 3.5;
          const scoreText = typeof score === 'number' && score <= 5 ? `${score} / 5.0` : `${score}점`;
          const hurdleColor = score >= 4 || score >= 80 ? '#ef4444' : score >= 3 || score >= 60 ? '#f59e0b' : '#10b981';
          return `
            <div style="background: #ffffff; border: 1px solid var(--border); border-radius: 6px; padding: 12px; display: flex; flex-direction: column; gap: 8px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span style="font-weight: 700; font-size: 13px; color: var(--navy);">
                  ${u.avatar || '👤'} ${esc(u.name)}
                  ${u.tag ? `<span class="badge" style="font-size: 10px; margin-left: 6px;">${esc(u.tag)}</span>` : ''}
                </span>
                <span class="badge" style="background: ${hurdleColor}15; color: ${hurdleColor}; font-weight: 700; font-size: 11px;">
                  체감 지원 장벽 ${scoreText}
                </span>
              </div>
              ${u.sentiment ? `<div style="font-size: 11px; color: var(--muted);">태도: <b>${esc(u.sentiment)}</b></div>` : ''}
              
              <!-- FGI 인터뷰 따옴표 -->
              <div style="background: #fdfbf7; border-left: 3px solid #f59e0b; padding: 8px 10px; font-style: italic; font-size: 12px; color: #1e293b; border-radius: 4px;">
                "${esc(u.quote || u.fgi_quote || '')}"
              </div>

              <!-- 제언/개선요구 -->
              ${u.suggestion ? `
                <div style="background: #eff6ff; border: 1px dashed #93c5fd; padding: 6px 8px; border-radius: 4px; font-size: 11px; color: #1e40af;">
                  <b>💡 개선 요구:</b> ${esc(u.suggestion)}
                </div>
              ` : ''}
            </div>
          `;
        }).join('');
      }

      // 기본적으로 어피니티 다이어그램 탭 활성화
      switchTab('tabAffinityBtn');

      // 기획안 바인딩
      if (res.draft_plan) {
        bindDraftPlan(res.draft_plan);
      }

      toast('서비스디자인 분석 및 합성사용자 FGI가 완료되었습니다!');
    } catch (err) {
      alert(err.message || '서비스디자인 분석 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🧩 서비스디자인 툴킷 & 합성사용자 FGI';
    }
  });
}

function openUploadCommonDocModal() {
  dialog(`
    <h2>총괄 공통 지침서 등록</h2>
    <form id="uploadCommonDocForm" class="stack">
      <label>문서 분류
        <select name="category" required>
          <option value="운영지침">운영지침</option>
          <option value="모집공고">모집공고문</option>
          <option value="평가지침">평가지침</option>
          <option value="서식양식">서식양식</option>
        </select>
      </label>

      <label>문서 파일 선택 (PDF, HWPX, DOCX, TXT)
        <input type="file" name="file" required accept=".pdf,.hwpx,.docx,.txt">
      </label>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitUploadCommonDocBtn" class="primary">문서 업로드</button>
      </div>
    </form>
  `);

  $('#uploadCommonDocForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitUploadCommonDocBtn');
    btn.disabled = true;
    btn.textContent = '업로드 및 파싱 중...';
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
      toast('공통 지침 문서가 업로드되었습니다.');
      $('#modal').close();
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 업로드';
      alert(err.message);
    }
  };
}
