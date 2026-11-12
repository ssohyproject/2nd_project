/**
 * ventureops/static/js/search.js
 * 04 문서 시맨틱 검색 및 NotebookLM형 원문 대조 작업대 (Split Workspace)
 * 
 * [3-Pane NotebookLM 구조]
 * 1. 좌측 (340px): 검색 필터, 추천 키워드, 검색된 근거 인용구 카드 목록 & 등록 문서 목록
 * 2. 중앙 (Flex 1): 선택 문서 전체 원문 뷰어 (인용구 클릭 시 해당 위치 스크롤 점프 & 노란색 핑 펄스)
 * 3. 우측 (320px): 출처 기반 공고·서류 전담 AI 실무 서기 - 질의응답 및 각주 1:1 점프
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('search');
  renderNotebookSearchWorkspace();
});

let activeSearchDocId = null;
let activeSearchChunkId = null;
let currentSearchChunks = [];
let searchDocViewMode = 'paper'; // 'paper' (연속 문서 뷰) 또는 'chunk' (청크 분할 뷰)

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
      '🔍 전체 문서검색함 (NotebookLM 3-Pane)',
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

        <!-- 문서 빠른 전환 탭 (검색 전에도 문서 선택 가능) 및 파일 관리 버튼 -->
        <div style="padding: 8px 10px; border-bottom: 1px solid var(--border); background: #fafafa; display: flex; justify-content: space-between; align-items: center; gap: 6px;">
          <div style="display: flex; gap: 4px; overflow-x: auto; flex: 1;">
            ${allDocs.length > 0 ? allDocs.map(doc => `
              <button type="button" class="ghost search-doc-tab ${doc.id === activeSearchDocId ? 'active' : ''}" data-doc-id="${doc.id}" style="
                padding: 3px 8px; font-size: 11.5px; white-space: nowrap; border: 1px solid ${doc.id === activeSearchDocId ? 'var(--teal)' : 'var(--border)'};
                background: ${doc.id === activeSearchDocId ? '#e6f7f4' : '#fff'}; color: ${doc.id === activeSearchDocId ? 'var(--teal)' : 'inherit'}; border-radius: 4px; font-weight: ${doc.id === activeSearchDocId ? '700' : '500'};
              ">
                ${esc(doc.name.length > 12 ? doc.name.slice(0, 12) + '...' : doc.name)}
              </button>
            `).join('') : '<small class="muted" style="padding: 4px;">등록된 문서 없음</small>'}
          </div>
          <div style="display: flex; gap: 4px; flex-shrink: 0;">
            <button type="button" id="searchUploadDocBtn" class="primary" style="padding: 3px 7px; font-size: 11px; white-space: nowrap;" title="새 서류 등록">＋ 등록</button>
            <button type="button" id="searchManageDocsBtn" class="ghost" style="padding: 3px 7px; font-size: 11px; white-space: nowrap; border: 1px solid var(--border); background: #fff;" title="등록 문서 일괄 관리 및 삭제">⚙️ 관리</button>
          </div>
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
          <div id="activeDocActions" style="display: flex; gap: 6px; align-items: center;">
            <!-- 동적 렌더링 (renderActiveDocActions) -->
          </div>
        </div>

        <div id="searchDocViewerBody" class="notebook-pane-body" style="flex: 1; overflow-y: auto; padding: 14px; background: #fafbfc;">
          <div style="text-align: center; padding: 40px; color: var(--muted); font-size: 13px;">
            문서 청크 본문을 불러오는 중입니다...
          </div>
        </div>
      </div>

      <!-- 3. 우측 패널: 출처 기반 AI 실무 서기 -->
      <div class="notebook-pane" style="display: flex; flex-direction: column; overflow: hidden; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
        <div class="notebook-pane-head" style="padding: 10px 12px; border-bottom: 1px solid var(--border); background: #f8fafc;">
          <strong style="font-size: 13px; color: var(--navy);">🤖 공고·서류 전담 AI 실무 서기</strong>
          <p class="muted" style="margin: 2px 0 0 0; font-size: 11px;">현재 대조 중인 문서 내용을 바탕으로 즉시 답변합니다.</p>
        </div>

        <div style="padding: 8px 10px; border-bottom: 1px solid var(--border); background: #f8fafc; display: flex; gap: 4px; flex-wrap: wrap;">
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#지원 자격 요건</button>
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#총사업비 및 지원금</button>
          <button type="button" class="ghost quick-search-q" style="font-size: 11px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px;">#제출 서류 목록</button>
        </div>

        <div id="searchChatMessagesArea" class="notebook-pane-body" style="flex: 1; overflow-y: auto; padding: 12px; background: #f8fafc; display: flex; flex-direction: column; gap: 10px;">
          <div class="chat-msg agent" style="background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; font-size: 12px; line-height: 1.5;">
            <b>🤖 공고·서류 전담 AI 실무 서기:</b><br>
            선택된 문서 원문을 정밀 대조하고 있습니다. 규정이나 지원 조건에 대해 궁금하신 점을 질문하시면 <b>원문 각주</b>와 함께 답변해 드립니다.
          </div>
        </div>

        <form id="searchCopilotForm" style="display: flex; gap: 6px; padding: 10px; border-top: 1px solid var(--border); background: #fff;">
          <input id="searchCopilotInput" placeholder="공고 및 서류 내용에 대해 무엇이든 질문하세요..." style="flex: 1; padding: 8px 10px; font-size: 12px; border-radius: 6px; border: 1px solid var(--border);">
          <button type="submit" id="searchSendCopilotBtn" class="primary" style="padding: 8px 14px; font-size: 12px; white-space: nowrap;">질문</button>
        </form>
      </div>

    </div>
  `;

  const initialDoc = allDocs.find(x => x.id === activeSearchDocId);
  renderActiveDocActions(initialDoc);

  if (activeSearchDocId) {
    loadSearchDocChunks(activeSearchDocId);
  }

  // 문서 등록 및 관리 모달 바인딩
  $('#searchUploadDocBtn')?.addEventListener('click', showUploadDocumentModal);
  $('#searchManageDocsBtn')?.addEventListener('click', showManageDocumentsModal);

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
          if (titleEl) titleEl.textContent = curDoc.name;
          if (catEl) catEl.textContent = curDoc.category || '일반';
          renderActiveDocActions(curDoc);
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
        <div class="search-citation-card" data-chunk-id="${r.id}" data-doc-id="${r.version_id}" data-quote="${esc(r.quote || '')}" style="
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
          const quote = card.dataset.quote || '';

          citationList.querySelectorAll('.search-citation-card').forEach(c => {
            c.style.borderColor = 'var(--border)';
            c.style.background = '#fff';
          });
          card.style.borderColor = 'var(--teal)';
          card.style.background = '#f2f8f5';

          await jumpToSearchEvidence(docId, chunkId, searchTerms, quote);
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
 * 활성 문서 헤더 액션 렌더링 (다운로드 및 삭제, 연속/청크 뷰 전환)
 */
