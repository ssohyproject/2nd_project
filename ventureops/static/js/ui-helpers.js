/**
 * ventureops/static/js/ui-helpers.js
 * 공통 UI 템플릿 컴포넌트 헬퍼
 */

function title(kicker, titleText, subText, action = '') {
  const isSub = !!state.data?.project?.parent_id;
  const parentName = state.data?.parent?.name || '';
  const typeBadge = state.data?.project ? (
    isSub 
      ? `<span class="badge teal" style="margin-left: 8px; vertical-align: middle; font-size: 11px;">↳ [서브 트랙] 상위: ${esc(parentName)}</span>`
      : `<span class="badge good" style="margin-left: 8px; vertical-align: middle; font-size: 11px;">🏛 [메인 총괄]</span>`
  ) : '';

  return `
    <div class="title-row">
      <div>
        <div class="eyebrow">${kicker} ${typeBadge}</div>
        <h1>${esc(titleText)}</h1>
        <p class="muted">${subText}</p>
      </div>
      <div>${action}</div>
    </div>
  `;
}

function empty(titleText, subText, action = '') {
  return `
    <div class="empty">
      <b>${titleText}</b>
      <p>${subText}</p>
      ${action ? `<div style="margin-top:14px;">${action}</div>` : ''}
    </div>
  `;
}

