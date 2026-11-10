/**
 * ventureops/static/js/selection.js
 * 05 선정 · 선발 및 평가 집계 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('selection');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const runs = d.runs || [];
  const approvedRuns = runs.filter(r => r.status === 'approved');

  main.innerHTML = `
    ${title(
      'STEP 05 · SELECTION',
      '선정 · 선발 및 평가 집계',
      '서류 검토가 승인된 후보자를 대상으로 평가위원 점수를 취합하고 최종 선발을 확정합니다.',
      `<button type="button" class="primary" onclick="location.href='/settlement?p=' + encodeURIComponent(state.p)">다음 단계: 06 정산 및 결과보고로 ↗</button>`
    )}

    ${renderWorkflowStepper('selection')}

    <div class="card">
      <div class="card-head">
        <h2>서류 검토 완료 대상자 <span class="badge good">${approvedRuns.length}명 승인</span></h2>
      </div>
      <div class="note" style="margin-bottom: 16px;">
        <b>원칙 준수:</b> 청년 예비 창업자의 최종 합격·탈락은 AI가 단독 결정하지 않습니다. AI는 서류 검토표와 원문 근거만을 제공하며, 선발은 공고된 심사 기준에 따라 사람이 최종 판단합니다.
      </div>

      ${approvedRuns.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>신청자 식별자</th>
                <th>검토 승인 일시</th>
                <th>승인 담당자</th>
                <th>확인된 사업 아이템</th>
                <th>평가 집계 상태</th>
                <th>작업</th>
              </tr>
            </thead>
            <tbody>
              ${approvedRuns.map(r => `
                <tr>
                  <td><b>${esc(r.applicant)}</b></td>
                  <td>${date(r.decision?.at)}</td>
                  <td>${esc(r.decision?.actor)}</td>
                  <td>${esc(r.decision?.values?.['사업 아이템'] || r.result?.fields?.find(f => f.name.includes('아이템'))?.value || '확인됨')}</td>
                  <td>${badge('심사 대상 확정', 'good')}</td>
                  <td>
                    <a href="/api/projects/${state.p}/export/run/${r.id}" download class="button ghost" style="padding: 3px 8px; font-size: 11px; border: 1px solid var(--border);">검토표 DOCX</a>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : empty('아직 서류 검토 승인이 완료된 신청자가 없습니다.', '04 단계에서 서류 검토를 진행하고 승인해 주세요.', `<button class="primary" onclick="location.href='/runs?p=' + encodeURIComponent(state.p)">04 AI 서류 검토 바로가기</button>`)}
    </div>
  `;
});
