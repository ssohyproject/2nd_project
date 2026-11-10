/**
 * ventureops/static/js/settlement.js
 * 06 사후 결과보고 및 정산 보조 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('settlement');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  main.innerHTML = `
    ${title(
      'STEP 06 · SETTLEMENT & REPORT',
      '사업 결과보고 및 성과 분석 회의실',
      '사업 수행 결과와 예산 집행 내역을 종합하고, <b>3인 전문 에이전트 토론</b>을 통해 차년도 개선 보고서를 도출합니다.',
      `<div class="row" style="gap: 8px;">
        <a href="/api/projects/${state.p}/settlement/export" download class="button primary" style="padding: 8px 14px; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
          📄 결과보고서 DOCX 다운로드
        </a>
      </div>`
    )}

    ${renderWorkflowStepper('settlement')}

    <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 20px;">
      <div class="card stack">
        <h2>🤖 결과보고서 종합 성과 회의실 (Chamber)</h2>
        <p class="muted">기획 단계의 목표(목적, 예산, 목표 팀 수)와 실제 선발·수행 실적을 종합하여 3인의 전문 에이전트가 다각도의 성과 분석을 수행합니다.</p>
        <div class="checklist" style="margin: 12px 0;">
          <div><b>1</b><span>실적 집계관: 계획 대 실적 비교표 및 정량 달성률 산출</span></div>
          <div><b>2</b><span>원인 분석관: 우수 성과 팀과 부진 팀의 차이점 입체 분석</span></div>
          <div><b>3</b><span>차년도 제언관: 공고 규정 및 지원 구조 개정 권고안 도출</span></div>
        </div>
        <button type="button" class="primary" id="startSettlementAnalysisBtn" style="width: 100%; margin-top: 10px; background: var(--teal); border-color: var(--teal);">
          🚀 AI 종합 성과 분석 회의 시작
        </button>

        <div id="settlementFeedArea" style="display: none; margin-top: 14px; border-top: 1px solid var(--border); padding-top: 12px;">
          <h3 style="font-size: 13px; margin: 0 0 8px 0;">💬 성과 심의 회의록</h3>
          <div id="settlementDialogueList" style="display: flex; flex-direction: column; gap: 8px; max-height: 220px; overflow-y: auto;"></div>
        </div>
      </div>

      <div class="card stack">
        <h2>예산 정산 및 증빙 검증 (결정론적 산술 원칙)</h2>
        <p class="muted">예산 비목별 집행 내역(XLSX)을 대조하고 산술 계산을 파이썬 코드로 검증합니다.</p>
        <div class="note" style="margin-top: 12px;">
          <b>결정론적 계산 원칙:</b> 예산 합계와 증빙 잔액 계산은 LLM에 맡기지 않고 순수 파이썬 코드로 0원 단위 오차 없이 검증합니다.
        </div>
        <div class="checklist" style="margin-top: 14px;">
          <div><b>✓</b><span>정부지원금 + 자부담금 = 총사업비 일치 여부 검증 (04 단계 연계)</span></div>
          <div><b>✓</b><span>심사용 1페이지 요약표(One-Pager)와 연계된 최종 집계</span></div>
        </div>
      </div>
    </div>
  `;

  $('#startSettlementAnalysisBtn')?.addEventListener('click', async () => {
    const btn = $('#startSettlementAnalysisBtn');
    btn.disabled = true;
    btn.textContent = '3인 에이전트 성과 회의 진행 중...';

    try {
      const res = await post(`/api/projects/${state.p}/settlement/analyze`, {});
      const feedArea = $('#settlementFeedArea');
      const list = $('#settlementDialogueList');
      if (feedArea && list) {
        feedArea.style.display = 'block';
        list.innerHTML = '';

        const roundTitles = {
          1: '📊 [1라운드] 사업 정량 실적 보고 및 집행률 점검',
          2: '🔍 [2라운드] 미달/초과 원인 규명 및 현장성 비판',
          3: '💡 [3라운드] 차년도 사업 지침 개정 및 성과 합의 의결'
        };

        let currentRound = 0;
        for (const d of (res.dialogue || [])) {
          const rNum = d.round || 1;
          if (rNum !== currentRound) {
            currentRound = rNum;
            const rHeader = document.createElement('div');
            rHeader.style.cssText = 'padding: 4px 8px; font-weight: 700; font-size: 11px; color: var(--navy); background: #e2e8f0; border-radius: 4px; margin: 4px 0;';
            rHeader.textContent = roundTitles[rNum] || `[라운드 ${rNum}]`;
            list.appendChild(rHeader);
          }

          const card = document.createElement('div');
          const isReporter = d.role.includes('집계');
          const isAnalyst = d.role.includes('분석');
          const borderColor = isReporter ? 'var(--teal)' : isAnalyst ? '#eab308' : '#6366f1';
          card.style.cssText = `background: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid ${borderColor}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; font-size: 12px;`;
          card.innerHTML = `
            <div style="font-weight: 700; margin-bottom: 4px; color: var(--navy);">${d.avatar || '🤖'} ${esc(d.role)}</div>
            <div style="line-height: 1.5; color: #334155;">${esc(d.message)}</div>
          `;
          list.appendChild(card);
        }
      }
      toast('종합 성과 분석 회의가 완료되었습니다.');
    } catch (err) {
      alert(err.message || '성과 분석 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 AI 종합 성과 분석 회의 시작';
    }
  });
});