function renderWorkflowStepper(currentStep) {
  const d = state.data;
  if (!d) return '';
  const proj = d.project;
  const plan = proj.planning || {};
  const hasPlan = plan.status === 'approved';
  const applicantDocs = (d.documents || []).filter(x => x.allowed && x.applicant);
  const applicantCount = new Set(applicantDocs.map(x => x.applicant)).size;
  const reviewPending = (d.runs || []).filter(r => r.status === 'review').length;
  const approvedCount = (d.runs || []).filter(r => r.status === 'approved').length;

  const isChamberActive = ['chamber', 'planning', 'criteria', 'settlement'].includes(currentStep);
  const isRunsActive = ['runs', 'applicants', 'selection'].includes(currentStep);
  const isSearchActive = ['search', 'documents'].includes(currentStep);

  const hubs = [
    {
      id: 'chamber',
      path: '/chamber',
      icon: '🏛️',
      name: '회의실',
      active: isChamberActive,
      badge: hasPlan ? badge('기획 수립', 'good') : badge('토론 준비', 'teal'),
      desc: '기획 토론 · 합성사용자 FGI · 성과 분석'
    },
    {
      id: 'runs',
      path: '/runs',
      icon: '📋',
      name: '서류대조',
      active: isRunsActive,
      badge: reviewPending > 0 ? badge(`${reviewPending}건 검토대기`, 'warn') : approvedCount > 0 ? badge(`${approvedCount}건 승인`, 'good') : badge(`${applicantCount}명 접수`, ''),
      desc: 'NotebookLM 3-Pane 원문 대조 & 사실기록부'
    },
    {
      id: 'search',
      path: '/search',
      icon: '🔍',
      name: '전체 문서검색함',
      active: isSearchActive,
      badge: badge(`${(d.documents || []).length}건 보관`, ''),
      desc: '규정·공고문·접수서류 실시간 대조 검색'
    }
  ];

  return `
    <div class="workflow-stepper" style="grid-template-columns: repeat(3, 1fr); margin-bottom: 20px; gap: 12px;">
      ${hubs.map(h => `
        <div class="stepper-card ${h.active ? 'active' : ''}" onclick="location.href='${h.path}?p=' + encodeURIComponent(state.p)" style="cursor: pointer; padding: 12px 14px; border-radius: 8px;">
          <div class="stepper-header" style="margin-bottom: 6px;">
            <span style="font-size: 18px;">${h.icon}</span>
            ${h.badge}
          </div>
          <div class="stepper-title" style="font-size: 14px; font-weight: 700;">${h.name}</div>
          <div class="stepper-desc" style="font-size: 11px; color: var(--muted); margin-top: 2px;">${h.desc}</div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderApplicantMatrixSummary(d, limit = 5) {
  const docs = (d.documents || []).filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const criteria = d.criteria?.[0];
  const required = criteria?.required || [];

  if (!applicants.length) {
    return empty('접수된 신청자가 없습니다.', '03 신청 서류 접수 메뉴에서 지원자 서류를 등록하세요.', `<button class="primary" onclick="location.href='/applicants?p=' + encodeURIComponent(state.p)">＋ 서류 등록 바로가기</button>`);
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>신청자 식별자</th>
            <th>1단계: AI 서류 검토</th>
            <th>2단계: 필수 서류 완비</th>
            <th>관리</th>
          </tr>
        </thead>
        <tbody>
          ${applicants.slice(0, limit).map(app => {
            const appDocs = docs.filter(x => x.applicant === app);
            const run = (d.runs || []).filter(r => r.applicant === app).sort((a,b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];
            
            let runStatusHtml = '';
            let checkStatusHtml = '';

            if (!run) {
              runStatusHtml = '<span class="badge" style="background:#e2e8f0; color:#475569;">⚪ AI 미검토</span>';
              checkStatusHtml = '<span class="muted" style="font-size:12px;">⏳ 검토 전</span>';
            } else {
              runStatusHtml = badge(statusMap[run.status] || run.status, run.status === 'approved' ? 'good' : run.status === 'rejected' ? 'bad' : 'warn');
              const checks = run.result?.checks || [];
              const missing = checks.filter(c => c.status !== '제출 확인');
              if (checks.length > 0 && missing.length === 0) {
                checkStatusHtml = badge('완비 (' + checks.length + '건 충족)', 'good');
              } else if (checks.length > 0) {
                checkStatusHtml = badge(missing.length + '건 미비', 'warn');
              } else {
                checkStatusHtml = '<span class="muted">-</span>';
              }
            }

            return `
              <tr>
                <td><b>${esc(app)}</b><small>${appDocs.length}개 서류 제출</small></td>
                <td>${runStatusHtml}</td>
                <td>${checkStatusHtml}</td>
                <td>
                  <button class="primary" onclick="location.href='/applicants?p=' + encodeURIComponent(state.p)">접수 관리 ↗</button>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderApplicantMatrix(d) {
  const docs = (d.documents || []).filter(x => x.allowed && x.applicant);
  const applicants = [...new Set(docs.map(x => x.applicant))];
  const criteria = d.criteria?.[0];
  const required = criteria?.required || [];

  if (!applicants.length) {
    return empty(
      '아직 접수된 신청자가 없습니다.',
      '우측 상단의 [＋ 새 신청자 서류 접수] 버튼을 눌러 지원자 서류를 등록하면, AI 검토와 필수 서류 완비 판정이 자동으로 연계됩니다.',
      '<button type="button" class="primary" id="openUploadApplicantModalBtn">＋ 신청 서류 등록</button>'
    );
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th style="min-width: 140px;">신청자 식별자</th>
            <th>제출 서류 목록</th>
            <th style="min-width: 160px;">1단계: AI 서류 검토</th>
            <th style="min-width: 180px;">2단계: 필수서류 충족 여부 (AI 검증)</th>
            <th style="min-width: 160px;">3단계: 주요 추출 정보</th>
            <th style="text-align: right; min-width: 220px;">작업</th>
          </tr>
        </thead>
        <tbody>
          ${applicants.map(app => {
            const appDocs = docs.filter(x => x.applicant === app);
            const run = (d.runs || []).filter(r => r.applicant === app).sort((a,b) => (b.created_at || '').localeCompare(a.created_at || ''))[0];

            // 1단계 AI 검토 상태
            let runBadgeHtml = '';
            if (!run) {
              runBadgeHtml = `<span class="badge" style="background: #e2e8f0; color: #475569; font-weight: 500;">⚪ AI 검토 대기</span>`;
            } else if (run.status === 'running' || run.status === 'queued') {
              runBadgeHtml = `<span class="badge warn">⏳ 검토 진행 중 (${run.mode})</span>`;
            } else if (run.status === 'approved') {
              runBadgeHtml = `<div class="stack" style="gap:2px;"><span class="badge good">🟢 최종 승인 완료</span><small class="muted">${run.mode} · 기준 v${run.criteria?.version || '-'}</small></div>`;
            } else if (run.status === 'rejected') {
              runBadgeHtml = `<div class="stack" style="gap:2px;"><span class="badge bad">🔴 반려 처리</span><small class="muted">${run.mode}</small></div>`;
            } else if (run.status === 'failed') {
              runBadgeHtml = `<span class="badge bad">⚠️ 검토 실패</span>`;
            } else {
              // review (AI 검토 완료)
              runBadgeHtml = `<div class="stack" style="gap:2px;"><span class="badge warn" style="background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd;">🔵 AI 검토 완료 (대조 대기)</span><small class="muted">${run.mode} · 기준 v${run.criteria?.version || '-'}</small></div>`;
            }

            // 2단계 필수서류 충족 여부 (AI 검토를 거쳐야 확인됨)
            let checkBadgeHtml = '';
            if (!run) {
              checkBadgeHtml = `<span class="muted" style="font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">⏳ AI 검토 전 <span style="font-size: 11px; color:#888;">(검토 후 자동 판정)</span></span>`;
            } else if (run.status === 'running' || run.status === 'queued') {
              checkBadgeHtml = `<span class="muted" style="font-size: 12px;">AI 분석 중...</span>`;
            } else if (!required.length) {
              checkBadgeHtml = `<span class="muted">검토 기준 미설정</span>`;
            } else {
              const checks = run.result?.checks || [];
              const passed = checks.filter(c => c.status === '제출 확인');
              const missing = checks.filter(c => c.status !== '제출 확인');

              if (checks.length > 0 && missing.length === 0) {
                checkBadgeHtml = `
                  <div class="stack" style="gap:2px;">
                    <span class="badge good">✅ 모든 필수서류 충족 (${passed.length}/${checks.length})</span>
                    <small class="muted" style="font-size: 11px;">${checks.map(c => esc(c.name)).join(', ')}</small>
                  </div>
                `;
              } else if (checks.length > 0) {
                checkBadgeHtml = `
                  <div class="stack" style="gap:2px;">
                    <span class="badge warn">⚠️ 미비 ${missing.length}건: ${esc(missing.map(m => m.name).join(', '))}</span>
                    <small class="muted" style="font-size: 11px;">완비: ${passed.length}/${checks.length}건</small>
                  </div>
                `;
              } else {
                checkBadgeHtml = `<span class="muted">검증 기록 없음</span>`;
              }
            }

            // 3단계 주요 추출 정보
            let fieldsSummaryHtml = '<span class="muted" style="font-size:12px;">-</span>';
            if (run && run.result?.fields?.length) {
              const previewFields = run.result.fields.filter(f => f.value && f.value.trim()).slice(0, 2);
              if (previewFields.length > 0) {
                fieldsSummaryHtml = `
                  <div class="stack" style="gap: 2px; font-size: 12px;">
                    ${previewFields.map(f => `<div><b>${esc(f.name)}:</b> <span class="muted">${esc(f.value)}</span></div>`).join('')}
                    ${run.result.fields.length > 2 ? `<small class="muted">외 ${run.result.fields.length - 2}개 항목</small>` : ''}
                  </div>
                `;
              } else {
                fieldsSummaryHtml = '<span class="muted" style="font-size:12px;">추출 정보 확인 필요</span>';
              }
            }

            return `
              <tr data-applicant="${esc(app)}">
                <td>
                  <strong style="font-size: 14px; color: var(--primary); display: block;">${esc(app)}</strong>
                  <small class="muted">${appDocs.length}개 서류 제출됨</small>
                </td>
                <td>
                  <div class="row" style="gap: 4px; flex-wrap: wrap;">
                    ${appDocs.map(doc => `
                      <span class="badge" title="파일명: ${esc(doc.name)} (${date(doc.created_at)})" style="font-size: 11px; padding: 2px 6px; display: inline-flex; align-items: center; gap: 4px;">
                        <span>📄 ${esc(doc.category)} <span style="opacity:0.7;">v${doc.version}</span></span>
                        <button type="button" class="btn-delete-single-doc" data-doc-id="${esc(doc.id)}" data-doc-name="${esc(doc.name)}" data-applicant="${esc(app)}" title="이 서류('${esc(doc.name)}') 삭제" style="background:none; border:none; color:#ef4444; font-weight:bold; cursor:pointer; padding:0 2px; font-size:11px; line-height:1;">✕</button>
                      </span>
                    `).join('')}
                  </div>
                </td>
                <td>${runBadgeHtml}</td>
                <td>${checkBadgeHtml}</td>
                <td>${fieldsSummaryHtml}</td>
                <td style="text-align: right;">
                  <div class="row" style="gap: 5px; justify-content: flex-end; flex-wrap: wrap;">
                    <button type="button" class="primary btn-run-ai" data-applicant="${esc(app)}" style="padding: 5px 9px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
                      ${run ? '🔄 AI 재검토' : '⚡ AI 검토'}
                    </button>
                    <button type="button" class="ghost btn-manage-docs" data-applicant="${esc(app)}" style="padding: 5px 8px; font-size: 12px; border: 1px solid var(--border); display: inline-flex; align-items: center; gap: 4px;" title="서류 목록 확인 및 관리">
                      📁 서류 관리
                    </button>
                    <button type="button" class="ghost btn-add-doc" data-applicant="${esc(app)}" style="padding: 5px 8px; font-size: 12px; border: 1px solid var(--border);" title="새 서류 추가">
                      ＋추가
                    </button>
                    ${run ? `
                      <a href="/runs?p=${encodeURIComponent(d.project.id)}&runId=${encodeURIComponent(run.id)}" class="button ghost" style="padding: 5px 8px; font-size: 12px; border: 1px solid var(--teal); color: var(--teal); text-decoration: none;">
                        🔍 대조
                      </a>
                    ` : ''}
                    <button type="button" class="ghost btn-delete-applicant" data-applicant="${esc(app)}" data-doc-count="${appDocs.length}" style="padding: 5px 8px; font-size: 12px; border: 1px solid #fca5a5; color: #dc2626;" title="참여자 및 제출서류 전체 삭제">
                      🗑️ 삭제
                    </button>
                  </div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function runList(runs) {
  if (!runs.length) return '<p class="muted" style="padding: 12px 0;">작업 내역이 없습니다.</p>';
  return runs.map(r => `
    <div class="run" onclick="location.href='/runs?p=' + encodeURIComponent(state.p) + '&runId=' + encodeURIComponent('${r.id}')" style="cursor:pointer; margin-bottom: 8px;">
      <div class="row" style="justify-content: space-between;">
        <strong>${esc(r.applicant)}</strong>
        ${badge(statusMap[r.status] || r.status, r.status === 'approved' ? 'good' : r.status === 'review' ? 'warn' : '')}
      </div>
      <div class="row" style="justify-content: space-between; margin-top:4px;">
        <small class="muted">${r.mode} · 기준 v${r.criteria?.version || '-'}</small>
        <small class="muted">${date(r.created_at)}</small>
      </div>
    </div>
  `).join('');
}

function renderRunDetail(r) {
  const isStale = state.data?.criteria[0]?.id !== r.criteria?.id;
  return `
    <div class="card stack" style="border:0; padding:0;">
      <div class="row" style="justify-content: space-between;">
        <div>
          <h2>신청자: ${esc(r.applicant)} 검토 결과</h2>
          <small class="muted">작업 ID: ${r.id.slice(0, 10)} · 기준 v${r.criteria?.version} · ${r.mode}</small>
        </div>
        ${badge(statusMap[r.status] || r.status, r.status === 'approved' ? 'good' : 'warn')}
      </div>

      ${isStale ? '<div class="note" style="border-color:var(--warn); background:var(--warn-bg);"><b>주의:</b> 기준이 개정된 구버전 검토표입니다. 새 기준으로 재검토가 필요합니다.</div>' : ''}
      ${r.error ? `<p class="error">${esc(r.error)}</p>` : ''}

      ${r.result ? `
        <form id="decisionForm" data-id="${r.id}">
          <h3 style="margin-top: 14px;">1. 추출 결과 및 원문 대조</h3>
          <p class="muted" style="margin-bottom: 10px;">[원문 근거] 버튼을 누르면 우측 화면에 정확한 출처와 문맥이 하이라이트됩니다.</p>
          
          ${(r.result.fields || []).map((f, i) => `
            <div class="result-field" style="padding: 10px; background: rgba(0,0,0,0.02); border-radius: 8px; margin-bottom: 8px; border: 1px solid var(--border);">
              <div class="fields">
                <div>
                  <label>${esc(f.name)} ${badge(f.source, 'teal')}</label>
                  <p style="font-size: 14px; font-weight: 600; margin: 4px 0;">
                    ${esc(f.value || '미확인')} ${badge(f.status, f.value ? 'good' : 'warn')}
                  </p>
                  <div class="row" style="gap: 4px; margin-top: 4px;">
                    ${(f.evidence_ids || []).map((e, j) => `
                      <button type="button" class="source-btn" data-evidence="${e}" style="font-size: 11px; padding: 3px 8px;">
                        🔍 [${j + 1}] 원문 근거 대조
                      </button>
                    `).join('') || '<span class="muted" style="font-size:11px;">연결된 원문 근거 없음</span>'}
                  </div>
                </div>
                <div>
                  <label>담당자 최종 확인값</label>
                  <input name="field_${i}" value="${esc(r.decision?.values?.[f.name] ?? f.value)}" ${r.status === 'approved' ? 'readonly' : ''} placeholder="원문 대조 후 확인값 입력">
                </div>
              </div>
            </div>
          `).join('')}

          <h3 style="margin-top: 18px;">2. 필수 제출 서류 충족 여부</h3>
          <div class="checklist" style="margin: 8px 0 16px;">
            ${(r.result.checks || []).map(c => `
              <div style="display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid var(--border);">
                <span><b>${esc(c.name)}</b>: ${c.status}</span>
                ${badge(c.status, c.status === '제출 확인' ? 'good' : 'warn')}
              </div>
            `).join('')}
          </div>

          ${r.status !== 'approved' ? `
            <div class="fields" style="margin-top: 18px;">
              <label>검토 승인자 성명<input name="actor" required maxlength="60" value="${esc(r.decision?.actor || '사업관리자')}"></label>
              <label>검토 의견 및 반려 사유<input name="reason" maxlength="2000" placeholder="특이사항 또는 반려 사유 입력" value="${esc(r.decision?.reason || '')}"></label>
            </div>
            <div class="row" style="margin-top: 14px; gap: 8px;">
              <button type="submit" class="primary" name="action" value="approve" ${isStale ? 'disabled' : ''}>대조 완료 · 검토표 승인</button>
              <button type="submit" class="ghost" name="action" value="reject" ${isStale ? 'disabled' : ''}>반려 처리</button>
            </div>
          ` : `
            <div class="note">
              <b>승인 완료:</b> ${esc(r.decision?.actor)} (${date(r.decision?.at)})<br>
              <small>${esc(r.decision?.reason || '특이사항 없음')}</small>
            </div>
          `}
        </form>

        <div class="row" style="margin-top: 16px;">
          <button type="button" id="exportDocxBtn" data-export="${r.id}" class="accent">📥 ${r.status === 'approved' ? '승인된 서류 검토표' : '초안'} DOCX 내보내기</button>
        </div>
      ` : '<p class="muted">작업 처리 중이거나 결과가 없습니다.</p>'}
    </div>
  `;
}

function renderGroundingViewer(r) {
  if (!state.activeEvidence) {
    return `
      <div class="viewer-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <h3>원문 출처 대조 뷰어</h3>
        <span class="badge">대기 중</span>
      </div>
      <div class="empty" style="padding: 60px 20px;">
        <span style="font-size: 40px; color: var(--teal);">📄</span>
        <b style="margin-top: 10px;">근거 버튼을 클릭하세요</b>
        <p>좌측 추출값 아래의 [🔍 원문 근거 대조] 버튼을 누르면 이 화면에 원문 페이지와 앞뒤 문맥이 강조 표시됩니다.</p>
      </div>
    `;
  }

  const ev = state.activeEvidence;
  const doc = ev.document;
  const isPdf = doc?.name?.toLowerCase().endsWith('.pdf');

  return `
    <div class="viewer-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <div>
        <h3 style="margin:0;">${esc(doc?.name || '문서')}</h3>
        <small class="muted">${esc(doc?.category || '')} · v${doc?.version} · ${esc(ev.location || '')}</small>
      </div>
      <a href="/api/projects/${state.p}/documents/${doc?.id}/raw" download class="button ghost" style="padding:4px 8px; font-size:12px; border:1px solid var(--border);">원본 다운로드</a>
    </div>

    ${ev.stale ? '<div class="note" style="border-color:var(--warn); background:var(--warn-bg); margin-bottom:12px;">이 근거는 구버전 문서의 인용입니다.</div>' : ''}

    ${isPdf ? `
      <div>
        <label>PDF 페이지 하이라이트</label>
        <div style="border:1px solid var(--border); border-radius:8px; overflow:hidden; background:#eee; text-align:center; margin-top:4px;">
          <img src="/api/projects/${state.p}/evidence/${ev.id}/image" style="width:100%; display:block;" alt="원문 하이라이트">
        </div>
      </div>
    ` : ''}

    <div style="margin-top: 14px;">
      <label>원문 인용구 및 전후 문맥</label>
      <div class="context-box" style="margin-top:4px; padding:12px; background:rgba(0,0,0,0.03); border-radius:8px; border:1px solid var(--border);">
        ${ev.before ? ev.before.map(b => `<div class="context-before" style="color:var(--muted); font-size:12px; margin-bottom:4px;">${esc(b.quote)}</div>`).join('') : ''}
        <div class="context-highlight" style="background:rgba(255,215,0,0.25); padding:6px 8px; border-radius:4px; font-weight:600; font-size:13px; margin:4px 0;">
          <span style="font-size:10px; background:#e0b024; color:white; padding:1px 4px; border-radius:3px; margin-right:4px;">인용</span>
          ${esc(ev.quote)}
        </div>
        ${ev.after ? ev.after.map(a => `<div class="context-after" style="color:var(--muted); font-size:12px; margin-top:4px;">${esc(a.quote)}</div>`).join('') : ''}
      </div>
    </div>
  `;
}

function renderDocumentTable(docs) {
  if (!docs.length) return empty('등록된 문서가 없습니다.', '상단 버튼을 눌러 문서를 등록하세요.');
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>문서명 / 버전</th>
            <th>종류 / 소속</th>
            <th>파싱 상태</th>
            <th>등록일</th>
            <th>관리</th>
          </tr>
        </thead>
        <tbody>
          ${docs.map(x => `
            <tr>
              <td>
                <b>${esc(x.name)}</b> ${badge('v' + x.version)}
                ${x.duplicate ? badge('중복후보', 'warn') : ''}
              </td>
              <td>${esc(x.category)} <small>${esc(x.applicant || '사업 공통')}</small></td>
              <td>
                ${badge(x.parse_status === 'ready' ? '읽기 완료' : (x.parse_status === 'failed' ? '추출 실패' : '처리 중'), x.parse_status === 'ready' ? 'good' : 'warn')}
                <small>${esc(x.error || '')}</small>
              </td>
              <td>${date(x.created_at)}</td>
              <td>
                <div class="row" style="gap:6px;">
                  <a href="/search?p=${encodeURIComponent(state.p)}" class="button ghost" style="padding:4px 8px; font-size:12px; border:1px solid var(--teal); color:var(--teal);" title="NotebookLM 방식으로 문서 원문 대조 및 AI 질의응답">대조 ↗</a>
                  <a href="/api/projects/${state.p}/documents/${x.id}/raw" download class="button ghost" style="padding:4px 8px; font-size:12px; border:1px solid var(--border);">원본</a>
                  <button type="button" class="ghost danger" style="padding:4px 8px; font-size:12px; border:1px solid var(--bad); color:var(--bad);" onclick="deleteDocumentConfirm('${x.id}', '${esc(x.name)}')">삭제</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function deleteDocumentConfirm(docId, docName, onDone) {
  confirmDialog({
    title: '문서 삭제 확인',
    message: `정말 문서 <b>${esc(docName)}</b> 파일을 삭제하시겠습니까?<br>삭제 시 원본 파일 및 추출 텍스트, 관련 청크가 안전하게 정리됩니다.`,
    okText: '네, 삭제합니다',
    danger: true,
    onConfirm: async () => {
      await del(`/api/projects/${state.p}/documents/${docId}`);
      toast(`문서 '${docName}'가 삭제되었습니다.`);
      if (typeof onDone === 'function') {
        await onDone();
      } else {
        window.location.reload();
      }
    }
  });
}
window.deleteDocumentConfirm = deleteDocumentConfirm;

async function deleteApplicantConfirm(applicantName, onDone) {
  const docs = (state.data?.documents || []).filter(x => (x.applicant || '').trim() === applicantName.trim());
  confirmDialog({
    title: '참여자 및 서류 삭제 확인',
    message: `
      정말 참여자 <b>'${esc(applicantName)}'</b>의 모든 정보와 제출 서류(총 <b>${docs.length}건</b>), AI 검토 내역을 영구 삭제하시겠습니까?
      <br><br>
      <div style="font-size: 12px; color: var(--muted); background: #fef2f2; padding: 8px 12px; border-radius: 6px; border: 1px solid #fecaca;">
        ⚠️ 삭제 시 제출된 원본 파일과 사실 대조 기록 및 심사표가 완전히 제거되며 복구할 수 없습니다.
      </div>
    `,
    okText: '네, 참여자 정보 전체 삭제',
    danger: true,
    onConfirm: async () => {
      await del(`/api/projects/${state.p}/applicants/${encodeURIComponent(applicantName)}`);
      toast(`참여자 '${applicantName}' 및 관련 서류가 모두 삭제되었습니다.`);
      if (typeof onDone === 'function') {
        await onDone();
      } else {
        state.data = await get(`/api/projects/${state.p}/overview`);
        if (typeof renderRunsWorkspace === 'function') renderRunsWorkspace();
        else if (typeof renderApplicantsWorkspace === 'function') renderApplicantsWorkspace();
        else window.location.reload();
      }
    }
  });
}
window.deleteApplicantConfirm = deleteApplicantConfirm;

function openApplicantDocsModal(applicantName, onUpdated) {
  const docs = (state.data?.documents || []).filter(x => (x.applicant || '').trim() === applicantName.trim());
  dialog(`
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
      <div>
        <h2 style="margin: 0;">'${esc(applicantName)}' 제출 서류 관리</h2>
        <small class="muted">총 ${docs.length}개 서류가 접수되어 있습니다. 원본 다운로드 및 개별 삭제가 가능합니다.</small>
      </div>
      <button type="button" class="primary" id="modalAddDocBtn" style="padding: 6px 12px; font-size: 12px;">＋ 새 서류 추가</button>
    </div>

    ${!docs.length ? empty('제출된 서류가 없습니다.', '우측 상단의 추가 버튼을 눌러 서류를 등록하세요.') : `
      <div class="table-wrap" style="max-height: 380px; overflow-y: auto;">
        <table>
          <thead>
            <tr>
              <th>문서 구분</th>
              <th>파일명 / 버전</th>
              <th>파싱 상태</th>
              <th>등록일시</th>
              <th style="text-align: right;">관리</th>
            </tr>
          </thead>
          <tbody>
            ${docs.map(doc => `
              <tr>
                <td><b>${esc(doc.category)}</b></td>
                <td>
                  <span style="word-break: break-all;">${esc(doc.name)}</span>
                  <span class="badge" style="font-size: 10px; margin-left: 4px;">v${doc.version}</span>
                </td>
                <td>
                  ${badge(doc.parse_status === 'ready' ? '파싱 완료' : (doc.parse_status === 'failed' ? '실패' : '처리 중'), doc.parse_status === 'ready' ? 'good' : 'warn')}
                </td>
                <td><small class="muted">${date(doc.created_at)}</small></td>
                <td style="text-align: right;">
                  <div class="row" style="gap: 4px; justify-content: flex-end;">
                    <a href="/api/projects/${state.p}/documents/${doc.id}/raw" download class="button ghost" style="padding: 3px 8px; font-size: 11px; border: 1px solid var(--border);">원본</a>
                    <button type="button" class="ghost modal-del-doc-btn" data-doc-id="${esc(doc.id)}" data-doc-name="${esc(doc.name)}" style="padding: 3px 8px; font-size: 11px; border: 1px solid #fca5a5; color: #dc2626;">삭제</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}

    <div class="row" style="justify-content: space-between; align-items: center; margin-top: 18px; padding-top: 12px; border-top: 1px solid var(--border);">
      <button type="button" id="modalDeleteAllAppBtn" class="ghost" style="color: #dc2626; border: 1px solid #fca5a5; font-size: 12px; padding: 6px 12px;">
        🗑️ 참여자 '${esc(applicantName)}' 전체 삭제
      </button>
      <button type="button" data-action="close" class="primary" style="padding: 6px 16px;">닫기</button>
    </div>
  `);

  $('#modalAddDocBtn')?.addEventListener('click', () => {
    $('#modal')?.close();
    if (typeof openAddDocModal === 'function') {
      openAddDocModal(applicantName);
    } else {
      openUploadDocModal(true, applicantName);
    }
  });

  $('#modalDeleteAllAppBtn')?.addEventListener('click', () => {
    $('#modal')?.close();
    deleteApplicantConfirm(applicantName, onUpdated);
  });

  $$('.modal-del-doc-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const docId = btn.getAttribute('data-doc-id');
      const docName = btn.getAttribute('data-doc-name');
      deleteDocumentConfirm(docId, docName, async () => {
        state.data = await get(`/api/projects/${state.p}/overview`);
        if (typeof onUpdated === 'function') await onUpdated();
        openApplicantDocsModal(applicantName, onUpdated);
      });
    });
  });
}
window.openApplicantDocsModal = openApplicantDocsModal;
