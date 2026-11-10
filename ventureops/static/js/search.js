/**
 * ventureops/static/js/search.js
 * 04 문서 시맨틱 검색 및 NotebookLM형 원문 대조 작업대 (Split Workspace)
 * 
 * [3-Pane NotebookLM 구조]
 * 1. 좌측 (340px): 검색 필터, 추천 키워드, 검색된 근거 인용구 카드 목록 & 등록 문서 목록
 * 2. 중앙 (Flex 1): 선택 문서 전체 원문 뷰어 (인용구 클릭 시 해당 위치 스크롤 점프 & 노란색 핑 펄스)
 * 3. 우측 (320px): 출처 기반 AI 실무 서기 (NotebookLM Copilot 챗봇) - 질의응답 및 각주 1:1 점프
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('search');
  renderNotebookSearchWorkspace();
});

let activeSearchDocId = null;
let activeSearchChunkId = null;
let currentSearchChunks = [];

async function renderNotebookSearchWorkspace() {
  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  const allDocs = (d.documents || []).filter(x => x.allowed);
  if (!activeSearchDocId && allDocs.length > 0) {
    activeSearchDocId = allDocs[0].id;
  }

  main.innerHTML = `
    ${title(
      'NOTEBOOKLM GROUNDING SEARCH',
      '문서 대조 검색 및 AI 질의응답',
      '등록된 사업 공고문, 운영지침, 신청 서류를 <b>NotebookLM 방식의 원문 대조 화면</b>에서 검색하고, 원문 인용구와 1:1 대조하며 AI 서기에게 실시간 질문합니다.',
      `<div class="row" style="gap: 8px;">
        <span class="badge teal" style="padding: 6px 12px; font-size: 12px;">원문 근거 기반 100% 검증</span>
      </div>`
    )}

    <!-- 상단 시맨틱 검색 바 -->
    <div class="card" style="margin-bottom: 14px; padding: 12px 16px;">
      <form id="evidenceSearchForm" class="stack" style="gap: 10px;">
        <div class="row" style="gap: 8px; flex-wrap: wrap;">
          <select id="searchCategoryFilter" style="width: 150px; padding: 9px 12px; border: 1px solid var(--border); border-radius: 8px; font-size: 13px;">
            <option value="">전체 문서 구분</option>
            <option value="모집공고">모집공고</option>
            <option value="운영지침">운영지침</option>
            <option value="평가지침">평가지침</option>
            <option value="신청서">신청서류</option>
          </select>
          <input name="q" id="evidenceSearchQuery" placeholder="검색할 키워드를 입력하세요 (예: 지원규모, 신청자격, 의무사항, 총사업비, 정산, 자부담)" style="flex: 1; min-width: 260px; padding: 9px 14px; font-size: 13.5px;" autofocus>
          <button type="submit" id="searchSubmitBtn" class="primary" style="padding: 9px 22px; font-size: 13.5px; font-weight: 600;">실시간 대조 검색</button>
        </div>

        <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
          <span style="font-size: 11.5px; color: var(--muted); font-weight: 600;">추천 키워드:</span>
          <button type="button" class="ghost kw-chip" data-kw="지원규모" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#지원규모</button>
          <button type="button" class="ghost kw-chip" data-kw="신청자격" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#신청자격</button>
          <button type="button" class="ghost kw-chip" data-kw="총사업비" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#총사업비</button>
          <button type="button" class="ghost kw-chip" data-kw="자부담" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#자부담</button>
          <button type="button" class="ghost kw-chip" data-kw="의무사항" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#의무사항</button>
          <button type="button" class="ghost kw-chip" data-kw="평가지표" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#평가지표</button>
          <button type="button" class="ghost kw-chip" data-kw="제출서류" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 12px;">#제출서류</button>
        </div>
      </form>
    </div>

    <!-- NotebookLM 3-Pane 대조 작업대 -->
    <div class="notebook-workspace" style="display: grid; grid-template-columns: 350px 1fr 340px; gap: 14px; min-height: 620px; height: calc(100vh - 270px);">
      
      <!-- 1. 좌측 패널: 검색 인용구 & 문서 목록 -->
      <div class="notebook-pane" style="display: flex; flex-direction: column; overflow: hidden; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
        <div class="notebook-pane-head" style="padding: 10px 12px; border-bottom: 1px solid var(--border); background: #f8fafc; display: flex; justify-content: space-between; align-items: center;">
          <strong style="font-size: 13px; color: var(--navy);">📑 검색된 인용구 (<span id="resultsCount">0</span>건)</strong>
          <small class="muted" id="searchTimeLabel">실시간 대조</small>
        </div>

        <!-- 문서 빠른 전환 탭 (검색 전에도 문서 선택 가능) -->
        <div style="padding: 8px 10px; border-bottom: 1px solid var(--border); background: #fafafa; display: flex; gap: 4px; overflow-x: auto;">
          ${allDocs.length > 0 ? allDocs.map(doc => `
            <button type="button" class="ghost search-doc-tab ${doc.id === activeSearchDocId ? 'active' : ''}" data-doc-id="${doc.id}" style="
              padding: 3px 8px; font-size: 11.5px; white-space: nowrap; border: 1px solid ${doc.id === activeSearchDocId ? 'var(--teal)' : 'var(--border)'};
              background: ${doc.id === activeSearchDocId ? '#e6f7f4' : '#fff'}; color: ${doc.id === activeSearchDocId ? 'var(--teal)' : 'inherit'}; border-radius: 4px; font-weight: ${doc.id === activeSearchDocId ? '700' : '500'};
            ">
              ${esc(doc.name.length > 14 ? doc.name.slice(0, 14) + '...' : doc.name)}
            </button>
          `).join('') : '<small class="muted">등록된 문서 없음</small>'}
        </div>

        <div id="searchCitationList" class="notebook-pane-body" style="flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px;">
          <div style="text-align: center; padding: 40px 12px; color: var(--muted); font-size: 12.5px;">
            상단 검색창에 키워드를 입력하거나 추천 키워드를 클릭하세요.<br>
            검색된 구절을 클릭하면 <b>우측 원문 위치로 즉시 스크롤 점프</b>합니다.
          </div>
        </div>
      </div>

      <!-- 2. 중앙 패널: NotebookLM 원문 뷰어 (핑 하이라이트) -->
      <div class="notebook-pane" style="display: flex; flex-direction: column; overflow: hidden; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
        <div class="notebook-pane-head" style="padding: 10px 14px; border-bottom: 1px solid var(--border); background: #f8fafc; display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 8px; overflow: hidden;">
            <span style="font-size: 15px;">📖</span>
            <strong id="activeDocTitle" style="font-size: 13.5px; color: var(--navy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${allDocs.find(x => x.id === activeSearchDocId)?.name || '문서 원문 뷰어'}
            </strong>
            <span id="activeDocCategory" class="badge teal" style="font-size: 11px;">
              ${allDocs.find(x => x.id === activeSearchDocId)?.category || '일반'}
            </span>
          </div>
          <div id="activeDocActions" style="display: flex; gap: 6px;">
            ${activeSearchDocId ? `
              <a href="/api/projects/${state.p}/documents/${activeSearchDocId}/raw" download class="button ghost" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); text-decoration: none;">
                📥 원본 파일
              </a>
            ` : ''}
          </div>
        </div>

        <div id="searchDocViewerBody" class="notebook-pane-body" style="flex: 1; overflow-y: auto; padding: 14px; background: #fafbfc;">
          <div style="text-align: center; padding: 40px; color: var(--muted); font-size: 13px;">
            문서 청크 본문을 불러오는 중입니다...
          </div>
        </div>
      </div>

      <!-- 3. 우측 패널: NotebookLM Copilot (출처 기반 AI 실무 서기) -->
      <div class="notebook-pane" style="display: flex; flex-direction: column; overflow: hidden; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
        <div class="notebook-pane-head" style="padding: 10px 12px; border-bottom: 1px solid var(--border); background: #f8fafc;">
          <strong style="font-size: 13px; color: var(--navy);">🤖 출처 기반 AI 실무 서기</strong>
          <p class="muted" style="margin: 2px 0 0 0; font-size: 11px;">현재 대조 중인 문서 내용을 바탕으로 즉시 답변합니다.</p>
        </div>

        <div style="padding: 8px 10px; border-bottom: 1px solid var(--border); background: #f8fafc; display: flex; gap: 4px; flex-wrap: wrap;">
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#지원 자격 요건</button>
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#총사업비 및 지원금</button>
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#제출 서류 목록</button>
        </div>

        <div id="searchChatMessagesArea" class="notebook-pane-body" style="flex: 1; overflow-y: auto; padding: 12px; background: #f8fafc; display: flex; flex-direction: column; gap: 10px;">
          <div class="chat-msg agent" style="background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; font-size: 12px; line-height: 1.5;">
            <b>🤖 AI 실무 서기:</b><br>
            선택된 문서 원문을 정밀 대조하고 있습니다. 규정이나 지원 조건에 대해 궁금하신 점을 질문하시면 <b>원문 각주</b>와 함께 답변해 드립니다.
          </div>
        </div>

        <form id="searchCopilotForm" style="display: flex; gap: 6px; padding: 10px; border-top: 1px solid var(--border); background: #fff;">
          <input id="searchCopilotInput" placeholder="이 문서에 대해 질문하세요..." style="flex: 1; padding: 8px 10px; font-size: 12px; border-radius: 6px; border: 1px solid var(--border);">
          <button type="submit" id="searchSendCopilotBtn" class="primary" style="padding: 8px 14px; font-size: 12px; white-space: nowrap;">질문</button>
        </form>
      </div>

    </div>
  `;

  // 1. 초기 활성 문서 청크 로드
  if (activeSearchDocId) {
    loadSearchDocChunks(activeSearchDocId);
  }

  // 2. 문서 빠른 전환 탭 바인딩
  document.querySelectorAll('.search-doc-tab').forEach(btn => {
    btn.onclick = () => {
      const docId = btn.dataset.docId;
      if (docId) {
        activeSearchDocId = docId;
        document.querySelectorAll('.search-doc-tab').forEach(b => {
          const isAct = b.dataset.docId === docId;
          b.style.borderColor = isAct ? 'var(--teal)' : 'var(--border)';
          b.style.background = isAct ? '#e6f7f4' : '#fff';
          b.style.color = isAct ? 'var(--teal)' : 'inherit';
          b.style.fontWeight = isAct ? '700' : '500';
        });

        const curDoc = allDocs.find(x => x.id === docId);
        if (curDoc) {
          const titleEl = $('#activeDocTitle');
          const catEl = $('#activeDocCategory');
          const actEl = $('#activeDocActions');
          if (titleEl) titleEl.textContent = curDoc.name;
          if (catEl) catEl.textContent = curDoc.category || '일반';
          if (actEl) actEl.innerHTML = `<a href="/api/projects/${state.p}/documents/${curDoc.id}/raw" download class="button ghost" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); text-decoration: none;">📥 원본 파일</a>`;
        }

        loadSearchDocChunks(docId);
      }
    };
  });

  // 3. 추천 키워드 칩 바인딩
  document.querySelectorAll('.kw-chip').forEach(btn => {
    btn.onclick = () => {
      const kw = btn.dataset.kw;
      const input = $('#evidenceSearchQuery');
      if (input) {
        input.value = kw;
        $('#evidenceSearchForm')?.dispatchEvent(new Event('submit'));
      }
    };
  });

  // 4. 검색 폼 제출 바인딩
  $('#evidenceSearchForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = $('#evidenceSearchQuery').value.trim();
    if (!query) return;

    const category = $('#searchCategoryFilter').value;
    const btn = $('#searchSubmitBtn');
    const citationList = $('#searchCitationList');
    const countEl = $('#resultsCount');

    btn.disabled = true;
    btn.textContent = '검색 중...';
    citationList.innerHTML = '<div style="padding: 30px; text-align: center; color: var(--muted); font-size: 12px;">원문 인용구 실시간 매칭 중...</div>';

    try {
      const categoryParam = category ? `&category=${encodeURIComponent(category)}` : '';
      const results = await get(`/api/projects/${state.p}/search?q=${encodeURIComponent(query)}${categoryParam}`);
      btn.disabled = false;
      btn.textContent = '실시간 대조 검색';

      if (!results || results.length === 0) {
        if (countEl) countEl.textContent = '0';
        citationList.innerHTML = empty('일치하는 구절이 없습니다.', `'${esc(query)}' 키워드가 포함된 문단을 찾지 못했습니다.`);
        return;
      }

      if (countEl) countEl.textContent = results.length;

      const searchTerms = query.split(/\s+/).filter(Boolean);

      // 인용구 목록 렌더링
      citationList.innerHTML = results.map(r => `
        <div class="search-citation-card" data-chunk-id="${r.id}" data-doc-id="${r.version_id}" style="
          background: #fff; padding: 10px; border-radius: 6px; border: 1px solid var(--border); cursor: pointer; transition: all 0.15s; font-size: 12px;
        ">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <strong style="color: var(--navy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px;">${esc(r.document_name)}</strong>
            <span class="badge" style="font-size: 10.5px;">📍 ${esc(r.location || '원문')}</span>
          </div>
          <div style="color: #334155; line-height: 1.5; max-height: 60px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;">
            ${highlightSearchTerms(r.quote, searchTerms)}
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px; padding-top: 4px; border-top: 1px dashed #e2e8f0; font-size: 11px; color: var(--muted);">
            <span>연관도 스코어: <b>${r.score}</b></span>
            <span style="color: var(--teal); font-weight: 600;">원문 점프 ↗</span>
          </div>
        </div>
      `).join('');

      // 인용구 카드 클릭 시 -> 중앙 원문 뷰어로 점프!
      citationList.querySelectorAll('.search-citation-card').forEach(card => {
        card.onclick = async () => {
          const docId = card.dataset.docId;
          const chunkId = card.dataset.chunkId;

          citationList.querySelectorAll('.search-citation-card').forEach(c => {
            c.style.borderColor = 'var(--border)';
            c.style.background = '#fff';
          });
          card.style.borderColor = 'var(--teal)';
          card.style.background = '#f2f8f5';

          await jumpToSearchEvidence(docId, chunkId, searchTerms);
        };
      });

      // 첫 번째 인용구 자동 선택 점프
      if (results[0]) {
        const firstCard = citationList.querySelector('.search-citation-card');
        if (firstCard) firstCard.click();
      }

    } catch (err) {
      btn.disabled = false;
      btn.textContent = '실시간 대조 검색';
      citationList.innerHTML = `<div style="padding: 20px; color: var(--bad); text-align: center;">${esc(err.message)}</div>`;
    }
  });

  // 5. 추천 질문 칩 바인딩
  document.querySelectorAll('.quick-search-q').forEach(chip => {
    chip.onclick = () => {
      const q = chip.textContent.replace('#', '').trim();
      const input = $('#searchCopilotInput');
      if (input) {
        input.value = q;
        $('#searchCopilotForm')?.dispatchEvent(new Event('submit'));
      }
    };
  });

  // 6. AI 서기 질의응답 폼 바인딩
  $('#searchCopilotForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#searchCopilotInput');
    const query = input.value.trim();
    if (!query) return;

    input.value = '';
    appendSearchChatMessage('user', query);

    const btn = $('#searchSendCopilotBtn');
    btn.disabled = true;

    try {
      const res = await post(`/api/projects/${state.p}/ask`, {
        query: query,
        doc_id: activeSearchDocId || null
      });

      appendSearchAgentMessage(res.answer, res.sources || []);
    } catch (err) {
      appendSearchChatMessage('agent', `⚠️ 답변 생성 실패: ${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  });
}

/**
 * 키워드 하이라이팅 헬퍼
 */
