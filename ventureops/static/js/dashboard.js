/**
 * ventureops/static/js/dashboard.js
 * 총괄 대시보드 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('dashboard');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = `
      ${title('ENTERPRISE LOCAL AI', '사내 창업지원사업 AI 운영체계', '첫 번째 메인 총괄 사업을 등록하고 프로세스를 시작하세요.')}
      <div class="hero">
        <div>
          <h2>메인 총괄 사업 등록하기</h2>
          <p class="muted">연간 사업계획과 공통 지침을 관리할 총괄 사업을 먼저 생성하세요.<br>이후 분과별 서브 트랙(1차, 2차, 딥테크 등)을 추가할 수 있습니다.</p>
          <button type="button" class="primary" id="dashNewProjHeroBtn">＋ 새 메인 사업 만들기</button>
        </div>
        <div class="hero-icon">✧</div>
      </div>
    `;
    $('#dashNewProjHeroBtn')?.addEventListener('click', newProjectModal);
    return;
  }

  const proj = d.project;
  const isMain = !proj.parent_id;
  const docs = (d.documents || []).filter(x => x.allowed);
  const runs = d.runs || [];
  const criteria = d.criteria ? d.criteria[0] : null;
  const plan = proj.planning || {};
  const subprojects = d.subprojects || [];
  const applicantDocs = docs.filter(x => x.applicant);
  const applicantCount = new Set(applicantDocs.map(x => x.applicant)).size;

  let subprojectSection = '';
  if (isMain) {
    subprojectSection = `
      <div class="card" style="margin-top: 20px;">
        <div class="card-head">
          <div>
            <h2>산하 서브 트랙 사업 목록 <span class="badge teal">${subprojects.length}개 트랙</span></h2>
            <p class="muted" style="margin:0;">메인 총괄 사업 아래 등록된 세부 사업들입니다. 클릭하면 해당 트랙으로 이동합니다.</p>
          </div>
          <button type="button" class="primary" id="dashAddSubProjBtn">＋ 새 서브 트랙 추가</button>
        </div>
        ${subprojects.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>서브 트랙명</th>
                  <th>기획 상태</th>
                  <th>접수 현황</th>
                  <th>서류 검토 현황</th>
                  <th>작업</th>
                </tr>
              </thead>
              <tbody>
                ${subprojects.map(s => `
                  <tr>
                    <td>
                      <strong>${esc(s.name)}</strong>
                      <small>${esc(s.description || '설명 없음')}</small>
                    </td>
                    <td>${s.planning_status === 'approved' ? badge('기획 확정', 'good') : badge('기획 중', 'warn')}</td>
                    <td><b>${s.applicants_count}</b>명 접수 <small>${s.documents_count}개 파일</small></td>
                    <td>
                      ${s.runs_count > 0 ? `${badge(s.approved_runs + '/' + s.runs_count + '건 승인', s.approved_runs === s.runs_count ? 'good' : 'warn')}` : '<span class="muted">미실행</span>'}
                    </td>
                    <td>
                      <button type="button" class="ghost" onclick="setProject('${s.id}'); location.href='/dashboard?p=${s.id}';">트랙 관리 바로가기 ↗</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : empty('아직 등록된 서브 트랙이 없습니다.', '이 총괄 사업 아래 세부 트랙(예: 1차 트랙, 2차 트랙)을 만들어 보세요.', '<button type="button" class="primary" id="dashAddSubEmptyBtn">＋ 첫 서브 트랙 만들기</button>')}
      </div>
    `;
  }

  main.innerHTML = `
    ${title(
      isMain ? 'MAIN PROGRAM OVERVIEW' : 'SUB TRACK WORKSPACE',
      proj.name,
      isMain ? '총괄 사업 및 산하 서브 트랙의 진행 현황을 조망합니다.' : `상위 총괄: ${esc(d.parent?.name || '')} · 세부 사업 업무 공간`,
      `<div class="row" style="gap: 8px;">
        <button type="button" id="dashEditProjBtn" class="outline">✎ 사업 정보 수정</button>
        <button type="button" class="primary" onclick="location.href='/planning?p=' + encodeURIComponent(state.p)">01 사업기획 바로가기 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('dashboard')}

    ${proj.local_folder ? `
      <div class="note" style="margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center; background: #f0f7f5; border-color: var(--teal-light);">
        <div>
          <b style="color: var(--teal-dark);">📁 로컬 PC 보관 폴더:</b> <code style="background: rgba(0,0,0,0.06); padding: 2px 6px; border-radius: 4px;">${esc(proj.local_folder)}</code><br>
          <small class="muted">이 사업에 등록되는 모든 공고 및 신청 서류 원본이 해당 폴더에 실시간 자동 백업됩니다.</small>
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="ghost" id="copyFolderBtn" style="white-space: nowrap; border:1px solid var(--border);">📋 경로 복사</button>
          <button type="button" class="outline" id="dashChangeFolderBtn" style="white-space: nowrap;">📁 폴더 변경</button>
        </div>
      </div>
    ` : `
      <div class="note" style="margin-bottom: 16px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <b>📁 로컬 보관 폴더:</b> <span class="muted">지정되지 않음 (기본 내부 데이터베이스에만 저장)</span><br>
          <small class="muted">내 PC의 특정 작업 폴더로 서류 원본을 자동 백업하려면 폴더를 지정해 보세요.</small>
        </div>
        <button type="button" class="outline" id="dashSetFolderBtn" style="white-space: nowrap;">📁 로컬 폴더 지정</button>
      </div>
    `}

    <div class="stats">
      <div class="stat" onclick="location.href='/planning?p=' + encodeURIComponent(state.p)" style="cursor:pointer;">
        <label>01 사업기획</label>
        <strong>${plan.status === 'approved' ? '확정' : '작성중'}</strong>
        <small>${plan.target_count || '선발규모 미정'}</small>
      </div>
      <div class="stat" onclick="location.href='/criteria?p=' + encodeURIComponent(state.p)" style="cursor:pointer;">
        <label>02 검토 기준</label>
        <strong>${criteria ? 'v' + criteria.version : '미확정'}</strong>
        <small>${criteria ? criteria.required.length + '개 서류 대조' : '공고 기준 필요'}</small>
      </div>
      <div class="stat" onclick="location.href='/applicants?p=' + encodeURIComponent(state.p)" style="cursor:pointer;">
        <label>03 신청자 접수</label>
        <strong>${applicantCount}<small> 명</small></strong>
        <small>${applicantDocs.length}개 서류 보관</small>
      </div>
      <div class="stat" onclick="location.href='/runs?p=' + encodeURIComponent(state.p)" style="cursor:pointer;">
        <label>04 서류 검토</label>
        <strong>${runs.filter(r => r.status === 'review').length}<small> 대기</small></strong>
        <small>${runs.filter(r => r.status === 'approved').length}건 승인 완료</small>
      </div>
    </div>

    ${subprojectSection}

    <div class="grid" style="margin-top: 20px;">
      <section class="card">
        <div class="card-head">
          <h2>신청자 접수 및 검토 현황</h2>
          <button type="button" onclick="location.href='/applicants?p=' + encodeURIComponent(state.p)">접수 관리 전체보기 ↗</button>
        </div>
        ${renderApplicantMatrixSummary(d, 5)}
      </section>

      <section class="card">
        <div class="card-head">
          <h2>최근 AI 검토 작업</h2>
          <button type="button" onclick="location.href='/runs?p=' + encodeURIComponent(state.p)">검토함 ↗</button>
        </div>
        ${runList(runs.slice(0, 4))}
        <div class="note" style="margin-top: 14px;">
          ${state.health.ollama ? '● Ollama 로컬 LLM 연결됨' : '○ Ollama 미연결 (B0 규칙 기반 검토 사용 가능)'}<br>
          <small class="muted">모든 검토는 로컬 PC에서만 실행되며 외부로 전송되지 않습니다.</small>
        </div>
      </section>
    </div>
  `;

  $('#dashEditProjBtn')?.addEventListener('click', editProjectModal);
  $('#dashSetFolderBtn')?.addEventListener('click', editProjectModal);
  $('#dashChangeFolderBtn')?.addEventListener('click', editProjectModal);
  $('#dashAddSubProjBtn')?.addEventListener('click', newSubProjectModal);
  $('#dashAddSubEmptyBtn')?.addEventListener('click', newSubProjectModal);

  $('#copyFolderBtn')?.addEventListener('click', () => {
    if (proj.local_folder) {
      navigator.clipboard.writeText(proj.local_folder);
      toast('폴더 경로가 클립보드에 복사되었습니다.');
    }
  });
});