function renderActiveDocActions(curDoc) {
  const actEl = $('#activeDocActions');
  if (!actEl) return;
  if (!curDoc) {
    actEl.innerHTML = '';
    return;
  }
  actEl.innerHTML = `
    <div style="display: inline-flex; border: 1px solid var(--border); border-radius: 4px; overflow: hidden; background: #fff;">
      <button type="button" id="searchBtnViewPaper" class="ghost" style="padding: 2px 7px; font-size: 11px; border: none; background: ${searchDocViewMode === 'paper' ? '#0f766e' : '#fff'}; color: ${searchDocViewMode === 'paper' ? '#fff' : '#475569'}; font-weight: 600;">📄 연속 문서</button>
      <button type="button" id="searchBtnViewChunk" class="ghost" style="padding: 2px 7px; font-size: 11px; border: none; border-left: 1px solid var(--border); background: ${searchDocViewMode === 'chunk' ? '#0f766e' : '#fff'}; color: ${searchDocViewMode === 'chunk' ? '#fff' : '#475569'}; font-weight: 600;">📑 청크 분할</button>
    </div>
    <a href="/api/projects/${state.p}/documents/${curDoc.id}/raw" download="${esc(curDoc.name)}" class="button ghost" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid var(--border); text-decoration: none;" title="원본 파일 (${esc(curDoc.name)}) 다운로드">
      📥 원본 파일
    </a>
    <button type="button" id="btnDeleteCurrentDoc" class="button ghost" style="padding: 2px 8px; font-size: 11.5px; border: 1px solid #fecaca; color: #dc2626; background: #fef2f2; cursor: pointer;" title="서류 영구 삭제">
      🗑️ 삭제
    </button>
  `;
  bindDocViewModeButtons();
  $('#btnDeleteCurrentDoc')?.addEventListener('click', () => {
    searchDeleteDocument(curDoc.id, curDoc.name);
  });
}

