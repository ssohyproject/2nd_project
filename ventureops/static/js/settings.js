/**
 * ventureops/static/js/settings.js
 * 시스템 설정 및 감사 로그 화면 로직
 */

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('settings');

  const main = $('#main');
  const d = state.data;
  const audits = d?.audit || [];

  main.innerHTML = `
    ${title('AUDIT LOG & SECURITY', '감사 로그 및 로컬 보안', '작업 이력과 오프라인 보안 통제 상태를 확인합니다.')}
    <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 20px;">
      <div class="card stack">
        <h2>보안 통제 현황</h2>
        <div class="checklist" style="margin-top: 10px;">
          <div><b>✓</b><span><b>단일 PC 로컬 운영:</b> 127.0.0.1 루프백 바인딩, 외부 CDN 및 외부 API 전송 완전 차단</span></div>
          <div><b>✓</b><span><b>원본 불변성:</b> SHA-256 해시 검증 및 버전 관리, 원본 파일 권한 0600 통제</span></div>
          <div><b>✓</b><span><b>사업 간 격리:</b> 사업 ID 기반 접근 권한 검사 및 비인가 조회 원천 차단</span></div>
          <div><b>✓</b><span><b>동일 출처 보안:</b> 브라우저 Origin 및 세션 토큰 강제 검증</span></div>
          <div><b>✓</b><span><b>로컬 PC 폴더 동기화:</b> 지정된 사용자 폴더로 파일 실시간 보관</span></div>
        </div>

        <h2 style="margin-top: 24px;">로컬 환경 상태</h2>
        <div class="stack" style="background: rgba(0,0,0,0.02); padding: 12px; border-radius: 8px; border: 1px solid var(--border); font-size: 13px;">
          <div class="row" style="justify-content: space-between;">
            <span>Ollama LLM 서비스</span>
            <b>${state.health.ollama ? '<span class="badge good">연결됨</span>' : '<span class="badge warn">미연결 (규칙기반 검토 지원)</span>'}</b>
          </div>
          <div class="row" style="justify-content: space-between;">
            <span>사용 가능한 로컬 모델</span>
            <span>${(state.health.models || []).join(', ') || '없음'}</span>
          </div>
        </div>
      </div>

      <div class="card stack">
        <h2>작업 감사 이력 (최근 기록)</h2>
        <div class="stack" style="max-height: 520px; overflow-y: auto; padding-right: 4px;">
          ${audits.map(a => `
            <div class="run" style="padding: 10px 14px; margin-bottom: 6px; border: 1px solid var(--border); border-radius: 6px;">
              <div class="row" style="justify-content: space-between;">
                <strong>${esc(a.action)}</strong>
                <small class="muted">${date(a.created_at)}</small>
              </div>
              <small class="muted" style="display:block; margin-top: 4px;">대상: <code>${esc(a.target)}</code> · 담당자: ${esc(a.actor || '로컬 담당자')}</small>
            </div>
          `).join('') || '<p class="muted" style="padding: 20px; text-align: center;">기록된 감사 이력이 없습니다.</p>'}
        </div>
      </div>
    </div>
  `;
});
