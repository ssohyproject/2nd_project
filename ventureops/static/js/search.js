/**
 * ventureops/static/js/search.js
 * 문서 시맨틱 및 근거 검색 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('search');

  const main = $('#main');
  const d = state.data;

  if (!d) {
    main.innerHTML = empty('선택된 사업이 없습니다.', '먼저 메인 사업을 선택하거나 생성해 주세요.', '<button class="primary" onclick="newProjectModal()">＋ 새 사업 만들기</button>');
    return;
  }

  main.innerHTML = `
    ${title('EVIDENCE SEARCH', '문서 근거 원문 검색', '등록된 사업 공고문, 운영 지침, 신청 서류 전체에서 원하는 키워드를 실시간으로 검색합니다.')}
    
    <div class="card" style="margin-bottom: 20px;">
      <form id="evidenceSearchForm" class="stack" style="gap: 12px;">
        <div class="row" style="gap: 8px;">
          <select id="searchCategoryFilter" style="width: 150px; padding: 9px 12px; border: 1px solid var(--border); border-radius: 8px;">
            <option value="">전체 문서 구분</option>
            <option value="모집공고">모집공고</option>
            <option value="운영지침">운영지침</option>
            <option value="평가지침">평가지침</option>
            <option value="신청서">신청서류</option>
          </select>
          <input name="q" id="evidenceSearchQuery" placeholder="검색할 키워드를 입력하세요 (예: 서울시, 지역상생, 지원규모, 신청자격, 의무사항, 대표자)" style="flex: 1; padding: 10px 14px; font-size: 14px;" required autofocus>
          <button type="submit" id="searchSubmitBtn" class="primary" style="padding: 10px 24px; font-size: 14px; font-weight: 600;">검색</button>
        </div>

        <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
          <span style="font-size: 12px; color: var(--muted); font-weight: 600;">추천 키워드:</span>
          <button type="button" class="ghost kw-chip" data-kw="서울시" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#서울시</button>
          <button type="button" class="ghost kw-chip" data-kw="지역상생" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#지역상생</button>
          <button type="button" class="ghost kw-chip" data-kw="넥스트로컬" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#넥스트로컬</button>
          <button type="button" class="ghost kw-chip" data-kw="지원" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#지원</button>
          <button type="button" class="ghost kw-chip" data-kw="신청자격" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#신청자격</button>
          <button type="button" class="ghost kw-chip" data-kw="평가" style="padding: 3px 9px; font-size: 12px; border: 1px solid var(--border); border-radius: 14px;">#평가</button>
        </div>
      </form>
    </div>

    <div id="searchResultsSummary" style="display: none; margin-bottom: 12px; font-size: 13.5px; color: var(--muted);"></div>
    <div id="searchResultsBox">
      ${empty('검색어를 입력하세요.', '등록된 PDF, HWPX, DOCX 문서의 텍스트 청크에서 정확한 원문 출처를 찾아냅니다.')}
    </div>
  `;

  // 추천 키워드 칩 클릭 이벤트
  $$('.kw-chip').forEach(btn => {
    btn.onclick = () => {
      const kw = btn.dataset.kw;
      const input = $('#evidenceSearchQuery');
      input.value = kw;
      $('#evidenceSearchForm').dispatchEvent(new Event('submit'));
    };
  });

  $('#evidenceSearchForm').onsubmit = async (e) => {
    e.preventDefault();
    const query = $('#evidenceSearchQuery').value.trim();
    if (!query) return;

    const category = $('#searchCategoryFilter').value;
    const btn = $('#searchSubmitBtn');
    const box = $('#searchResultsBox');
    const summary = $('#searchResultsSummary');

    btn.disabled = true;
    btn.textContent = '검색 중...';
    summary.style.display = 'none';
    box.innerHTML = '<div style="padding: 40px; text-align: center; color: var(--muted);">문서 내 텍스트 청크 및 인용구 검색 중...</div>';

    try {
      const categoryParam = category ? `&category=${encodeURIComponent(category)}` : '';
      const results = await get(`/api/projects/${state.p}/search?q=${encodeURIComponent(query)}${categoryParam}`);
      btn.disabled = false;
      btn.textContent = '검색';

      if (!results || results.length === 0) {
        summary.style.display = 'none';
        box.innerHTML = empty('검색 결과가 없습니다.', `'${esc(query)}' 키워드와 일치하는 문서 구간을 찾지 못했습니다. 다른 단어로 검색해 보세요.`);
        return;
      }

      summary.style.display = 'block';
      summary.innerHTML = `검색어 <b>"${esc(query)}"</b>에 대해 총 <b style="color:var(--teal);">${results.length}건</b>의 원문 인용구를 찾았습니다.`;

      // 키워드 하이라이팅 헬퍼
      const highlight = (text, terms) => {
        let safe = esc(text);
        terms.forEach(t => {
          if (!t) return;
          const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
          safe = safe.replace(re, '<mark style="background:#ffea79; color:#111; padding:1px 3px; border-radius:3px; font-weight:600;">$1</mark>');
        });
        return safe;
      };

      const searchTerms = query.split(/\s+/).filter(Boolean);

      box.innerHTML = results.map(r => `
        <div class="card" style="margin-bottom: 14px; border: 1px solid var(--border); box-shadow: 0 2px 8px rgba(0,0,0,0.04); transition: transform 0.1s, box-shadow 0.1s;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 10px; margin-bottom: 10px; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 16px;">📄</span>
              <strong style="color: var(--navy); font-size: 14px;">${esc(r.document_name)}</strong>
              <span class="badge ${r.category === '모집공고' ? 'good' : (r.category === '신청서' ? 'teal' : '')}">${esc(r.category)}</span>
              ${r.applicant ? `<span class="badge muted">신청: ${esc(r.applicant)}</span>` : ''}
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="badge muted" style="font-size: 12px;">📍 ${esc(r.location || '원문')}</span>
              <a href="/api/projects/${r.project_id || state.p}/documents/${r.version_id}/original" download class="button ghost" style="padding: 4px 10px; font-size: 12px; border: 1px solid var(--border); text-decoration: none;" title="원본 파일 다운로드">
                📥 원본 받기
              </a>
            </div>
          </div>
          
          <div style="white-space: pre-wrap; font-size: 14px; line-height: 1.7; color: var(--ink); background: rgba(0,0,0,0.02); padding: 14px; border-radius: 6px; border: 1px solid rgba(0,0,0,0.05); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
            ${highlight(r.quote, searchTerms)}
          </div>

          <div style="display: flex; justify-content: flex-end; margin-top: 8px;">
            <button type="button" class="ghost copy-quote-btn" data-quote="${esc(r.quote)}" style="padding: 3px 8px; font-size: 11.5px; border: 1px solid var(--border); border-radius: 4px; color: var(--muted); cursor: pointer;">
              📋 인용구 복사
            </button>
          </div>
        </div>
      `).join('');

      // 복사 버튼 바인딩
      box.querySelectorAll('.copy-quote-btn').forEach(btn => {
        btn.onclick = () => {
          const q = btn.dataset.quote;
          navigator.clipboard.writeText(q).then(() => {
            toast('인용구가 클립보드에 복사되었습니다.');
          }).catch(() => {
            toast('복사에 실패했습니다.');
          });
        };
      });

    } catch (err) {
      btn.disabled = false;
      btn.textContent = '검색';
      summary.style.display = 'none';
      box.innerHTML = `<div style="padding: 20px; color: var(--bad); text-align: center;">${esc(err.message)}</div>`;
    }
  };
});