function highlightSearchTerms(text, terms) {
  let safe = esc(text);
  terms.forEach(t => {
    if (!t) return;
    const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    safe = safe.replace(re, '<mark style="background:#ffea79; color:#111; padding:1px 3px; border-radius:3px; font-weight:600;">$1</mark>');
  });
  return safe;
}

/**
 * 중앙 패널: 특정 문서의 청크 본문 로드 및 표시
 */
async function loadSearchDocChunks(docId, highlightChunkId = null, highlightTerms = []) {
  const container = $('#searchDocViewerBody');
  if (!container) return;

  container.innerHTML = '<div style="text-align:center; padding:30px;" class="muted">문서 본문을 파싱하여 렌더링 중...</div>';

  try {
    const data = await get(`/api/projects/${state.p}/documents/${docId}/chunks`);
    currentSearchChunks = data.chunks || [];

    if (!currentSearchChunks.length) {
      container.innerHTML = '<div style="text-align:center; padding:30px;" class="muted">추출된 텍스트 청크가 없습니다.</div>';
      return;
    }

    container.innerHTML = currentSearchChunks.map((chunk, idx) => `
      <div class="highlight-chunk ${chunk.id === highlightChunkId ? 'active-chunk' : ''}" id="search-chunk-${chunk.id}" data-chunk-id="${chunk.id}" style="
        padding: 10px 12px; margin-bottom: 10px; border-radius: 6px; border: 1px solid #e2e8f0; background: #fff; transition: all 0.2s;
      ">
        <div class="row" style="justify-content: space-between; margin-bottom: 4px;">
          <small class="muted" style="font-weight: 600; color: var(--navy);">📍 ${esc(chunk.location || `p.${chunk.page || 1}`)}</small>
          <small class="muted" style="font-size: 11px;">구간 #${idx + 1}</small>
        </div>
        <div style="font-size: 12.5px; line-height: 1.65; color: #334155; white-space: pre-wrap;">${highlightTerms.length ? highlightSearchTerms(chunk.quote, highlightTerms) : esc(chunk.quote)}</div>
      </div>
    `).join('');

    if (highlightChunkId) {
      const targetElem = document.getElementById(`search-chunk-${highlightChunkId}`);
      if (targetElem) {
        targetElem.classList.add('active-chunk');
        targetElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  } catch (err) {
    container.innerHTML = `<div style="color:var(--bad); padding:20px;">문서를 불러오지 못했습니다: ${esc(err.message)}</div>`;
  }
}

/**
 * 인용구 클릭 시 해당 원문 위치로 스크롤 점프 & 핑 하이라이트 (1:1 점프)
 */
async function jumpToSearchEvidence(docId, chunkId, terms = []) {
  if (!docId) return;

  const d = state.data;
  const allDocs = (d.documents || []).filter(x => x.allowed);
  const curDoc = allDocs.find(x => x.id === docId);

  if (curDoc) {
    const titleEl = $('#activeDocTitle');
    const catEl = $('#activeDocCategory');
    const actEl = $('#activeDocActions');
    if (titleEl) titleEl.textContent = curDoc.name;
    if (catEl) catEl.textContent = curDoc.category || '일반';
    if (actEl) actEl.innerHTML = `<a href="/api/projects/${state.p}/documents/${curDoc.id}/raw" download class="button ghost" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); text-decoration: none;">📥 원본 파일</a>`;
  }

  if (docId !== activeSearchDocId) {
    activeSearchDocId = docId;
    document.querySelectorAll('.search-doc-tab').forEach(b => {
      const isAct = b.dataset.docId === docId;
      b.style.borderColor = isAct ? 'var(--teal)' : 'var(--border)';
      b.style.background = isAct ? '#e6f7f4' : '#fff';
      b.style.color = isAct ? 'var(--teal)' : 'inherit';
      b.style.fontWeight = isAct ? '700' : '500';
    });
    await loadSearchDocChunks(docId, chunkId, terms);
  } else {
    // 이미 동일 문서인 경우 스크롤 및 펄스 하이라이트만 작동
    document.querySelectorAll('.highlight-chunk').forEach(c => c.classList.remove('active-chunk'));
    const target = document.getElementById(`search-chunk-${chunkId}`);
    if (target) {
      target.classList.add('active-chunk');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  toast(`원문 대조 위치로 스크롤 점프했습니다.`);
}

function appendSearchChatMessage(sender, text) {
  const area = $('#searchChatMessagesArea');
  if (!area) return;

  const div = document.createElement('div');
  div.className = `chat-msg ${sender}`;
  div.style.cssText = sender === 'user'
    ? 'background: var(--teal); color: #fff; padding: 8px 12px; border-radius: 8px; align-self: flex-end; max-width: 85%; font-size: 12px; line-height: 1.5;'
    : 'background: #fff; border: 1px solid #e2e8f0; padding: 10px; border-radius: 8px; font-size: 12px; line-height: 1.5;';

  div.innerHTML = sender === 'user' ? esc(text) : `<b>🤖 AI 서기:</b><br>${esc(text)}`;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function appendSearchAgentMessage(answer, sources) {
  const area = $('#searchChatMessagesArea');
  if (!area) return;

  const div = document.createElement('div');
  div.className = 'chat-msg agent';
  div.style.cssText = 'background: #fff; border: 1px solid #e2e8f0; padding: 10px; border-radius: 8px; font-size: 12px; line-height: 1.5;';

  let formattedAnswer = esc(answer);
  sources.forEach((s, idx) => {
    const footnoteMark = `[${idx + 1}]`;
    const badge = `<button type="button" class="cite-badge" data-ev-id="${s.evidence_id}" style="
      background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; border-radius: 4px; padding: 0 4px; font-size: 11px; font-weight: 700; cursor: pointer; margin: 0 2px;
    " title="원문 보기 (${esc(s.doc_name)} - ${esc(s.location)})">${footnoteMark}</button>`;
    formattedAnswer = formattedAnswer.replace(footnoteMark, badge);
  });

  let sourcesHtml = '';
  if (sources.length > 0) {
    sourcesHtml = `
      <div style="margin-top: 10px; padding-top: 8px; border-top: 1px dashed #cbd5e1; font-size: 11px; color: var(--muted);">
        <b style="color: var(--navy);">📚 원문 출처 각주 (클릭 시 원문 점프):</b>
        <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
          ${sources.map((s, idx) => `
            <div class="search-footnote-item" data-ev-id="${s.evidence_id}" style="cursor: pointer; padding: 3px 6px; background: #f8fafc; border-radius: 4px; border: 1px solid #e2e8f0;">
              <b>[${idx + 1}]</b> <span style="color: var(--navy); font-weight: 600;">${esc(s.doc_name)}</span> (📍 ${esc(s.location)}): "${esc(s.quote.slice(0, 50))}..."
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  div.innerHTML = `
    <b>🤖 AI 실무 서기:</b><br>
    <div style="margin-top: 4px;">${formattedAnswer}</div>
    ${sourcesHtml}
  `;

  // 각주 클릭 시 원문 위치로 스크롤 점프
  div.querySelectorAll('.cite-badge, .search-footnote-item').forEach(btn => {
    btn.onclick = async () => {
      const evId = btn.dataset.evId;
      if (evId) {
        try {
          const ctx = await get(`/api/projects/${state.p}/evidence/${evId}/context`);
          const docId = ctx.document?.id;
          if (docId) {
            await jumpToSearchEvidence(docId, evId);
          }
        } catch (err) {
          console.error('Footnote jump failed', err);
        }
      }
    };
  });

  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}
