/**
 * ventureops/static/js/project.js
 * 사업(메인/서브) 관리 및 GUI 로컬 폴더 선택 모듈
 */

/**
 * 로컬 폴더 선택 다이얼로그 호출
 * 웹 GUI 폴더 탐색기 모달을 기본으로 열어 마우스로 쉽게 고를 수 있게 하며,
 * 필요 시 macOS Finder 네이티브 선택창도 함께 제공합니다.
 */
async function chooseLocalFolder(inputEl, statusEl) {
  openWebFolderBrowser(inputEl, statusEl);
}

/**
 * macOS Finder 네이티브 대화상자 직접 호출 (macOS 전용)
 */
async function triggerNativeFinderDialog(inputEl, statusEl, onDone) {
  if (statusEl) {
    statusEl.textContent = '⏳ Finder 폴더 선택 창을 여는 중...';
    statusEl.style.color = 'var(--teal)';
  }
  try {
    const res = await post('/api/system/choose-folder', {});
    if (res && res.path) {
      inputEl.value = res.path;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      if (statusEl) {
        statusEl.textContent = `✓ 선택됨: ${res.path}`;
        statusEl.style.color = 'var(--good)';
      }
      toast('로컬 폴더가 지정되었습니다: ' + res.path);
      if (onDone) onDone(res.path);
      return true;
    }
  } catch (err) {
    console.warn('Native folder choose canceled or failed:', err);
  }
  if (statusEl) {
    statusEl.textContent = 'Finder 선택이 취소되었습니다.';
    statusEl.style.color = 'var(--muted)';
  }
  return false;
}

/**
 * 직관적인 웹 GUI 폴더 브라우저 모달 (마우스 클릭으로 디렉토리 이동 및 선택)
 * HTML5 <dialog> 요소를 생성하여 showModal()로 띄우므로 기존 모달창보다 항상 최상위에 표시됩니다.
 */
