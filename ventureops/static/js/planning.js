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
    <h2>🤖 AI 기획 브레인스토밍 토론실 (Chamber)</h2>
    <p class="muted" style="margin: 0 0 12px 0; font-size: 13px;">
      <b>3인의 전문 페르소나 에이전트</b>(전략 기획관, 예산·행정 심의관, 평가지표 설계관)가 회의를 열어 최적의 사업 추진 계획을 도출합니다.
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

      <div class="row" style="justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        <button type="submit" id="startBrainstormBtn" class="primary" style="background: var(--teal); border-color: var(--teal);">
          🚀 전문 에이전트 실시간 토론 시작
        </button>
      </div>
    </form>

    <div id="brainstormResultArea" style="display: none; margin-top: 16px; border-top: 1px solid var(--border); padding-top: 14px;">
      <h3 style="margin: 0 0 10px 0; font-size: 14px;">💬 에이전트 간 토론 회의록 피드</h3>
      <div id="dialogueFeed" style="display: flex; flex-direction: column; gap: 10px; max-height: 240px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);"></div>

      <div class="card" style="margin-top: 12px; padding: 12px; background: #f2f8f5; border: 1px solid var(--teal);">
        <strong style="color: var(--teal); font-size: 13px;">📋 토론 합의 기획안 초안 도출</strong>
        <div id="draftPlanSummary" style="font-size: 12px; line-height: 1.6; margin-top: 6px;"></div>
        <button type="button" id="applyPlanToFormBtn" class="primary" style="width: 100%; margin-top: 10px;">
          ✨ 이 기획안 초안을 입력 폼에 즉시 적용하기
        </button>
      </div>
    </div>
  `);

  $('#brainstormForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#startBrainstormBtn');
    btn.disabled = true;
    btn.textContent = '3인 에이전트 회의 진행 중...';

    const fd = new FormData(e.target);
    const payload = {
      topic: fd.get('topic')?.trim() || '',
      target: fd.get('target')?.trim() || '',
      budget: fd.get('budget')?.trim() || ''
    };

    try {
      const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
      
      const resArea = $('#brainstormResultArea');
      const feed = $('#dialogueFeed');
      const draftArea = $('#draftPlanSummary');
      
      if (resArea && feed && draftArea) {
        resArea.style.display = 'block';
        feed.innerHTML = '';
        
        const roundTitles = {
          1: '🥊 [1라운드] 전략 입론 및 현실성·변별력 교차 검증',
          2: '⚡ [2라운드] 상호 비판 수용 및 사다리형 절충안 도출',
          3: '🤝 [3라운드] 부문별 합의 및 최종 기획안 의결'
        };

        let currentRound = 0;
        for (const d of res.dialogue) {
          const rNum = d.round || 1;
          if (rNum !== currentRound) {
            currentRound = rNum;
            const rHeader = document.createElement('div');
            rHeader.style.cssText = 'padding: 4px 8px; font-weight: 700; font-size: 11px; color: var(--navy); background: #e2e8f0; border-radius: 4px; margin: 4px 0;';
            rHeader.textContent = roundTitles[rNum] || `[라운드 ${rNum}]`;
            feed.appendChild(rHeader);
          }

          const card = document.createElement('div');
          const isStrategy = d.role.includes('전략');
          const isBudget = d.role.includes('예산');
          const borderColor = isStrategy ? 'var(--teal)' : isBudget ? '#eab308' : '#6366f1';
          card.style.cssText = `background: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid ${borderColor}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; animation: fadeIn 0.3s ease;`;
          card.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span style="font-weight: 700; font-size: 12px; color: var(--navy);">${d.avatar} ${esc(d.role)}</span>
              <span class="badge" style="font-size: 10px;">Round ${rNum}</span>
            </div>
            <div style="font-size: 12px; line-height: 1.55; color: #1e293b;">
              ${esc(d.message)}
            </div>
          `;
          feed.appendChild(card);
          feed.scrollTop = feed.scrollHeight;
          // 회의 피드 순차 출력 애니메이션 효과
          await new Promise(resolve => setTimeout(resolve, 180));
        }

        const p = res.draft_plan;
        draftArea.innerHTML = `
          <div><b>• 목표:</b> ${esc(p.goal)}</div>
          <div><b>• 대상:</b> ${esc(p.target_audience)} (${esc(p.target_count)})</div>
          <div><b>• 예산:</b> ${esc(p.total_budget)}</div>
          <div><b>• 일정:</b> ${esc(p.schedule)}</div>
        `;

        $('#applyPlanToFormBtn').onclick = () => {
          const form = $('#planningForm');
          if (form) {
            if (p.goal) form.querySelector('[name="goal"]').value = p.goal;
            if (p.target_audience) form.querySelector('[name="target_audience"]').value = p.target_audience;
            if (p.target_count) form.querySelector('[name="target_count"]').value = p.target_count;
            if (p.total_budget) form.querySelector('[name="total_budget"]').value = p.total_budget;
            if (p.schedule) form.querySelector('[name="schedule"]').value = p.schedule;
          }
          toast('기획안 초안이 입력 폼에 반영되었습니다!');
          $('#modal').close();
        };
      }
    } catch (err) {
      alert(err.message || '브레인스토밍 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 전문 에이전트 실시간 토론 시작';
    }
  };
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