function bindDocViewModeButtons() {
  const btnPaper = $('#searchBtnViewPaper');
  const btnChunk = $('#searchBtnViewChunk');
  if (btnPaper && btnChunk) {
    btnPaper.onclick = () => {
      if (searchDocViewMode === 'paper') return;
      searchDocViewMode = 'paper';
      btnPaper.style.background = '#0f766e';
      btnPaper.style.color = '#fff';
      btnChunk.style.background = '#fff';
      btnChunk.style.color = '#475569';
      if (activeSearchDocId) loadSearchDocChunks(activeSearchDocId);
    };
    btnChunk.onclick = () => {
      if (searchDocViewMode === 'chunk') return;
      searchDocViewMode = 'chunk';
      btnChunk.style.background = '#0f766e';
      btnChunk.style.color = '#fff';
      btnPaper.style.background = '#fff';
      btnPaper.style.color = '#475569';
      if (activeSearchDocId) loadSearchDocChunks(activeSearchDocId);
    };
  }
}

/**
 * 특정 청크 요소를 정확하게 탐색 (1차: ID, 2차: 인용구 텍스트, 3차: 키워드)
 */
function findChunkElement(container, chunkId, quoteSnippet = '', terms = []) {
  if (!container) return null;

  // 1차: ID 기반 직접 매칭
  if (chunkId) {
    const el = document.getElementById(`search-chunk-${chunkId}`) ||
               container.querySelector(`[data-chunk-id="${chunkId}"]`);
    if (el) return el;
  }

  // 2차: quoteSnippet 텍스트 기반 매칭 (각주나 검색 결과의 인용구 내용으로 청크 탐색)
  if (quoteSnippet && typeof quoteSnippet === 'string') {
    const cleanSnippet = quoteSnippet.replace(/\s+/g, ' ').trim().slice(0, 30);
    if (cleanSnippet.length >= 4) {
      const allChunks = container.querySelectorAll('.highlight-chunk');
      for (const el of allChunks) {
        const text = el.textContent.replace(/\s+/g, ' ');
        if (text.includes(cleanSnippet)) {
          return el;
        }
      }
    }
  }

  // 3차: 검색 키워드(terms)가 포함된 첫 번째 청크 매칭
  if (terms && terms.length > 0) {
    const allChunks = container.querySelectorAll('.highlight-chunk');
    for (const el of allChunks) {
      const text = el.textContent.toLowerCase();
      if (terms.some(t => t && t.length >= 2 && text.includes(t.toLowerCase()))) {
        return el;
      }
    }
  }

  return null;
}

/**
 * 중앙 원문 뷰어 내부에서 타겟 청크로 정확히 스크롤 점프 및 노란색 펄스 하이라이트
 */
