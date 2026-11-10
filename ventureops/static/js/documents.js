/**
 * ventureops/static/js/documents.js
 * 전체 문서 보관함 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('documents');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const docs = (d.documents || []).filter(x => x.allowed);
  const commonDocs = docs.filter(x => !x.applicant);
  const appDocs = docs.filter(x => x.applicant);

  let currentTab = 'criteria';

  function renderDocsContent() {
    main.innerHTML = `
      ${title(
        'DOCUMENT REPOSITORY',
        '사업 전체 문서 보관함',
        '등록된 문서는 SHA-256 해시와 버전별로 안전하게 보관되며, 필요 시 완전히 삭제할 수 있습니다.',
        `<div class="row" style="gap: 8px;">
          <button type="button" class="primary" id="docUploadCommonBtn">＋ 공고/지침 등록</button>
          <button type="button" class="outline" id="docUploadAppBtn">＋ 신청 서류 등록</button>
        </div>`
      )}

      <div class="tab-nav" style="display: flex; gap: 8px; margin-bottom: 16px;">
        <button type="button" id="tabCriteriaBtn" class="tab-btn ${currentTab === 'criteria' ? 'active' : ''}" style="padding: 8px 16px; border-radius: 8px; font-weight: 600; border: 1px solid ${currentTab === 'criteria' ? 'var(--teal)' : 'var(--border)'}; background: ${currentTab === 'criteria' ? 'var(--teal-light)' : 'transparent'}; color: ${currentTab === 'criteria' ? 'var(--teal-dark)' : 'var(--ink)'};">
          사업 공통 기준 문서 (${commonDocs.length})
        </button>
        <button type="button" id="tabApplicantBtn" class="tab-btn ${currentTab === 'applicants' ? 'active' : ''}" style="padding: 8px 16px; border-radius: 8px; font-weight: 600; border: 1px solid ${currentTab === 'applicants' ? 'var(--teal)' : 'var(--border)'}; background: ${currentTab === 'applicants' ? 'var(--teal-light)' : 'transparent'}; color: ${currentTab === 'applicants' ? 'var(--teal-dark)' : 'var(--ink)'};">
          신청자 제출 서류 (${appDocs.length})
        </button>
      </div>

      <div class="card">
        ${renderDocumentTable(currentTab === 'criteria' ? commonDocs : appDocs)}
      </div>
    `;

    $('#tabCriteriaBtn').onclick = () => {
      currentTab = 'criteria';
      renderDocsContent();
    };

    $('#tabApplicantBtn').onclick = () => {
      currentTab = 'applicants';
      renderDocsContent();
    };

    $('#docUploadCommonBtn').onclick = () => openUploadCommonDocModal();
    $('#docUploadAppBtn').onclick = () => openUploadDocModal(true);
  }

  renderDocsContent();
});

function openUploadCommonDocModal() {
  dialog(`
    <h2>사업 공고문 / 지침서 등록</h2>
    <form id="uploadDocModalForm" class="stack">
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
        <button type="submit" id="submitDocModalBtn" class="primary">문서 등록</button>
      </div>
    </form>
  `);

  $('#uploadDocModalForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitDocModalBtn');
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
      toast('문서가 등록되었습니다.');
      $('#modal').close();
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 등록';
      alert(err.message);
    }
  };
}

function openUploadDocModal(isApplicant = true) {
  dialog(`
    <h2>신청자 서류 등록</h2>
    <form id="uploadAppDocModalForm" class="stack">
      <label class="upload" style="display:block; padding:20px; border:2px dashed var(--border); border-radius:8px; text-align:center; cursor:pointer;">
        <b>로컬 파일 선택</b>
        <p class="muted" style="margin:4px 0 10px 0; font-size:12px;">PDF, DOCX, HWPX, XLSX, TXT 지원 (최대 20MB)</p>
        <input type="file" name="file" required accept=".pdf,.docx,.hwpx,.xlsx,.txt,.md,.hwp,.png,.jpg,.jpeg" style="margin:0 auto;">
      </label>

      <div class="fields">
        <label>
          문서 종류
          <input name="category" required maxlength="100" placeholder="예: 신청서, 사업계획서, 동의서" value="신청서">
        </label>
        <label>
          신청자 식별자 <span style="color:var(--bad);">*</span>
          <input name="applicant" maxlength="100" placeholder="예: APP-2026-001 (접수번호)" required>
        </label>
      </div>

      <div class="row" style="margin-top: 14px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitAppDocBtn" class="primary">문서 등록 및 텍스트 추출</button>
      </div>
    </form>
  `);

  $('#uploadAppDocModalForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitAppDocBtn');
    btn.disabled = true;
    btn.textContent = '업로드 처리 중...';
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
      toast('신청 서류가 등록되었습니다.');
      $('#modal').close();
      window.location.reload();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 등록 및 텍스트 추출';
      alert(err.message);
    }
  };
}
