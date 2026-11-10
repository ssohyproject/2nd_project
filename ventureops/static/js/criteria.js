/**
 * ventureops/static/js/criteria.js
 * 02 모집공고 및 검토 기준 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('criteria');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const proj = d.project;
  const commonDocs = (d.documents || []).filter(x => !x.applicant && x.allowed);
  const criteriaList = d.criteria || [];
  const criteria = criteriaList[0] || null;

  main.innerHTML = `
    ${title(
      'STEP 02 · NOTICE & CRITERIA',
      '모집 공고문 및 검토 기준 승인',
      '모집 공고 문서를 등록하고, 서류 검토에 적용할 필수 서류와 추출 항목을 확정합니다.',
      `<div class="row" style="gap: 8px;">
        <button type="button" class="primary" id="openUploadCriteriaDocBtn">＋ 공고문 / 지침서 등록</button>
        <button type="button" class="outline" onclick="location.href='/applicants?p=' + encodeURIComponent(state.p)">다음 단계: 03 신청 서류 접수로 ↗</button>
      </div>`
    )}

    ${renderWorkflowStepper('criteria')}

    <div class="grid" style="grid-template-columns: 3fr 2fr; gap: 20px;">
      <form id="criteriaForm" class="card stack">
        <div class="card-head">
          <h2>${criteria ? '검토 기준 개정하기' : '검토 기준 신규 설정'}</h2>
          ${criteria ? badge('v' + criteria.version + ' 적용 중', 'good') : badge('기준 미확정', 'warn')}
        </div>

        <div class="row" style="justify-content: space-between; align-items: center; padding: 8px 12px; background: #f2f8f5; border-radius: 6px; border: 1px solid var(--border);">
          <span style="font-size: 12px; color: var(--navy); font-weight: 500;">공고 문서가 등록되어 있다면 AI가 필수 서류와 필드를 자동 발췌합니다.</span>
          <button type="button" class="primary" id="autoExtractCriteriaBtn" style="font-size: 12px; padding: 5px 12px; background: var(--teal); border-color: var(--teal);">
            🤖 공고문 AI 기준 자동 발췌
          </button>
        </div>

        <label>
          대조할 기준 공고 문서 선택 <small class="muted">(사업 공통 문서)</small>
        </label>
        <div class="stack" style="background:#f8fbf9; padding: 12px; border-radius: 8px; max-height: 160px; overflow-y: auto; border: 1px solid var(--border);">
          ${commonDocs.map(x => `
            <label style="font-weight: normal; margin: 0; display:flex; align-items:center; gap:8px;">
              <input type="checkbox" name="documents" value="${x.id}" ${criteria?.documents?.includes(x.id) ? 'checked' : ''}>
              <span><b>${esc(x.name)}</b> <span class="badge">v${x.version}</span></span>
            </label>
          `).join('') || '<p class="muted" style="margin:0;">등록된 공고/지침 문서가 없습니다. 먼저 상단에서 문서를 등록하세요.</p>'}
        </div>

        <label>
          필수 제출 서류 목록 <small class="muted">쉼표(,)로 구분 · 지원자가 반드시 제출해야 할 서류명</small>
          <input name="required" id="critRequiredInput" required placeholder="예: 신청서, 사업계획서, 개인정보수집동의서" value="${esc(criteria?.required.join(', ') || '신청서, 사업계획서, 개인정보수집동의서')}">
        </label>

        <label>
          추출할 핵심 정보 필드 <small class="muted">쉼표(,)로 구분 · 신청서에서 원문과 대조하여 추출할 항목</small>
          <input name="fields" id="critFieldsInput" required placeholder="예: 사업 아이템, 신청자 식별자, 대표자명, 희망 지원금액" value="${esc(criteria?.fields.join(', ') || '사업 아이템, 신청자 식별자, 대표자명, 희망 지원금액')}">
        </label>

        <label>
          검토 기준 승인 담당자
          <input name="actor" id="critActorInput" required maxlength="60" placeholder="승인자 성명" value="${esc(criteria?.actor || proj.planning?.actor || '사업관리자')}">
        </label>

        <div class="row" style="margin-top: 10px;">
          <button type="submit" class="primary" id="saveCriteriaBtn">검토 기준 승인 및 확정</button>
        </div>
        <p class="muted" style="font-size: 12px; margin-top: 4px;">기준이 확정되어야 AI 서류 검토를 실행할 수 있습니다. 기준 개정 시 기존 검토표에는 구버전 경고가 표시됩니다.</p>
      </form>

      <section class="card stack">
        <h2>기준 문서 및 승인 이력</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>문서명</th><th>버전</th><th>등록일</th><th>관리</th></tr></thead>
            <tbody>
              ${commonDocs.map(x => `
                <tr>
                  <td><b>${esc(x.name)}</b><small>${esc(x.category)}</small></td>
                  <td>${badge('v' + x.version)}</td>
                  <td>${date(x.created_at)}</td>
                  <td>
                    <div class="row" style="gap:4px;">
                      <a href="/api/projects/${state.p}/documents/${x.id}/raw" download class="button ghost" style="padding: 2px 7px; font-size: 11px;">원본</a>
                      <button type="button" class="ghost danger" style="padding: 2px 7px; font-size: 11px; border: 1px solid var(--bad); color: var(--bad);" onclick="deleteDocumentConfirm('${x.id}', '${esc(x.name)}')">삭제</button>
                    </div>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="4" class="muted" style="text-align:center; padding:12px;">등록된 공고문이 없습니다.</td></tr>'}
            </tbody>
          </table>
        </div>

        <h2 style="margin-top: 20px;">버전 이력</h2>
        ${criteriaList.map(c => `
          <div class="run" style="padding: 12px; border-radius: 8px; border: 1px solid var(--border); margin-bottom: 8px; background: rgba(0,0,0,0.01);">
            <div class="row" style="justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
              <div>
                <strong>v${c.version} ${badge('담당자 확정', 'good')}</strong>
                ${c.updated_at ? `<span class="badge" style="background:#eaf4f3; color:#184e49;">수정됨</span>` : ''}
              </div>
              <div class="row" style="gap: 4px;">
                <button type="button" class="ghost" style="padding: 2px 7px; font-size: 11px; height: 24px; border: 1px solid var(--border);" onclick="loadCriteriaIntoForm('${c.id}')" title="이 버전의 설정값을 좌측 편집 폼에 채웁니다">⤺ 불러오기</button>
                <button type="button" class="ghost" style="padding: 2px 7px; font-size: 11px; height: 24px; border: 1px solid var(--border);" onclick="openEditCriteriaModal('${c.id}')" title="이 버전의 내용을 직접 수정합니다">✎ 수정</button>
                <button type="button" class="ghost danger" style="padding: 2px 7px; font-size: 11px; height: 24px; border: 1px solid var(--bad); color: var(--bad);" onclick="deleteCriteriaConfirm('${c.id}', ${c.version})" title="이 기준 버전을 삭제합니다">✕ 삭제</button>
              </div>
            </div>
            <p style="margin: 6px 0; font-size: 12px;"><b>필수 서류:</b> ${esc(c.required.join(' · '))}</p>
            <p style="margin: 4px 0; font-size: 12px;"><b>추출 필드:</b> ${esc(c.fields.join(' · '))}</p>
            <div class="row" style="justify-content: space-between; margin-top: 6px;">
              <small class="muted">승인자: ${esc(c.actor)}</small>
              <small class="muted">${date(c.updated_at || c.created_at)}</small>
            </div>
          </div>
        `).join('') || empty('확정된 기준이 없습니다.', '사업별 필수서류와 추출항목을 승인해 주세요.')}
      </section>
    </div>
  `;

  // 기준 확정 폼 제출
  $('#criteriaForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#saveCriteriaBtn');
    btn.disabled = true;
    btn.textContent = '승인 처리 중...';

    const fd = new FormData(e.target);
    const docs = fd.getAll('documents');
    const req = (fd.get('required') || '').split(',').map(s => s.trim()).filter(Boolean);
    const flds = (fd.get('fields') || '').split(',').map(s => s.trim()).filter(Boolean);

    try {
      await post(`/api/projects/${state.p}/criteria`, {
        documents: docs,
        required: req,
        fields: flds,
        actor: fd.get('actor')?.trim() || '사업관리자'
      });
      toast('검토 기준이 승인·확정되었습니다!');
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '검토 기준 승인 및 확정';
      alert(err.message || '기준 확정에 실패했습니다.');
    }
  };

  $('#openUploadCriteriaDocBtn')?.addEventListener('click', () => openUploadCommonDocModal());

  $('#autoExtractCriteriaBtn')?.addEventListener('click', async () => {
    const btn = $('#autoExtractCriteriaBtn');
    btn.disabled = true;
    btn.textContent = '공고문 분석 중...';
    try {
      const res = await post(`/api/projects/${state.p}/criteria/auto-extract`, {});
      if (res.required && res.required.length > 0) {
        $('#critRequiredInput').value = res.required.join(', ');
      }
      if (res.fields && res.fields.length > 0) {
        $('#critFieldsInput').value = res.fields.join(', ');
      }
      if (res.source_documents && res.source_documents.length > 0) {
        document.querySelectorAll('input[name="documents"]').forEach(cb => {
          if (res.source_documents.includes(cb.value)) cb.checked = true;
        });
      }
      toast('공고문에서 필수 서류 및 추출 항목을 자동 발췌하여 입력했습니다.');
    } catch (err) {
      alert(err.message || '공고문 자동 발췌 실패');
    } finally {
      btn.disabled = false;
      btn.textContent = '🤖 공고문 AI 기준 자동 발췌';
    }
  });
});

function loadCriteriaIntoForm(cId) {
  const c = (state.data?.criteria || []).find(x => x.id === cId);
  if (!c) return;
  $('#critRequiredInput').value = c.required.join(', ');
  $('#critFieldsInput').value = c.fields.join(', ');
  $('#critActorInput').value = c.actor;
  toast(`v${c.version} 기준 내용이 입력창에 채워졌습니다.`);
}

function openEditCriteriaModal(cId) {
  const c = (state.data?.criteria || []).find(x => x.id === cId);
  if (!c) return;

  dialog(`
    <h2>검토 기준 (v${c.version}) 내용 수정</h2>
    <form id="editCriteriaModalForm" class="stack">
      <label>필수 제출 서류 목록 <small class="muted">쉼표(,)로 구분</small>
        <input name="required" required value="${esc(c.required.join(', '))}">
      </label>

      <label>추출할 핵심 정보 필드 <small class="muted">쉼표(,)로 구분</small>
        <input name="fields" required value="${esc(c.fields.join(', '))}">
      </label>

      <label>검토 기준 승인 담당자
        <input name="actor" required maxlength="60" value="${esc(c.actor)}">
      </label>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="saveEditCriteriaBtn" class="primary">수정사항 저장</button>
      </div>
    </form>
  `);

  $('#editCriteriaModalForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#saveEditCriteriaBtn');
    btn.disabled = true;
    btn.textContent = '저장 중...';
    const fd = new FormData(e.target);
    const req = (fd.get('required') || '').split(',').map(s => s.trim()).filter(Boolean);
    const flds = (fd.get('fields') || '').split(',').map(s => s.trim()).filter(Boolean);

    try {
      await patch(`/api/projects/${state.p}/criteria/${cId}`, {
        required: req,
        fields: flds,
        actor: fd.get('actor')?.trim() || '사업관리자'
      });
      toast(`v${c.version} 기준이 수정되었습니다.`);
      $('#modal').close();
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '수정사항 저장';
      alert(err.message || '기준 수정에 실패했습니다.');
    }
  };
}

async function deleteCriteriaConfirm(cId, version) {
  confirmDialog({
    title: '검토 기준 삭제 확인',
    message: `정말 검토 기준 <b>v${version}</b>을 삭제하시겠습니까?<br>삭제 후 복구할 수 없습니다.`,
    okText: '네, 삭제합니다',
    danger: true,
    onConfirm: async () => {
      await del(`/api/projects/${state.p}/criteria/${cId}`);
      toast(`기준 v${version}이 삭제되었습니다.`);
      window.location.reload();
    }
  });
}

function openUploadCommonDocModal() {
  dialog(`
    <h2>공고문 / 지침서 등록</h2>
    <form id="uploadCriteriaDocForm" class="stack">
      <label>문서 종류
        <select name="category" required>
          <option value="모집공고">모집공고문</option>
          <option value="운영지침">운영지침</option>
          <option value="평가지침">평가지침</option>
          <option value="서식양식">서식양식</option>
        </select>
      </label>

      <label>문서 파일 선택 (PDF, HWPX, DOCX, TXT)
        <input type="file" name="file" required accept=".pdf,.hwpx,.docx,.txt">
      </label>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitCritUploadBtn" class="primary">문서 업로드</button>
      </div>
    </form>
  `);

  $('#uploadCriteriaDocForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitCritUploadBtn');
    btn.disabled = true;
    btn.textContent = '업로드 및 분석 중...';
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
      toast('공고문서가 성공적으로 등록되었습니다.');
      $('#modal').close();
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 업로드';
      alert(err.message);
    }
  };
}