async function openWebFolderBrowser(targetInputEl, externalStatusEl) {
  let initialPath = targetInputEl.value.trim() || '';

  // 기존 열려 있는 오버레이나 폴더 모달이 있다면 제거
  const oldModal = document.getElementById('webFolderBrowserModal') || document.getElementById('webFolderBrowserOverlay');
  if (oldModal) oldModal.remove();

  // 기존 열려 있는 #modal이 있는 경우, 브라우저 중첩 dialog 스택 버그를 방지하기 위해 #modal 내부 최상위 오버레이로 띄웁니다.
  const parentModal = document.getElementById('modal');
  const isInsideModal = parentModal && parentModal.open;

  let browserModal;
  if (isInsideModal) {
    parentModal.style.position = 'relative';
    browserModal = document.createElement('div');
    browserModal.id = 'webFolderBrowserOverlay';
    browserModal.style.cssText = `
      position: absolute;
      inset: 0;
      z-index: 9999;
      background: #0d2229;
      color: #e4f2f0;
      padding: 22px;
      border-radius: inherit;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-sizing: border-box;
      box-shadow: 0 0 50px rgba(0,0,0,0.85);
      border: 1px solid #234954;
    `;
    parentModal.appendChild(browserModal);
  } else {
    browserModal = document.createElement('dialog');
    browserModal.id = 'webFolderBrowserModal';
    browserModal.style.cssText = `
      border: 1px solid #234954;
      border-radius: 14px;
      width: min(720px, 95vw);
      max-height: 88vh;
      padding: 22px;
      background: #0d2229;
      color: #e4f2f0;
      box-shadow: 0 20px 60px rgba(0,0,0,0.6);
      margin: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-sizing: border-box;
    `;
    document.body.appendChild(browserModal);
    browserModal.showModal();
  }

  browserModal.innerHTML = `
      <div>
        <h3 style="margin: 0; font-size: 17px; font-weight: 700; color: #7ef5d4; display: flex; align-items: center; gap: 8px;">
          <span>📁</span> 로컬 폴더 마우스로 선택
        </h3>
        <p style="margin: 3px 0 0 0; font-size: 12px; color: #8ba5a2;">
          원하는 폴더를 마우스로 클릭하여 선택하세요. 공고 및 신청 서류가 실시간 저장됩니다.
        </p>
      </div>
      <button type="button" id="closeWebBrowserBtn" class="ghost" style="padding: 6px 10px; font-size: 14px; color: #8ba5a2; cursor: pointer;">✕</button>
    </div>

    <!-- 빠른 이동 단축 칩 -->
    <div id="quickShortcutsBar" style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
      <span style="font-size: 11px; color: #6e8e8a; font-weight: 600;">빠른 이동:</span>
      <div id="shortcutsContainer" style="display: flex; gap: 6px; flex-wrap: wrap;"></div>
    </div>

    <!-- 현재 경로 및 상위 이동 바 -->
    <div style="display: flex; gap: 8px; align-items: center;">
      <button type="button" id="goUpFolderBtn" class="ghost" style="border: 1px solid #335965; padding: 7px 12px; font-size: 12.5px; border-radius: 6px; background: rgba(255,255,255,0.04); white-space: nowrap; cursor: pointer;">
        ⬆ 상위 폴더
      </button>
      <input type="text" id="browserCurrentPath" readonly style="flex: 1; font-family: monospace; font-size: 12px; padding: 7px 12px; background: rgba(0,0,0,0.3); border-radius: 6px; border: 1px solid #335965; color: #7ef5d4;">
      <button type="button" id="nativeFinderBtn" class="ghost" style="border: 1px solid #1e7e59; color: #7ef5d4; padding: 7px 12px; font-size: 12px; border-radius: 6px; background: rgba(30,126,89,0.15); white-space: nowrap; cursor: pointer;" title="macOS 기본 Finder 창으로 열기">
        🖥 Finder로 선택
      </button>
    </div>

    <!-- 폴더 목록 스크롤 뷰 -->
    <div id="folderListContainer" style="flex: 1; overflow-y: auto; min-height: 260px; max-height: 380px; border: 1px solid #234954; border-radius: 8px; padding: 6px; background: rgba(0,0,0,0.25);">
      <div style="padding: 30px; text-align: center; color: #8ba5a2;">폴더 목록을 불러오는 중...</div>
    </div>

    <!-- 하단 선택 확인 영역 -->
    <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 12px;">
      <div style="font-size: 12px; color: #8ba5a2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 400px;">
        선택 대상: <span id="selectedPathPreview" style="color: #7ef5d4; font-family: monospace;">-</span>
      </div>
      <div style="display: flex; gap: 8px;">
        <button type="button" id="cancelWebBrowserBtn" class="ghost" style="padding: 8px 16px; border: 1px solid #335965; border-radius: 6px; font-size: 13px; cursor: pointer;">취소</button>
        <button type="button" id="selectThisFolderBtn" class="primary" style="padding: 8px 18px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer;">✓ 이 폴더로 지정 완료</button>
      </div>
    </div>
  `;

  document.body.appendChild(browserModal);
  browserModal.showModal();

  const pathInput = browserModal.querySelector('#browserCurrentPath');
  const container = browserModal.querySelector('#folderListContainer');
  const shortcutsEl = browserModal.querySelector('#shortcutsContainer');
  const previewEl = browserModal.querySelector('#selectedPathPreview');
  let currentLoadedPath = '';
  let parentPath = null;
  let currentlySelectedPath = '';

  function setSelection(p) {
    currentlySelectedPath = p;
    previewEl.textContent = p;
  }

  async function loadDirectory(path) {
    container.innerHTML = '<div style="padding: 30px; text-align: center; color: #8ba5a2;">폴더 탐색 중...</div>';
    try {
      const q = path ? `?current=${encodeURIComponent(path)}` : '';
      const data = await get('/api/system/list-folders' + q);
      currentLoadedPath = data.current;
      parentPath = data.parent;
      pathInput.value = currentLoadedPath;
      setSelection(currentLoadedPath);

      // 단축 경로 칩 렌더링
      if (data.shortcuts && shortcutsEl.children.length === 0) {
        data.shortcuts.forEach(s => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'ghost';
          chip.textContent = s.name;
          chip.style.cssText = `
            padding: 3px 8px; font-size: 11px; border: 1px solid #335965;
            border-radius: 4px; background: rgba(255,255,255,0.04); color: #a8bfbd;
            cursor: pointer;
          `;
          chip.onclick = () => loadDirectory(s.path);
          shortcutsEl.appendChild(chip);
        });
      }

      if (!data.folders || data.folders.length === 0) {
        container.innerHTML = `
          <div style="padding: 40px 20px; text-align: center; color: #8ba5a2;">
            <div style="font-size: 24px; margin-bottom: 6px;">📂</div>
            하위 폴더가 없습니다.<br>
            <span style="font-size: 12px; color: #7ef5d4;">현재 폴더(<b>${esc(currentLoadedPath.split('/').pop() || currentLoadedPath)}</b>)를 그대로 지정할 수 있습니다.</span>
          </div>
        `;
        return;
      }

      container.innerHTML = '';
      data.folders.forEach(f => {
        const row = document.createElement('div');
        row.style.cssText = `
          display: flex; align-items: center; justify-content: space-between;
          padding: 8px 12px; border-radius: 6px; cursor: pointer;
          transition: background 0.12s; user-select: none; margin-bottom: 2px;
          border: 1px solid transparent;
        `;
        row.onmouseenter = () => {
          row.style.background = 'rgba(126, 245, 212, 0.08)';
          row.style.borderColor = 'rgba(126, 245, 212, 0.2)';
        };
        row.onmouseleave = () => {
          if (currentlySelectedPath !== f.path) {
            row.style.background = 'transparent';
            row.style.borderColor = 'transparent';
          }
        };

        row.innerHTML = `
          <div style="display: flex; align-items: center; gap: 10px; flex: 1; overflow: hidden;">
            <span style="font-size: 17px;">📁</span>
            <span style="font-weight: 500; font-size: 13.5px; color: #e4f2f0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${esc(f.name)}</span>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button type="button" class="ghost enter-btn" style="padding: 3px 8px; font-size: 11px; border: 1px solid #335965; border-radius: 4px; color: #7ef5d4; cursor: pointer;">
              하위 진입 →
            </button>
          </div>
        `;

        row.onclick = (e) => {
          if (e.target.closest('.enter-btn')) {
            loadDirectory(f.path);
          } else {
            setSelection(f.path);
            Array.from(container.children).forEach(c => {
              c.style.background = 'transparent';
              c.style.borderColor = 'transparent';
            });
            row.style.background = 'rgba(126, 245, 212, 0.15)';
            row.style.borderColor = 'rgba(126, 245, 212, 0.4)';
          }
        };

        row.ondblclick = () => {
          loadDirectory(f.path);
        };

        container.appendChild(row);
      });
    } catch (err) {
      container.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--bad);">${esc(err.message)}</div>`;
    }
  }

  const closeDialog = () => {
    if (browserModal.tagName === 'DIALOG' && typeof browserModal.close === 'function') {
      try { browserModal.close(); } catch (_) {}
    }
    browserModal.remove();
  };

  browserModal.querySelector('#goUpFolderBtn').onclick = () => {
    if (parentPath) loadDirectory(parentPath);
  };

  browserModal.querySelector('#nativeFinderBtn').onclick = () => {
    triggerNativeFinderDialog(targetInputEl, externalStatusEl, (chosenPath) => {
      closeDialog();
    });
  };

  browserModal.querySelector('#selectThisFolderBtn').onclick = () => {
    const finalPath = currentlySelectedPath || currentLoadedPath;
    if (finalPath) {
      targetInputEl.value = finalPath;
      targetInputEl.dispatchEvent(new Event('input', { bubbles: true }));
      if (externalStatusEl) {
        externalStatusEl.textContent = `✓ 선택됨: ${finalPath}`;
        externalStatusEl.style.color = 'var(--good)';
      }
      toast(`폴더가 지정되었습니다: ${finalPath}`);
    }
    closeDialog();
  };

  browserModal.querySelector('#closeWebBrowserBtn').onclick = closeDialog;
  browserModal.querySelector('#cancelWebBrowserBtn').onclick = closeDialog;
  if (browserModal.tagName === 'DIALOG') {
    browserModal.addEventListener('cancel', () => browserModal.remove());
  }

  await loadDirectory(initialPath);
}

