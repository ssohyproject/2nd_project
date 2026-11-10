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
      '사업 목적, 선발 규모, 예산, 일정을 정의하고 사업계획서 초안을 확정합니다.',
      `<div class="row" style="gap: 8px;">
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
});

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