function scrollToChunkInViewer(target) {
  const container = document.getElementById('searchDocViewerBody');
  if (!container || !target) return false;

  // 기존 활성 하이라이트 초기화
  container.querySelectorAll('.highlight-chunk').forEach(c => {
    c.classList.remove('active-chunk');
    c.style.background = '';
    c.style.borderLeft = '';
    c.style.boxShadow = '';
  });

  // 타겟 청크 활성화 & 펄스 하이라이트 부여
  target.classList.add('active-chunk');
  target.style.background = '#fef08a';
  target.style.borderLeft = '4px solid #ca8a04';
  target.style.boxShadow = '0 0 0 3px rgba(234, 179, 8, 0.45)';
  target.style.borderRadius = '4px';

  // 컨테이너 스크롤 탑 수학적 계산 (flex/overflow-y:auto 내부 스크롤 완벽 보장)
  const cRect = container.getBoundingClientRect();
  const tRect = target.getBoundingClientRect();
  const currentScrollTop = container.scrollTop;
  const targetScrollTop = tRect.top - cRect.top + currentScrollTop - (container.clientHeight / 2) + (tRect.height / 2);

  container.scrollTo({
    top: Math.max(0, targetScrollTop),
    behavior: 'smooth'
  });

  // 브라우저 네이티브 scrollIntoView 보조 호출
  try {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (_) {}

  // 2.5초 후 은은한 하이라이트로 페이드
  setTimeout(() => {
    if (target.classList.contains('active-chunk')) {
      target.style.background = '#fef9c3';
      target.style.boxShadow = '0 0 0 1px rgba(234, 179, 8, 0.25)';
    }
  }, 2500);

  return true;
}

/**
 * 중앙 패널: 특정 문서의 청크 본문 로드 및 표시 (연속 종이 뷰 & 청크 뷰 지원)
 */
async function loadSearchDocChunks(docId, highlightChunkId = null, highlightTerms = [], quoteSnippet = null) {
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

    if (searchDocViewMode === 'paper') {
      // 📄 연속 문서 종이 뷰 (Continuous Paper View)
      container.innerHTML = `
        <div class="paper-document-view" style="
          background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', sans-serif;
        ">
          <div style="border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 800; font-size: 13px; color: var(--navy);">${esc(data.document?.name || '문서 원문')}</span>
            <span class="badge" style="font-size: 10px;">${esc(data.document?.category || '일반')}</span>
          </div>

          <div class="paper-body" style="font-size: 13px; line-height: 1.85; color: #1e293b;">
            ${currentSearchChunks.map((chunk, idx) => `
              <div class="paper-paragraph highlight-chunk ${chunk.id === highlightChunkId ? 'active-chunk' : ''}" id="search-chunk-${chunk.id}" data-chunk-id="${chunk.id}" style="
                position: relative; padding: 6px 8px; margin-bottom: 8px; border-radius: 4px; transition: background 0.25s, box-shadow 0.25s; border-left: 3px solid transparent;
              ">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                  <span class="paper-loc-badge" style="font-size: 10px; font-weight: 700; color: #64748b; background: #f1f5f9; padding: 1px 5px; border-radius: 3px;">
                    📍 ${esc(chunk.location || `p.${chunk.page || 1}`)}
                  </span>
                  <span style="font-size: 10px; color: #94a3b8;">#${idx + 1}</span>
                </div>
                <div style="white-space: pre-wrap; word-break: break-word;">${highlightTerms.length ? highlightSearchTerms(chunk.quote, highlightTerms) : esc(chunk.quote)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      // 📑 청크 분할 타일 뷰 (개별 인용구 확인용)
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
    }

    // DOM 렌더링 완료 후 대상 청크로 스크롤 및 하이라이트
    if (highlightChunkId || quoteSnippet) {
      setTimeout(() => {
        const target = findChunkElement(container, highlightChunkId, quoteSnippet, highlightTerms);
        if (target) {
          scrollToChunkInViewer(target);
        }
      }, 60);
    }
  } catch (err) {
    container.innerHTML = `<div style="color:var(--bad); padding:20px;">문서를 불러오지 못했습니다: ${esc(err.message)}</div>`;
  }
}

/**
 * 인용구 또는 출처 각주 클릭 시 해당 원문 위치로 스크롤 점프 & 핑 하이라이트 (1:1 점프)
 */
async function jumpToSearchEvidence(docId, chunkId, terms = [], quoteSnippet = '') {
  if (!docId) {
    docId = activeSearchDocId;
  }
  if (!docId) return;

  const d = state.data;
  const allDocs = (d.documents || []).filter(x => x.allowed);
  const curDoc = allDocs.find(x => x.id === docId);

  if (curDoc) {
    const titleEl = $('#activeDocTitle');
    const catEl = $('#activeDocCategory');
    if (titleEl) titleEl.textContent = curDoc.name;
    if (catEl) catEl.textContent = curDoc.category || '일반';
    try {
      renderActiveDocActions(curDoc);
    } catch (e) {
      console.warn('renderActiveDocActions error:', e);
    }
  }

  // 상단 탭 활성화 상태 UI 동기화
  document.querySelectorAll('.search-doc-tab').forEach(b => {
    const isAct = b.dataset.docId === docId;
    b.style.borderColor = isAct ? 'var(--teal)' : 'var(--border)';
    b.style.background = isAct ? '#e6f7f4' : '#fff';
    b.style.color = isAct ? 'var(--teal)' : 'inherit';
    b.style.fontWeight = isAct ? '700' : '500';
  });

  const container = document.getElementById('searchDocViewerBody');
  const needReload = (docId !== activeSearchDocId) ||
                     !container ||
                     !container.querySelector('.highlight-chunk') ||
                     (!findChunkElement(container, chunkId, quoteSnippet, terms));

  activeSearchDocId = docId;

  if (needReload) {
    await loadSearchDocChunks(docId, chunkId, terms, quoteSnippet);
  } else {
    // 이미 해당 문서의 청크들이 렌더링되어 있는 경우 즉시 스크롤 점프
    const target = findChunkElement(container, chunkId, quoteSnippet, terms);
    if (target) {
      scrollToChunkInViewer(target);
    } else {
      await loadSearchDocChunks(docId, chunkId, terms, quoteSnippet);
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
    const evId = s.id || s.evidence_id || '';
    const docId = s.version_id || s.document_id || activeSearchDocId || '';
    const quote = esc((s.quote || '').slice(0, 100));
    const badge = `<button type="button" class="cite-badge" data-ev-id="${evId}" data-doc-id="${docId}" data-quote="${quote}" style="
      background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; border-radius: 4px; padding: 0 4px; font-size: 11px; font-weight: 700; cursor: pointer; margin: 0 2px;
    " title="원문 보기 (${esc(s.doc_name || s.document_name || '문서')} - ${esc(s.location || '원문')})">[출처 ${idx + 1}]</button>`;
    
    // [출처 1], [출처1], [1] 모두 지원
    formattedAnswer = formattedAnswer
      .replace(new RegExp(`\\[출처\\s*${idx + 1}\\]`, 'g'), badge)
      .replace(new RegExp(`\\[${idx + 1}\\]`, 'g'), badge);
  });

  let sourcesHtml = '';
  if (sources.length > 0) {
    sourcesHtml = `
      <div style="margin-top: 10px; padding-top: 8px; border-top: 1px dashed #cbd5e1; font-size: 11px; color: var(--muted);">
        <b style="color: var(--navy);">📚 원문 출처 각주 (클릭 시 원문 점프):</b>
        <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
          ${sources.map((s, idx) => {
            const evId = s.id || s.evidence_id || '';
            const docId = s.version_id || s.document_id || activeSearchDocId || '';
            const quote = esc((s.quote || '').slice(0, 100));
            return `
              <div class="search-footnote-item" data-ev-id="${evId}" data-doc-id="${docId}" data-quote="${quote}" style="cursor: pointer; padding: 4px 7px; background: #f8fafc; border-radius: 4px; border: 1px solid #e2e8f0; transition: background 0.15s;" onmouseover="this.style.background='#e0f2fe'" onmouseout="this.style.background='#f8fafc'">
                <b>[출처 ${idx + 1}]</b> <span style="color: var(--navy); font-weight: 600;">${esc(s.doc_name || s.document_name || '문서')}</span> (📍 ${esc(s.location || '원문')}): "${esc((s.quote || '').slice(0, 50))}..."
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  div.innerHTML = `
    <b>🤖 AI 실무 서기:</b><br>
    <div style="margin-top: 4px;">${formattedAnswer}</div>
    ${sourcesHtml}
  `;

  // 각주 및 출처 배지 클릭 시 원문 위치로 스크롤 점프
  div.querySelectorAll('.cite-badge, .search-footnote-item').forEach(btn => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const evId = btn.dataset.evId;
      let docId = btn.dataset.docId;
      const quote = btn.dataset.quote || '';

      if (!docId && evId) {
        try {
          const ctx = await get(`/api/projects/${state.p}/evidence/${evId}/context`);
          docId = ctx.document?.id;
        } catch (err) {
          console.warn('Context lookup failed, fallback to activeSearchDocId', err);
          docId = activeSearchDocId;
        }
      }
      if (!docId) {
        docId = activeSearchDocId;
      }
      if (docId) {
        await jumpToSearchEvidence(docId, evId, [], quote);
      }
    };
  });

  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

/**
 * 7. 서류 영구 삭제 (3번 요구사항)
 */
async function searchDeleteDocument(docId, docName) {
  if (!confirm(`'${docName}' 서류를 정말 삭제하시겠습니까?\n\n※ 삭제 시 원본 파일과 함께 본문에서 추출된 모든 인용구 및 검색 색인이 즉시 영구 제거됩니다.`)) {
    return;
  }
  try {
    await del(`/api/projects/${state.p}/documents/${docId}`);
    toast(`'${docName}' 서류가 삭제되었습니다.`);

    // 사업 데이터 최신화
    state.data = await get(`/api/projects/${state.p}/overview`);
    const remainingDocs = (state.data?.documents || []).filter(x => x.allowed);
    if (activeSearchDocId === docId) {
      activeSearchDocId = remainingDocs.length > 0 ? remainingDocs[0].id : null;
    }
    await renderNotebookSearchWorkspace();
  } catch (err) {
    alert(err.message || '서류 삭제에 실패했습니다.');
  }
}

/**
 * 8. 새 서류 등록 모달
 */
function showUploadDocumentModal() {
  dialog(`
    <div style="max-width: 520px; padding: 4px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">
        <h2 style="font-size: 16px; font-weight: 700; color: var(--navy); margin: 0;">📤 새 사업 서류 등록</h2>
        <button type="button" data-action="close" class="ghost" style="border: none; font-size: 16px; cursor: pointer;">✕</button>
      </div>
      <p class="muted" style="font-size: 12px; margin-top: 0; margin-bottom: 14px;">
        공고문, 운영지침, 서식양식 또는 신청팀 제출서류를 등록하면 자동으로 본문이 파싱되어 실시간 원문 대조 검색함에 반영됩니다.
      </p>
      <form id="searchUploadForm" class="stack" style="gap: 12px;">
        <label>
          문서 구분 <span style="color: var(--bad);">*</span>
          <select name="category" required style="width: 100%; padding: 8px; border: 1px solid var(--border); border-radius: 6px; font-size: 13px;">
            <option value="모집공고">모집공고문</option>
            <option value="운영지침">운영지침</option>
            <option value="평가지침">평가지침</option>
            <option value="서식양식">서식양식</option>
            <option value="신청서">신청서류</option>
            <option value="기타">기타 참고문서</option>
          </select>
        </label>

        <label>
          신청자 / 주관처 식별자 (선택)
          <input name="applicant" placeholder="신청서인 경우 접수번호 또는 기업명 입력 (공고문인 경우 비워둠)" style="width: 100%; padding: 8px; border: 1px solid var(--border); border-radius: 6px; font-size: 12.5px;">
        </label>

        <label class="upload" style="display: block; padding: 20px; border: 2px dashed #94a3b8; border-radius: 8px; text-align: center; cursor: pointer; background: #f8fafc;">
          <div style="font-size: 24px; margin-bottom: 4px;">📁</div>
          <b style="font-size: 13px; color: var(--navy);">파일 선택 또는 드래그</b>
          <p class="muted" style="margin: 4px 0 10px 0; font-size: 11.5px;">PDF, HWP, HWPX, DOCX, XLSX, TXT (최대 20MB)</p>
          <input type="file" name="file" required accept=".pdf,.docx,.hwpx,.xlsx,.txt,.md,.hwp" style="margin: 0 auto;">
        </label>

        <div class="row" style="margin-top: 10px; justify-content: flex-end; gap: 8px;">
          <button type="button" data-action="close" class="ghost" style="border: 1px solid var(--border); padding: 8px 14px;">취소</button>
          <button type="submit" id="searchSubmitUploadBtn" class="primary" style="padding: 8px 18px; font-size: 13px;">문서 등록 및 텍스트 추출</button>
        </div>
      </form>
    </div>
  `);

  $('#searchUploadForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#searchSubmitUploadBtn');
    btn.disabled = true;
    btn.textContent = '업로드 및 색인 처리 중...';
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
      const newDoc = await res.json();
      toast(`'${newDoc.name}' 서류가 성공적으로 등록되었습니다.`);
      $('#modal')?.close();

      // 사업 데이터 최신화 및 새 문서를 활성화
      state.data = await get(`/api/projects/${state.p}/overview`);
      activeSearchDocId = newDoc.id;
      await renderNotebookSearchWorkspace();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '문서 등록 및 텍스트 추출';
      alert(err.message || '문서 등록 실패');
    }
  };
}