/**
 * 신규 메인 총괄 사업 등록 모달
 */
function newProjectModal() {
  dialog(`
    <h2>신규 메인 총괄 사업 등록</h2>
    <p class="muted" style="margin-top:-6px; margin-bottom:14px; font-size:13px;">
      새로운 독립 지원사업 또는 여러 세부 트랙을 총괄할 최상위 사업을 개설합니다.
    </p>
    <form id="newProjectForm" class="stack">
      <label>메인 사업명
        <input name="name" required maxlength="100" placeholder="예: 2026 글로벌 유니콘 육성 프로그램">
      </label>

      <label>사업 총괄 개요 및 비전
        <textarea name="description" maxlength="1000" placeholder="사업 목적, 지원 규모 및 총괄 운영 방침을 입력하세요."></textarea>
      </label>

      <label>로컬 PC 보관 폴더 (GUI 마우스 선택)
        <div style="display: flex; gap: 8px; margin-top: 4px;">
          <input id="newProjLocalFolder" name="local_folder" placeholder="폴더를 마우스로 쉽게 선택할 수 있습니다." style="flex: 1;">
          <button type="button" id="browseNewProjFolderBtn" class="primary" style="white-space: nowrap; padding: 7px 16px; font-size: 13px;">
            📁 로컬 폴더 선택 (GUI)
          </button>
        </div>
        <small id="newProjFolderStatus" class="muted" style="display:block; margin-top:4px;">
          버튼을 클릭하면 마우스로 폴더를 고를 수 있는 탐색기가 열립니다. (미지정 시 기본 내부 저장소 사용)
        </small>
      </label>

      <div id="newProjectErrorMsg" style="display: none; padding: 8px 12px; border-radius: 6px; background: rgba(239,68,68,0.1); border: 1px solid var(--bad); color: var(--bad); font-size: 13px;"></div>

      <div class="row" style="margin-top: 10px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitNewProjBtn" class="primary">메인 사업 개설</button>
      </div>
    </form>
  `);

  const folderInput = $('#newProjLocalFolder');
  const folderStatus = $('#newProjFolderStatus');
  $('#browseNewProjFolderBtn').onclick = () => chooseLocalFolder(folderInput, folderStatus);

  $('#newProjectForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitNewProjBtn');
    const errBox = $('#newProjectErrorMsg');
    errBox.style.display = 'none';
    btn.disabled = true;
    btn.textContent = '개설 처리 중...';

    const fd = new FormData(e.target);
    const payload = {
      name: fd.get('name').trim(),
      description: fd.get('description')?.trim() || '',
      parent_id: null,
      local_folder: fd.get('local_folder')?.trim() || ''
    };

    try {
      const created = await post('/api/projects', payload);
      toast(`'${created.name}' 사업이 개설되었습니다.`);
      $('#modal').close();
      setProject(created.id);
      window.location.href = `/dashboard?p=${encodeURIComponent(created.id)}`;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '메인 사업 개설';
      errBox.style.display = 'block';
      errBox.textContent = err.message || '사업 생성에 실패했습니다.';
    }
  };
}

