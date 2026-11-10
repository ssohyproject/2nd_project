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
      '사업 결과보고 및 정산 보조',
      '사업 수행 결과와 예산 집행 내역을 점검하고 최종 보고서를 마감합니다.'
    )}

    ${renderWorkflowStepper('settlement')}

    <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 20px;">
      <div class="card stack">
        <h2>사업 결과보고서 초안 지원</h2>
        <p class="muted">기획 단계의 목표(목적, 예산, 목표 팀 수)와 실제 선발·수행 실적을 종합한 DOCX 결과보고서 초안을 준비합니다.</p>
        <div class="checklist" style="margin: 12px 0;">
          <div><b>1</b><span>기획 대 실적 비교표 자동 구성</span></div>
          <div><b>2</b><span>선발팀 사업화 성과 요약</span></div>
          <div><b>3</b><span>최종 결과보고서 DOCX 출력</span></div>
        </div>
        <button type="button" class="outline" disabled style="width: 100%; margin-top: 10px;">결과보고서 생성 (수행 마감 후 활성화)</button>
      </div>

      <div class="card stack">
        <h2>예산 정산 및 증빙 검증 (후속 PoC)</h2>
        <p class="muted">예산 비목별 집행 내역(XLSX)을 대조하고 산술 계산을 파이썬 코드로 검증합니다.</p>
        <div class="note" style="margin-top: 12px;">
          <b>결정론적 계산 원칙:</b> 예산 합계와 증빙 잔액 계산은 LLM에 맡기지 않고 순수 파이썬 코드로 0원 단위 오차 없이 검증합니다.
        </div>
      </div>
    </div>
  `;
});