/**
 * 9. 서류 통합 관리 및 삭제 모달
 */
function showManageDocumentsModal() {
  const d = state.data;
  const docs = (d?.documents || []).filter(x => x.allowed);

  dialog(`
    <div style="max-width: 760px; width: 90vw; padding: 4px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 8px;">
        <div>
          <h2 style="font-size: 16px; font-weight: 700; color: var(--navy); margin: 0;">⚙️ 등록 서류 통합 관리 및 삭제</h2>
          <p class="muted" style="margin: 2px 0 0 0; font-size: 11.5px;">잘못 올린 서류를 삭제하거나, 원본을 다운로드하고 새 서류를 추가할 수 있습니다.</p>
        </div>
        <div style="display: flex; gap: 6px; align-items: center;">
          <button type="button" id="modalAddDocQuickBtn" class="primary" style="padding: 5px 10px; font-size: 11.5px;">＋ 새 서류 등록</button>
          <button type="button" data-action="close" class="ghost" style="border: none; font-size: 16px; cursor: pointer;">✕</button>
        </div>
      </div>

      <div style="max-height: 440px; overflow-y: auto; border: 1px solid var(--border); border-radius: 6px; background: #fff;">
        ${docs.length === 0 ? `
          <div style="padding: 40px; text-align: center; color: var(--muted); font-size: 13px;">
            등록된 서류가 없습니다. 우측 상단의 [＋ 새 서류 등록]을 눌러 서류를 추가해 보세요.
          </div>
        ` : `
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="background: #f8fafc; border-bottom: 1px solid var(--border); text-align: left; color: #475569;">
                <th style="padding: 8px 12px;">파일명</th>
                <th style="padding: 8px 10px;">구분</th>
                <th style="padding: 8px 10px;">신청자/비고</th>
                <th style="padding: 8px 10px;">버전/상태</th>
                <th style="padding: 8px 12px; text-align: right;">관리 작업</th>
              </tr>
            </thead>
            <tbody>
              ${docs.map(doc => `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 10px 12px; font-weight: 600; color: var(--navy);">
                    ${esc(doc.name)}
                  </td>
                  <td style="padding: 10px 10px;">
                    <span class="badge ${doc.category === '모집공고' ? 'teal' : ''}" style="font-size: 10.5px;">${esc(doc.category || '일반')}</span>
                  </td>
                  <td style="padding: 10px 10px; color: var(--muted);">
                    ${esc(doc.applicant || '-')}
                  </td>
                  <td style="padding: 10px 10px;">
                    <span style="font-size: 11px; color: ${doc.parse_status === 'failed' ? 'var(--bad)' : 'var(--good)'};">
                      v${doc.version || 1} (${doc.parse_status === 'failed' ? '파싱실패' : '정상'})
                    </span>
                  </td>
                  <td style="padding: 10px 12px; text-align: right; white-space: nowrap;">
                    <a href="/api/projects/${state.p}/documents/${doc.id}/raw" download="${esc(doc.name)}" class="button ghost" style="padding: 3px 8px; font-size: 11px; text-decoration: none; border: 1px solid var(--border); margin-right: 4px;">
                      📥 다운로드
                    </a>
                    <button type="button" class="button ghost btn-modal-del-doc" data-doc-id="${doc.id}" data-doc-name="${esc(doc.name)}" style="padding: 3px 8px; font-size: 11px; border: 1px solid #fecaca; color: #dc2626; background: #fef2f2; cursor: pointer;">
                      🗑️ 삭제
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>

      <div class="row" style="margin-top: 12px; justify-content: flex-end;">
        <button type="button" data-action="close" class="primary" style="padding: 6px 14px; font-size: 12px;">닫기</button>
      </div>
    </div>
  `);

  $('#modalAddDocQuickBtn')?.addEventListener('click', () => {
    $('#modal')?.close();
    showUploadDocumentModal();
  });

  document.querySelectorAll('.btn-modal-del-doc').forEach(btn => {
    btn.onclick = async () => {
      const docId = btn.dataset.docId;
      const docName = btn.dataset.docName;
      if (!confirm(`'${docName}' 서류를 정말 삭제하시겠습니까?\n\n※ 삭제 시 원본 파일과 색인 데이터가 모두 제거됩니다.`)) {
        return;
      }
      try {
        await del(`/api/projects/${state.p}/documents/${docId}`);
        toast(`'${docName}' 서류가 삭제되었습니다.`);
        state.data = await get(`/api/projects/${state.p}/overview`);
        const remainingDocs = (state.data?.documents || []).filter(x => x.allowed);
        if (activeSearchDocId === docId) {
          activeSearchDocId = remainingDocs.length > 0 ? remainingDocs[0].id : null;
        }
        showManageDocumentsModal(); // 모달 내용 갱신
        renderNotebookSearchWorkspace(); // 배경 화면 갱신
      } catch (err) {
        alert(err.message || '서류 삭제 실패');
      }
    };
  });
}