/**
 * 신규 서브 트랙 사업 추가 모달
 */
function newSubProjectModal() {
  const current = state.projects.find(x => x.id === state.p);
  const defaultParent = current ? (current.parent_id ? current.parent_id : current.id) : '';
  const mainProjects = state.projects.filter(x => !x.parent_id);

  if (mainProjects.length === 0) {
    alert('서브 트랙을 추가하려면 먼저 1개 이상의 메인 사업이 개설되어 있어야 합니다.');
    return;
  }

  dialog(`
    <h2>신규 서브 트랙 사업 추가</h2>
    <p class="muted" style="margin-top:-6px; margin-bottom:14px; font-size:13px;">
      상위 메인 총괄 사업 산하에 세부 분야별 서브 트랙(예: 딥테크 트랙, 바이오 트랙 등)을 신설합니다.
    </p>
    <form id="newSubProjectForm" class="stack">
      <label>소속될 상위 메인 사업 선택
        <select name="parent_id" required>
          ${mainProjects.map(m => `<option value="${m.id}" ${defaultParent === m.id ? 'selected' : ''}>🏛 [메인] ${esc(m.name)}</option>`).join('')}
        </select>
      </label>

      <label>서브 트랙 사업명
        <input name="name" required maxlength="100" placeholder="예: [딥테크 트랙] AI 혁신 창업 프로그램">
      </label>

      <label>트랙 개요 및 선발 분야 설명
        <textarea name="description" maxlength="1000" placeholder="해당 트랙의 특화 지원 내용 및 모집 대상을 입력하세요."></textarea>
      </label>

      <label>트랙 전용 로컬 PC 폴더 (GUI 마우스 선택)
        <div style="display: flex; gap: 8px; margin-top: 4px;">
          <input id="newSubLocalFolder" name="local_folder" placeholder="폴더를 마우스로 쉽게 선택할 수 있습니다." style="flex: 1;">
          <button type="button" id="browseNewSubFolderBtn" class="primary" style="white-space: nowrap; padding: 7px 16px; font-size: 13px;">
            📁 로컬 폴더 선택 (GUI)
          </button>
        </div>
        <small id="newSubFolderStatus" class="muted" style="display:block; margin-top:4px;">
          이 트랙 전용 폴더를 지정하면 해당 트랙의 신청 서류가 독립된 로컬 폴더에 보관됩니다.
        </small>
      </label>

      <div id="newSubProjectErrorMsg" style="display: none; padding: 8px 12px; border-radius: 6px; background: rgba(239,68,68,0.1); border: 1px solid var(--bad); color: var(--bad); font-size: 13px;"></div>

      <div class="row" style="margin-top: 10px; justify-content: flex-end; gap: 8px;">
        <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        <button type="submit" id="submitNewSubBtn" class="primary">서브 트랙 추가</button>
      </div>
    </form>
  `);

  const folderInput = $('#newSubLocalFolder');
  const folderStatus = $('#newSubFolderStatus');
  $('#browseNewSubFolderBtn').onclick = () => chooseLocalFolder(folderInput, folderStatus);

  $('#newSubProjectForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitNewSubBtn');
    const errBox = $('#newSubProjectErrorMsg');
    errBox.style.display = 'none';
    btn.disabled = true;
    btn.textContent = '추가 처리 중...';

    const fd = new FormData(e.target);
    const payload = {
      name: fd.get('name').trim(),
      description: fd.get('description')?.trim() || '',
      parent_id: fd.get('parent_id') || null,
      local_folder: fd.get('local_folder')?.trim() || ''
    };

    try {
      const created = await post('/api/projects', payload);
      toast(`'${created.name}' 서브 트랙이 추가되었습니다.`);
      $('#modal').close();
      setProject(created.id);
      window.location.href = `/dashboard?p=${encodeURIComponent(created.id)}`;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '서브 트랙 추가';
      errBox.style.display = 'block';
      errBox.textContent = err.message || '서브 트랙 추가에 실패했습니다.';
    }
  };
}

/**
 * 사업 정보 수정 및 삭제 모달
 */
function editProjectModal() {
  const current = state.projects.find(x => x.id === state.p);
  if (!current) {
    toast('선택된 사업이 없습니다.');
    return;
  }
  const isSub = !!current.parent_id;
  const parentProject = isSub ? state.projects.find(x => x.id === current.parent_id) : null;
  const mainProjects = state.projects.filter(x => !x.parent_id && x.id !== current.id);
  const subProjects = state.projects.filter(x => x.parent_id === current.id);

  dialog(`
    <h2>사업 정보 수정</h2>
    <div style="margin-bottom: 12px;">
      <span class="badge ${isSub ? 'teal' : 'good'}" style="font-size: 13px;">
        ${isSub ? `↳ [서브 트랙] 상위 메인: ${esc(parentProject?.name || '미지정')}` : `🏛 [메인 총괄] 산하 ${subProjects.length}개 서브 트랙 운영`}
      </span>
    </div>

    <form id="editProjectForm" class="stack">
      <input type="hidden" name="id" value="${current.id}">
      
      <label>사업 구분 및 상위 메인 사업 연계
        <select name="parent_id">
          <option value="" ${!current.parent_id ? 'selected' : ''}>🏛 [메인 총괄] 독립 사업으로 운영</option>
          ${subProjects.length > 0 ? `
            <option disabled value="">── (산하 서브트랙이 있어 메인 고정) ──</option>
          ` : `
            ${mainProjects.map(m => `<option value="${m.id}" ${current.parent_id === m.id ? 'selected' : ''}>↳ [서브 트랙] 상위 사업: ${esc(m.name)}</option>`).join('')}
          `}
        </select>
        <small class="muted">
          ${subProjects.length > 0 
            ? '이 사업 산하에 서브 트랙들이 등록되어 있어 메인 총괄로 유지됩니다.' 
            : '독립 메인 총괄 사업으로 전환하거나 다른 메인 사업의 서브 트랙으로 변경할 수 있습니다.'}
        </small>
      </label>

      <label>사업명 (트랙명)
        <input name="name" required maxlength="100" value="${esc(current.name)}">
      </label>

      <label>사업 개요 및 설명
        <textarea name="description" maxlength="1000">${esc(current.description || '')}</textarea>
      </label>

      <label>로컬 PC 보관 폴더 (GUI 마우스 선택)
        <div style="display: flex; gap: 8px; margin-top: 4px;">
          <input id="editProjLocalFolder" name="local_folder" value="${esc(current.local_folder || '')}" placeholder="폴더를 마우스로 쉽게 선택할 수 있습니다." style="flex: 1;">
          <button type="button" id="browseEditProjFolderBtn" class="primary" style="white-space: nowrap; padding: 7px 16px; font-size: 13px;">
            📁 로컬 폴더 선택 (GUI)
          </button>
        </div>
        <small id="editProjFolderStatus" class="muted" style="display:block; margin-top:4px;">
          ${current.local_folder ? `✓ 현재 지정된 폴더: <code>${esc(current.local_folder)}</code>` : '폴더가 지정되지 않았습니다. 클릭하여 로컬 폴더를 연결할 수 있습니다.'}
        </small>
      </label>

      <div id="editProjectErrorMsg" style="display: none; padding: 8px 12px; border-radius: 6px; background: rgba(239,68,68,0.1); border: 1px solid var(--bad); color: var(--bad); font-size: 13px;"></div>

      <div class="row" style="margin-top: 14px; justify-content: space-between; align-items: center;">
        <div class="row" style="gap: 8px;">
          <button type="submit" id="submitEditProjBtn" class="primary">변경사항 저장</button>
          <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border);">취소</button>
        </div>
        <button type="button" id="toggleDeleteAreaBtn" class="ghost danger" style="border: 1px solid var(--bad); padding: 8px 12px; border-radius: 6px;">사업 삭제</button>
      </div>

      <!-- 인라인 삭제 확인 영역 -->
      <div id="deleteConfirmArea" style="display: none; margin-top: 16px; padding: 14px; border-radius: 8px; border: 1px solid var(--bad); background: rgba(239, 68, 68, 0.08);">
        ${subProjects.length > 0 ? `
          <div style="color: var(--bad); font-weight: 600; margin-bottom: 6px;">⚠️ 이 메인 사업은 지금 삭제할 수 없습니다.</div>
          <p style="font-size: 13px; line-height: 1.5; margin: 0 0 10px 0;">
            산하에 <b>${subProjects.length}개의 서브 트랙</b>(<code>${subProjects.map(s => esc(s.name)).join(', ')}</code>)이 연결되어 있습니다.<br>
            먼저 서브 트랙 사업들을 삭제하거나 다른 상위 사업으로 변경해야 이 메인 사업을 삭제할 수 있습니다.
          </p>
          <button type="button" id="closeDeleteAreaBtn" class="ghost" style="border: 1px solid var(--border);">닫기</button>
        ` : `
          <div style="color: var(--bad); font-weight: 600; margin-bottom: 6px;">⚠️ 정말 '${esc(current.name)}' 사업을 완전히 삭제하시겠습니까?</div>
          <p style="font-size: 13px; line-height: 1.5; margin: 0 0 12px 0;">
            이 사업과 관련된 모든 공고 지침, 등록된 신청 서류, 검토 기준, AI 평가 및 근거 기록이 <b>영구 삭제</b>되며 복구할 수 없습니다.
          </p>
          <div class="row" style="gap: 8px;">
            <button type="button" id="confirmDeleteProjectBtn" class="primary danger">네, 완전히 삭제합니다</button>
            <button type="button" id="closeDeleteAreaBtn" class="ghost" style="border: 1px solid var(--border);">삭제 취소</button>
          </div>
          <div id="deleteErrorMsg" style="color: var(--bad); font-size: 13px; margin-top: 10px; display: none; padding: 8px; border-radius: 6px; background: rgba(239,68,68,0.15);"></div>
        `}
      </div>
    </form>
  `);

  const folderInput = $('#editProjLocalFolder');
  const folderStatus = $('#editProjFolderStatus');
  $('#browseEditProjFolderBtn').onclick = () => chooseLocalFolder(folderInput, folderStatus);

  $('#editProjectForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#submitEditProjBtn');
    const errBox = $('#editProjectErrorMsg');
    errBox.style.display = 'none';
    btn.disabled = true;
    btn.textContent = '저장 처리 중...';

    const fd = new FormData(e.target);
    const parentVal = fd.get('parent_id');
    const payload = {
      name: fd.get('name').trim(),
      description: fd.get('description')?.trim() || '',
      parent_id: (parentVal && parentVal.trim()) ? parentVal.trim() : null,
      local_folder: fd.get('local_folder')?.trim() || ''
    };

    try {
      await patch(`/api/projects/${current.id}`, payload);
      toast('사업 정보가 수정되었습니다.');
      $('#modal').close();
      setProject(current.id);
      window.location.href = `${window.location.pathname}?p=${encodeURIComponent(current.id)}`;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '변경사항 저장';
      errBox.style.display = 'block';
      errBox.textContent = err.message || '사업 정보 수정에 실패했습니다.';
    }
  };

  $('#toggleDeleteAreaBtn')?.addEventListener('click', () => {
    const area = $('#deleteConfirmArea');
    if (area) area.style.display = area.style.display === 'none' ? 'block' : 'none';
  });

  $('#closeDeleteAreaBtn')?.addEventListener('click', () => {
    const area = $('#deleteConfirmArea');
    if (area) area.style.display = 'none';
  });

  $('#confirmDeleteProjectBtn')?.addEventListener('click', async () => {
    const btn = $('#confirmDeleteProjectBtn');
    const errMsg = $('#deleteErrorMsg');
    btn.disabled = true;
    btn.textContent = '삭제 처리 중...';
    try {
      await del(`/api/projects/${current.id}`);
      toast(`'${current.name}' 사업이 완전히 삭제되었습니다.`);
      $('#modal').close();
      const remaining = state.projects.filter(x => x.id !== current.id);
      if (remaining.length > 0) {
        setProject(remaining[0].id);
        window.location.href = `/dashboard?p=${encodeURIComponent(remaining[0].id)}`;
      } else {
        localStorage.removeItem('ventureops_active_project');
        window.location.href = '/dashboard';
      }
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '네, 완전히 삭제합니다';
      if (errMsg) {
        errMsg.style.display = 'block';
        errMsg.textContent = err.message || '사업 삭제에 실패했습니다.';
      } else {
        alert(err.message || '사업 삭제에 실패했습니다.');
      }
    }
  });
}
