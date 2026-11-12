/**
 * ventureops/static/js/chamber.js
 * 회의실 통합 허브 모듈
 * 1. 사업기획을 위한 토론
 * 2. 합성사용자를 활용한 멀티 에이전트의 심층인터뷰 (In-depth Interview / FGI)
 * 3. 결과보고 자료 기반 멀티 에이전트 간 토의 및 인사이트 도출
 */

window.addEventListener('DOMContentLoaded', async () => {
  await initLayout('chamber');
  await loadChamberData();
  renderChamberView();
});

let chamberState = {
  activeTab: 'planning', // 'planning' | 'synthetic' | 'convergence' | 'settlement'
  planningData: null,
  brainstormDialogue: [],
  draftPlan: null,
  referenceDocIds: [],
  serviceDesignData: null,
  convergenceData: null,
  convergenceDialogue: [],
  settlementData: null,
  settlementDialogue: [],
  customPersonas: null,
  personaConfigOpen: false,
  affinityFilter: 'all',
  affinityViewMode: 'board', // 'board' (가로 횡스크롤 캔버스) | 'grid' (바둑판 다단 그리드) | 'wall' (벽면 모자이크)
  interviewActivePersonaId: null,
  interviewHistory: {}, // { [pId]: [ { sender, text, sentiment, barrier_score, time } ] }
  interviewLogs: []
};

const chamberRoundTitles = {
  1: '🥊 [1라운드: 입론 및 맹점 폭로] 전략 입론 vs 예산 현실성 vs 평가 변별력 교차 검증',
  2: '⚡ [2라운드: 교차 반론 및 조건부 대안] 상호 비판 수용 및 2단계 사다리형 절충안 공방',
  3: '🤝 [3라운드: 조건부 수용 및 1차 의결] 예산 안전장치·정량지표 결합 사다리 체계 합의',
  4: '⚖️ [4라운드: 심화 공방 - 예산 환수 및 성실실패] 고의 부정 환수 vs 성실 실패 2주 소명 제도 공방',
  5: '🎯 [5라운드: 심화 공방 - 평가지표 가점 및 쿼터제] 수도권 편중 완화 vs 역차별 방지 로컬 20% 쿼터제',
  6: '🌐 [6라운드: 심화 공방 - 사후관리 및 공공조달] 일회성 지원 탈피 vs 무예산 조달 연계 및 사후 마일스톤',
  7: '📜 [7라운드: 최종 타협 및 전원 서명 의결] 정책·재정·평가 3인 만장일치 완결형 기획안 공식 서명 선포'
};

const chamberActionBadges = {
  1: '<span class="badge" style="background: #fef2f2; color: #b91c1c; font-size: 9.5px; border: 1px solid #fecaca;">🚨 맹점 폭로</span>',
  2: '<span class="badge" style="background: #eff6ff; color: #1d4ed8; font-size: 9.5px; border: 1px solid #bfdbfe;">⚡ 교차 반론 & 조건부 승인선</span>',
  3: '<span class="badge" style="background: #f0fdf4; color: #15803d; font-size: 9.5px; border: 1px solid #bbf7d0;">🤝 조건부 타협 & 1차 의결</span>',
  4: '<span class="badge" style="background: #fffbeb; color: #b45309; font-size: 9.5px; border: 1px solid #fde68a;">⚖️ 환수 및 소명 규정 공방</span>',
  5: '<span class="badge" style="background: #f5f3ff; color: #6d28d9; font-size: 9.5px; border: 1px solid #ddd6fe;">🎯 로컬 20% 쿼터제 합의</span>',
  6: '<span class="badge" style="background: #ecfeff; color: #0e7490; font-size: 9.5px; border: 1px solid #a5f3fc;">🌐 공공조달 사후 마일스톤</span>',
  7: '<span class="badge" style="background: #ecfdf5; color: #047857; font-size: 9.5px; border: 1px solid #a7f3d0;">📜 전원 서명 최종 의결</span>'
};

async function loadChamberData() {
  if (!state.p) return;
  try {
    const overview = await get(`/api/projects/${state.p}/overview`);
    state.data = overview;
    const proj = overview.project || {};
    chamberState.planningData = proj.planning || {};

    // 4번 요구사항: 페이지 재방문 시에도 기존 토론 회의록 및 기획안 초안 완전 복원 (서버 + 로컬스토리지 이중 안전장치)
    let savedDialogue = proj.planning?.brainstorm_dialogue || [];
    let savedDraft = proj.planning?.draft_plan || null;
    let savedRefDocs = proj.planning?.reference_doc_ids || [];

    // 만약 서버 데이터가 비어있다면 브라우저 로컬스토리지 백업에서 즉시 복원
    if (!savedDialogue || savedDialogue.length === 0) {
      try {
        const localD = localStorage.getItem(`ventureops_dialogue_${state.p}`);
        if (localD) {
          savedDialogue = JSON.parse(localD);
        }
        const localP = localStorage.getItem(`ventureops_draft_plan_${state.p}`);
        if (localP) {
          savedDraft = JSON.parse(localP);
        }
        const localR = localStorage.getItem(`ventureops_ref_docs_${state.p}`);
        if (localR) {
          savedRefDocs = JSON.parse(localR);
        }
      } catch (e) {
        console.warn('LocalStorage restore err:', e);
      }
    }

    chamberState.brainstormDialogue = savedDialogue || [];
    chamberState.draftPlan = savedDraft;
    chamberState.referenceDocIds = savedRefDocs || [];
    chamberState.convergenceDialogue = proj.planning?.convergence_dialogue || [];
    chamberState.settlementDialogue = proj.planning?.settlement_dialogue || [];

    // 합성사용자 커스텀 페르소나 설정 로드
    try {
      const pRes = await get(`/api/projects/${state.p}/planning/personas`);
      if (pRes && pRes.personas) {
        chamberState.customPersonas = pRes.personas;
      }
    } catch (e) {
      console.warn('Persona load err:', e);
    }

    // 1:1 심층인터뷰 기록 로드
    try {
      const iRes = await get(`/api/projects/${state.p}/planning/interview/logs`);
      if (iRes && iRes.interview_logs) {
        chamberState.interviewLogs = iRes.interview_logs;
        chamberState.interviewHistory = {};
        iRes.interview_logs.forEach(log => {
          const pId = log.persona_id || 'su_1';
          if (!chamberState.interviewHistory[pId]) chamberState.interviewHistory[pId] = [];
          if (log.question) {
            chamberState.interviewHistory[pId].push({
              sender: 'manager',
              text: log.question,
              time: log.timestamp
            });
          }
          if (log.answer) {
            chamberState.interviewHistory[pId].push({
              sender: 'user',
              text: log.answer,
              sentiment: log.sentiment,
              barrier_score: log.barrier_score,
              persona_name: log.persona_name,
              persona_code: log.persona_code,
              time: log.timestamp
            });
          }
        });
      }
    } catch (e) {
      console.warn('Interview logs load err:', e);
    }
  } catch (err) {
    console.error('Chamber data load error:', err);
  }
}

function renderChamberView() {
  const main = $('#main');
  if (!main) return;

  const p = state.data?.project || {};
  const currentPlan = chamberState.planningData || {};

  main.innerHTML = `
    <div style="margin-bottom: 16px;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
        <div>
          <h1 style="font-size: 20px; font-weight: 700; color: var(--navy); margin: 0 0 4px 0;">
            🏛️ AI 전문 에이전트 회의실
          </h1>
          <p class="muted" style="margin: 0; font-size: 13px;">
            기획 토론부터 가상 합성사용자 심층인터뷰(FGI), 사후 결과보고 성과 토의까지 한곳에서 진행합니다.
          </p>
        </div>
        <div style="display: flex; gap: 8px;">
          <a href="/api/projects/${state.p}/planning/export" class="button outline" style="font-size: 12px; padding: 6px 12px; text-decoration: none;">
            📄 기획안 DOCX 출력
          </a>
          <a href="/api/projects/${state.p}/settlement/export" class="button outline" style="font-size: 12px; padding: 6px 12px; text-decoration: none;">
            📊 성과보고서 DOCX 출력
          </a>
        </div>
      </div>

      <!-- 4대 메인 탭 (기획 토론 -> 합성사용자 FGI -> 거시·미시 전략 수렴 -> 사후 결과보고 성과 토의) -->
      <div class="tabs" style="margin-top: 14px; display: flex; gap: 4px; border-bottom: 2px solid #e2e8f0; background: #fff; padding: 4px 8px 0 8px; border-radius: 8px 8px 0 0;">
        <button type="button" id="tabPlanBtn" class="tab ${chamberState.activeTab === 'planning' ? 'active' : ''}" style="
          padding: 10px 16px; border: none; background: transparent; font-size: 13px; font-weight: ${chamberState.activeTab === 'planning' ? '700' : '500'};
          color: ${chamberState.activeTab === 'planning' ? 'var(--teal)' : 'var(--muted)'};
          border-bottom: 2px solid ${chamberState.activeTab === 'planning' ? 'var(--teal)' : 'transparent'};
          cursor: pointer; margin-bottom: -2px; display: flex; align-items: center; gap: 6px;
        ">
          💬 1. 사업기획 심의 토론
        </button>

        <button type="button" id="tabSyntheticBtn" class="tab ${chamberState.activeTab === 'synthetic' ? 'active' : ''}" style="
          padding: 10px 16px; border: none; background: transparent; font-size: 13px; font-weight: ${chamberState.activeTab === 'synthetic' ? '700' : '500'};
          color: ${chamberState.activeTab === 'synthetic' ? '#6366f1' : 'var(--muted)'};
          border-bottom: 2px solid ${chamberState.activeTab === 'synthetic' ? '#6366f1' : 'transparent'};
          cursor: pointer; margin-bottom: -2px; display: flex; align-items: center; gap: 6px;
        ">
          👥 2. 합성사용자 FGI (미시 검증)
        </button>

        <button type="button" id="tabConvergenceBtn" class="tab ${chamberState.activeTab === 'convergence' ? 'active' : ''}" style="
          padding: 10px 16px; border: none; background: transparent; font-size: 13px; font-weight: ${chamberState.activeTab === 'convergence' ? '700' : '500'};
          color: ${chamberState.activeTab === 'convergence' ? '#7c3aed' : 'var(--muted)'};
          border-bottom: 2px solid ${chamberState.activeTab === 'convergence' ? '#7c3aed' : 'transparent'};
          cursor: pointer; margin-bottom: -2px; display: flex; align-items: center; gap: 6px;
        ">
          🌐 3. 거시·미시 전략 수렴 랩
        </button>

        <button type="button" id="tabSettlementBtn" class="tab ${chamberState.activeTab === 'settlement' ? 'active' : ''}" style="
          padding: 10px 16px; border: none; background: transparent; font-size: 13px; font-weight: ${chamberState.activeTab === 'settlement' ? '700' : '500'};
          color: ${chamberState.activeTab === 'settlement' ? '#0284c7' : 'var(--muted)'};
          border-bottom: 2px solid ${chamberState.activeTab === 'settlement' ? '#0284c7' : 'transparent'};
          cursor: pointer; margin-bottom: -2px; display: flex; align-items: center; gap: 6px;
        ">
          📊 4. 사후 결과보고 성과 토의
        </button>
      </div>
    </div>

    <!-- 탭 1: 사업기획을 위한 토론 -->
    <div id="panePlanning" style="display: ${chamberState.activeTab === 'planning' ? 'block' : 'none'};">
      <div class="split" style="display: grid; grid-template-columns: 1fr 1.3fr; gap: 16px; align-items: start;">
        <!-- 좌측: 기획안 입력 및 토론 실행 폼 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <strong style="font-size: 14px; color: var(--navy);">📝 사업 기획 개요 및 토론 의제</strong>
            <span class="badge" style="font-size: 11px;">${esc(currentPlan.status === 'approved' ? '승인 확정' : '초안 검토 중')}</span>
          </div>

          <form id="planningMainForm" class="stack" style="gap: 12px;">
            <label>
              사업 목적 및 핵심 어젠다
              <textarea name="goal" rows="3" required placeholder="예: 지역 자원과 로컬 크리에이터를 연계하여 청년 창업자의 초기 비즈니스를 육성함" style="font-size: 13px; line-height: 1.5;">${esc(currentPlan.goal || p.name || '')}</textarea>
            </label>

            <div class="fields" style="display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 10px;">
              <label>
                지원 대상
                <input name="target_audience" value="${esc(currentPlan.target_audience || '만 39세 이하 청년 창업팀')}">
              </label>
              <label>
                선발 규모
                <input name="target_count" value="${esc(currentPlan.target_count || '20팀 내외')}">
              </label>
            </div>

            <label>
              총 사업 예산
              <input name="total_budget" value="${esc(currentPlan.total_budget || '500,000,000원')}">
            </label>

            <label>
              추진 일정 (마일스톤)
              <textarea name="schedule" rows="2" style="font-size: 12px;">${esc(currentPlan.schedule || '1~2월: 모집공고 / 3~5월: 1단계 시제품 검증 / 6~10월: 2단계 집중육성 / 11월: 정산')}</textarea>
            </label>

            <!-- 1번 요구사항: 토론 참고 문서 지정 및 실시간 파일 첨부 -->
            <div style="background: #f8fafc; border: 1px solid var(--border); border-radius: 8px; padding: 12px; margin-top: 4px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <label style="font-size: 12px; font-weight: 700; color: var(--navy); margin: 0; display: flex; align-items: center; gap: 4px;">
                  📑 에이전트 토론 참고 문서 지정
                  <span id="chamberRefDocsCountBadge" class="badge teal" style="font-size: 10px;">${(chamberState.referenceDocIds || []).length}건 선택됨</span>
                </label>
                <div>
                  <button type="button" id="btnChamberQuickUploadRefDoc" class="button ghost" style="padding: 2px 8px; font-size: 11px; border: 1px solid var(--border); background: #fff; cursor: pointer;">
                    ＋ 새 문서 첨부
                  </button>
                  <input type="file" id="chamberRefDocFileInput" accept=".pdf,.docx,.hwpx,.xlsx,.txt,.md,.hwp" style="display: none;">
                </div>
              </div>
              <p class="muted" style="margin: 0 0 8px 0; font-size: 11px; line-height: 1.4;">
                체크된 문서의 핵심 지침과 규정을 3인 에이전트(전략·예산·평가)가 <b>[참고: 문서명]</b> 형태로 직접 인용하며 날카롭게 토론합니다.
              </p>
              <div id="chamberRefDocsListContainer" style="max-height: 125px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 6px; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px;">
                <!-- renderChamberReferenceDocList() 동적 렌더링 -->
              </div>
            </div>

            <div style="display: flex; gap: 8px; margin-top: 6px; flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: 6px; width: 100%; margin-bottom: 2px;">
                <label style="font-size: 11.5px; margin: 0; color: var(--navy); font-weight: 600; white-space: nowrap;">목표 심의 라운드:</label>
                <select id="chamberRoundsSelect" style="flex: 1; padding: 6px 8px; font-size: 12px; border: 1px solid var(--border); border-radius: 6px; background: #f8fafc;">
                  <option value="1">1라운드 (신속 약식 심의: 핵심 쟁점 즉시 도출)</option>
                  <option value="2">2라운드 (교차 반론 & 2단계 사다리 절충안 공방)</option>
                  <option value="3" selected>3라운드 (정립-반정립-종합 기본 심의)</option>
                  <option value="5">5라운드 (환수/제재 및 가점 쿼터 심화 공방)</option>
                  <option value="7">7라운드 (사후관리·공공조달 전원 서명 끝장 합의)</option>
                </select>
              </div>
              <button type="button" id="startBrainstormActionBtn" class="primary" style="flex: 1; background: var(--teal); border-color: var(--teal); padding: 9px;">
                🚀 멀티 에이전트 심의 토론 개시
              </button>
              <button type="submit" class="ghost" style="border: 1px solid var(--border); padding: 9px 14px;">
                💾 기획안 저장
              </button>
            </div>
          </form>
        </div>

        <!-- 우측: 3인 에이전트 실시간 토론 회의록 피드 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <div>
              <strong style="font-size: 14px; color: var(--navy);">💬 전문 에이전트 심의 토론 회의록</strong>
              <span class="muted" style="font-size: 11px; margin-left: 6px;">전략기획관 ↔ 예산심의관 ↔ 평가지표설계관</span>
            </div>
            <button type="button" id="btnResetChamberBrainstorm" class="ghost" style="padding: 3px 8px; font-size: 11px; border: 1px solid #cbd5e1; color: #64748b; background: #fff; border-radius: 4px; cursor: pointer;" title="기존 토론 회의록 및 기획안 초안 초기화">
              🔄 토론 초기화
            </button>
          </div>

          <div id="chamberDialogueFeed" style="display: flex; flex-direction: column; gap: 10px; min-height: 380px; max-height: 480px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
            ${chamberState.brainstormDialogue.length > 0 ? '' : `
              <div style="text-align: center; color: var(--muted); margin: auto; padding: 40px 10px;">
                <div style="font-size: 32px; margin-bottom: 8px;">⚖️</div>
                <div style="font-weight: 600; font-size: 13px;">토론 준비 완료</div>
                <div style="font-size: 12px; margin-top: 4px;">좌측의 [멀티 에이전트 심의 토론 개시] 버튼을 누르면<br>전략, 예산, 평가 3인의 페르소나가 목표 라운드에 맞춰 교차 검증을 시작합니다.</div>
              </div>
            `}
          </div>

          <!-- 피드 하단 토론 컨트롤 바: 연장/단축 & 담당자 직접 개입 폼 -->
          <div id="chamberNextRoundControl" style="margin-top: 10px; display: flex; flex-direction: column; gap: 8px; padding-top: 10px; border-top: 1px dashed var(--border);">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
              <span class="muted" style="font-size: 11px;">토론 연장 / 단축:</span>
              <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                <button type="button" id="btnEarlyStopChamber" class="ghost" style="padding: 4px 8px; font-size: 11px; border: 1px solid #f87171; color: #dc2626; background: #fef2f2; font-weight: 700; border-radius: 4px; cursor: pointer;" title="불필요한 논쟁을 멈추고 현 시점 합의안으로 즉시 의결">
                  🛑 즉시 조기 종료 및 의결 (단축)
                </button>
                <button type="button" id="btnNextRoundContinue" class="ghost" style="padding: 4px 8px; font-size: 11px; border: 1px solid var(--teal); color: var(--teal); background: #f2f8f5; font-weight: 600; border-radius: 4px; cursor: pointer;">
                  ⚡ +1R 속개
                </button>
                <button type="button" id="btnNextTwoRoundsContinue" class="ghost" style="padding: 4px 8px; font-size: 11px; border: 1px solid #6366f1; color: #4f46e5; background: #eef2ff; font-weight: 600; border-radius: 4px; cursor: pointer;">
                  ⏩ +2R 연속 심화 (연장)
                </button>
              </div>
            </div>

            <!-- 담당자 직접 개입 폼 -->
            <form id="chamberInterjectionForm" style="display: flex; gap: 6px;">
              <input id="chamberInterjectionInput" placeholder="담당자 의견 직접 지시 (예: 자부담 비율 완화나 환수 예외 규정 반영 요구)..." style="flex: 1; padding: 6px 10px; font-size: 11.5px; border-radius: 6px; border: 1px solid var(--border);">
              <button type="submit" id="btnSendInterjection" class="primary" style="padding: 6px 12px; font-size: 11.5px; white-space: nowrap; background: #1e1b4b; border-color: #1e1b4b;">
                💬 의견 반영 지시
              </button>
            </form>
          </div>

          <div id="planSummaryCard" style="display: none; margin-top: 12px; padding: 12px; background: #f2f8f5; border: 1px solid var(--teal); border-radius: 6px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <strong style="color: var(--teal); font-size: 12px;">📋 3인 에이전트 합의 기획안 초안</strong>
              <button type="button" id="applyDraftToFormBtn" class="primary" style="font-size: 11px; padding: 4px 8px;">
                ✨ 입력 폼에 즉시 반영
              </button>
            </div>
            <div id="planSummaryContent" style="font-size: 12px; line-height: 1.5; color: #1e293b;"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 탭 2: 합성사용자 심층인터뷰 (FGI) & 서비스디자인 -->
    <div id="paneSynthetic" style="display: ${chamberState.activeTab === 'synthetic' ? 'block' : 'none'};">
      <!-- 1단계 심의토론 실시간 연계 상태 배너 -->
      <div id="syntheticLinkageBanner"></div>

      <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border); margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <div>
            <strong style="font-size: 14px; color: var(--navy);">👥 가상 타깃 창업자 FGI 패널 & 서비스디자인 툴킷</strong>
            <p class="muted" style="margin: 2px 0 0 0; font-size: 12px;">
              공고문 발표 전, 1단계 심의토론에서 합의된 조건(선발규모·지원금·심사지침)을 반영한 타깃 지원자 페르소나와 실시간 FGI 및 사전 심층 인터뷰(Think-Aloud)를 진행합니다.
            </p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button type="button" id="generateDynamicPersonaBtn" class="button" style="background: #0284c7; border: 1px solid #0284c7; color: #fff; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer;">
              🎯 1단계 토론 기반 타깃 페르소나 AI 생성
            </button>
            <button type="button" id="togglePersonaConfigBtn" class="ghost" style="padding: 8px 12px; font-size: 12px; border: 1px solid #c7d2fe; color: #4338ca; background: #eef2ff;">
              ⚙️ 페르소나 설정 / 커스텀
            </button>
            <button type="button" id="runSyntheticFgiBtn" class="primary" style="background: #6366f1; border-color: #6366f1; padding: 8px 16px; font-size: 13px;">
              ⚡ 합성사용자 FGI & 어피니티 분석 가동
            </button>
          </div>
        </div>

        <!-- 페르소나 설정 및 커스텀 편집기 (접이식) -->
        <div id="personaConfigContainer" style="display: ${chamberState.personaConfigOpen ? 'block' : 'none'}; margin-top: 14px; padding-top: 14px; border-top: 1px dashed #cbd5e1;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span style="font-weight: 700; font-size: 13px; color: #312e81;">
              🛠️ 합성사용자 페르소나 프로필 편집기 (SyntheticUsers.com 심리 모델)
            </span>
            <div style="display: flex; gap: 6px;">
              <button type="button" id="resetPersonaDefaultBtn" class="ghost" style="padding: 3px 8px; font-size: 11px; border: 1px solid #cbd5e1; color: #475569;">
                🔄 기본 4대 페르소나 복원
              </button>
              <button type="button" id="addPersonaRowBtn" class="ghost" style="padding: 3px 8px; font-size: 11px; border: 1px solid #6366f1; color: #4338ca; background: #eef2ff;">
                ➕ 새 페르소나 추가
              </button>
            </div>
          </div>
          <div id="personaListEditor" style="display: flex; flex-direction: column; gap: 10px; max-height: 380px; overflow-y: auto; padding: 4px;">
            <!-- 동적 렌더링 -->
          </div>
          <div style="display: flex; justify-content: flex-end; margin-top: 10px;">
            <button type="button" id="savePersonaConfigBtn" class="primary" style="background: #4f46e5; border-color: #4f46e5; padding: 6px 14px; font-size: 12px;">
              💾 페르소나 설정 저장 및 FGI 즉시 적용
            </button>
          </div>
        </div>
      </div>

      <!-- 1:1 대화형 심층 인터뷰 룸 (Interactive In-depth Interview Room) -->
      <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border); margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px; flex-wrap: wrap; gap: 8px;">
          <div>
            <strong style="font-size: 14px; color: var(--navy);">🎙️ 합성사용자 1:1 대화형 심층 인터뷰 룸 (Interactive In-depth Interview)</strong>
            <div class="muted" style="font-size: 11.5px; margin-top: 2px;">
              사업 관리자가 1단계 사업기획 타깃 지원자 페르소나와 실시간 1:1 대화로 심층 인터뷰를 진행하고 반응과 체감 장벽 변화를 관찰합니다.
            </div>
          </div>
          <!-- 페르소나 전환 탭 버튼들 -->
          <div id="interviewPersonaTabs" style="display: flex; gap: 6px; flex-wrap: wrap;">
            <!-- 동적 렌더링: U1, U2, U3, U4 -->
          </div>
        </div>

        <!-- 선택된 페르소나 실시간 상태 배너 -->
        <div id="interviewActiveBanner" style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <!-- 동적 렌더링 -->
        </div>

        <!-- 1:1 대화 기록 창 -->
        <div id="interviewChatFeed" style="min-height: 220px; max-height: 360px; overflow-y: auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px; margin-bottom: 10px;">
          <!-- 대화 메시지 동적 렌더링 -->
        </div>

        <!-- 추천 질문 칩 (Quick Prompt Chips) -->
        <div style="margin-bottom: 10px; display: flex; flex-direction: column; gap: 4px;">
          <div style="font-size: 11px; font-weight: 600; color: #64748b;">💡 추천 인터뷰 질문 (클릭 시 자동 전송):</div>
          <div id="interviewPromptChips" style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button type="button" class="chip-btn" data-q="초기 시제품 제작을 위한 500만원 선불 바우처 지원 방식에 대해 어떻게 생각하시나요?" style="padding: 4px 10px; font-size: 11px; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; border-radius: 14px; cursor: pointer;">
              💬 시제품 500만원 바우처 선지급 의견
            </button>
            <button type="button" class="chip-btn" data-q="사업비 정산 및 증빙 서류 제출 과정에서 가장 부담스럽거나 두려운 점은 무엇인가요?" style="padding: 4px 10px; font-size: 11px; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; border-radius: 14px; cursor: pointer;">
              💬 정산 및 증빙 서류 부담 요인
            </button>
            <button type="button" class="chip-btn" data-q="1단계 25팀 중 중간 데모데이를 통해 10팀을 선발하는 사다리형 마일스톤 방식에 동의하시나요?" style="padding: 4px 10px; font-size: 11px; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; border-radius: 14px; cursor: pointer;">
              💬 2단계 사다리형 마일스톤 선발 동의 여부
            </button>
            <button type="button" class="chip-btn" data-q="자부담 10% 매칭 규정이나 법인 등기 요건이 지원을 망설이게 하나요?" style="padding: 4px 10px; font-size: 11px; background: #f5f3ff; color: #5b21b6; border: 1px solid #ddd6fe; border-radius: 14px; cursor: pointer;">
              💬 자부담 10% 및 법인 요건 장벽
            </button>
          </div>
        </div>

        <!-- 질문 입력 폼 -->
        <div style="display: flex; gap: 8px;">
          <input type="text" id="interviewInput" placeholder="선택한 가상 지원자에게 직접 궁금한 점을 질문해보세요... (Enter로 전송)" style="flex: 1; padding: 9px 12px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px;">
          <button type="button" id="interviewSendBtn" class="primary" style="background: #4f46e5; border-color: #4f46e5; padding: 9px 16px; font-size: 12.5px; white-space: nowrap; cursor: pointer;">
            🎙️ 질문 전송
          </button>
        </div>
      </div>

      <!-- 4대 페르소나 프로필 및 종합 VoC 요약 카드 (4인 비교) -->
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
        <h3 style="font-size: 13.5px; font-weight: 700; color: var(--navy); margin: 0;">
          📊 4대 합성사용자 프로필 & 종합 VoC 분석 요약
        </h3>
        <span class="muted" style="font-size: 11px;">※ 위의 1:1 인터뷰 룸에서 각 페르소나를 선택해 실시간 대화를 나눌 수 있습니다.</span>
      </div>
      <div id="syntheticCardGrid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; margin-bottom: 20px;">
        <!-- 동적 렌더링 -->
      </div>

      <!-- 어피니티 다이어그램 전폭 화이트보드 뷰 (세로 스크롤 해소: 가로 캔버스 / 다단 그리드 / 벽면 모자이크) -->
      <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #f1f5f9; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 18px;">🧩</span>
            <div>
              <strong style="font-size: 14px; color: var(--navy);">대규모 VoC 수렴형 어피니티 다이어그램 (Affinity Diagram / KJ Method)</strong>
              <div class="muted" style="font-size: 11px;">수백 개에 달하는 초기 발산 의견(지원자 VoC, 예산심의, 행정검증, 심사기준 등)을 6대 정책 프레임워크로 집약·수렴한 KJ Method 다이어그램입니다.</div>
            </div>
            <span id="affinityTotalBadge" class="badge" style="font-size: 10.5px; background: #fef08a; color: #854d0e; font-weight: 700; margin-left: 4px;">총 65+장 관찰 메모지</span>
          </div>

          <!-- 뷰 모드 전환 버튼 3종 -->
          <div style="display: flex; gap: 4px; background: #f1f5f9; padding: 3px; border-radius: 6px;">
            <button type="button" id="affModeBoardBtn" class="ghost" style="padding: 4px 10px; font-size: 11.5px; background: ${chamberState.affinityViewMode === 'board' ? '#fff' : 'transparent'}; font-weight: ${chamberState.affinityViewMode === 'board' ? '700' : '500'}; color: ${chamberState.affinityViewMode === 'board' ? 'var(--navy)' : '#64748b'}; border: ${chamberState.affinityViewMode === 'board' ? '1px solid #cbd5e1' : 'none'}; border-radius: 4px; cursor: pointer;">
              📂 ↔ 가로형 화이트보드
            </button>
            <button type="button" id="affModeGridBtn" class="ghost" style="padding: 4px 10px; font-size: 11.5px; background: ${chamberState.affinityViewMode === 'grid' ? '#fff' : 'transparent'}; font-weight: ${chamberState.affinityViewMode === 'grid' ? '700' : '500'}; color: ${chamberState.affinityViewMode === 'grid' ? 'var(--navy)' : '#64748b'}; border: ${chamberState.affinityViewMode === 'grid' ? '1px solid #cbd5e1' : 'none'}; border-radius: 4px; cursor: pointer;">
              📐 바둑판 다단 그리드
            </button>
            <button type="button" id="affModeWallBtn" class="ghost" style="padding: 4px 10px; font-size: 11.5px; background: ${chamberState.affinityViewMode === 'wall' ? '#fff' : 'transparent'}; font-weight: ${chamberState.affinityViewMode === 'wall' ? '700' : '500'}; color: ${chamberState.affinityViewMode === 'wall' ? 'var(--navy)' : '#64748b'}; border: ${chamberState.affinityViewMode === 'wall' ? '1px solid #cbd5e1' : 'none'}; border-radius: 4px; cursor: pointer;">
              🧱 벽면 모자이크
            </button>
          </div>
        </div>

        <!-- 메모지 필터 툴바 -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; gap: 4px; flex-wrap: wrap;">
            <button type="button" class="aff-filter-btn" data-filter="all" style="padding: 3px 8px; font-size: 10.5px; border-radius: 4px; border: 1px solid #cbd5e1; background: ${chamberState.affinityFilter === 'all' ? 'var(--navy)' : '#fff'}; color: ${chamberState.affinityFilter === 'all' ? '#fff' : '#475569'}; cursor: pointer;">
              전체 포스트잇 (65+)
            </button>
            <button type="button" class="aff-filter-btn" data-filter="user" style="padding: 3px 8px; font-size: 10.5px; border-radius: 4px; border: 1px solid #cbd5e1; background: ${chamberState.affinityFilter === 'user' ? '#854d0e' : '#fff'}; color: ${chamberState.affinityFilter === 'user' ? '#fff' : '#475569'}; cursor: pointer;">
              지원자 발언 U1~U4 (18)
            </button>
            <button type="button" class="aff-filter-btn" data-filter="agent" style="padding: 3px 8px; font-size: 10.5px; border-radius: 4px; border: 1px solid #cbd5e1; background: ${chamberState.affinityFilter === 'agent' ? '#0f766e' : '#fff'}; color: ${chamberState.affinityFilter === 'agent' ? '#fff' : '#475569'}; cursor: pointer;">
              에이전트 분석 S/B/E (28)
            </button>
            <button type="button" class="aff-filter-btn" data-filter="field" style="padding: 3px 8px; font-size: 10.5px; border-radius: 4px; border: 1px solid #cbd5e1; background: ${chamberState.affinityFilter === 'field' ? '#be185d' : '#fff'}; color: ${chamberState.affinityFilter === 'field' ? '#fff' : '#475569'}; cursor: pointer;">
              멘토·운영·투자 M/O/V/F (19)
            </button>
          </div>
          <span class="muted" style="font-size: 11px;">※ 포스트잇에 마우스를 올리면 확대되며, 상단 테마 컬럼을 좌우로 스크롤하여 탐색할 수 있습니다.</span>
        </div>

        <!-- 어피니티 다이어그램 렌더링 컨테이너 -->
        <div id="affinityClusterArea" style="min-height: 480px;">
          <!-- 동적 렌더링 -->
        </div>
      </div>
    </div>
    </div>

    <!-- 탭 3: 거시·미시 전략 수렴 랩 (Strategic Alignment & Convergence) -->
    <div id="paneConvergence" style="display: ${chamberState.activeTab === 'convergence' ? 'block' : 'none'};">
      <div class="split" style="display: grid; grid-template-columns: 1fr 1.3fr; gap: 16px; align-items: start;">
        <!-- 좌측: 거시 전략 vs 미시 현장 지표 대조 패널 및 심의 트리거 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <strong style="font-size: 14px; color: #5b21b6;">🌐 거시·미시 정합성 대조 패널</strong>
            <span class="badge" style="font-size: 11px; background: #ede9fe; color: #6d28d9;">1·2단계 및 지정폴더 연계 심의</span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 10px; font-size: 13px; margin-bottom: 16px;">
            <!-- 1단계 거시 기획 데이터 요약 -->
            <div style="background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 6px; padding: 10px;">
              <div style="font-weight: 700; color: #6b21a8; font-size: 12px; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
                <span>🎯 [1단계 기반] 거시 전략 기획 (Macro Planning)</span>
                <span class="badge" style="font-size: 10px; background: #f3e8ff; color: #7c3aed;">${esc(currentPlan.status || 'draft')}</span>
              </div>
              <div style="font-size: 11.5px; color: #4b5563; line-height: 1.45;">
                • <b>추진 목표:</b> ${esc(currentPlan.goal || p.name || '미정')}<br>
                • <b>총 예산:</b> <b>${esc(currentPlan.total_budget || '5억원')}</b> (감사 무결성 & ROI 전제)<br>
                • <b>선발 규모:</b> <b>${esc(currentPlan.target_count || '20팀')}</b> | 대상: ${esc(currentPlan.target_audience || '초기 스타트업')}<br>
                • <b>전사 KPI:</b> 신사업 성장동력, 후속 스케일업 연계, 불용률 0%
              </div>
            </div>

            <!-- 2단계 미시 현장 실증 및 FGI 데이터 요약 -->
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 10px;">
              <div style="font-weight: 700; color: #166534; font-size: 12px; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
                <span>🔍 [2단계 기반] 미시 현장 실증 (Micro FGI & Field)</span>
                <span class="badge" style="font-size: 10px; background: #dcfce7; color: #15803d;">VoC 체감 장벽 3.8/5.0</span>
              </div>
              <div style="font-size: 11.5px; color: #4b5563; line-height: 1.45;">
                • <b>가상 FGI VoC:</b> "시제품 금형비 500만원이 없어 아이디어 방치... 바우처 선지급 절실"<br>
                • <b>어피니티 수렴:</b> [초기 시제품 30% 선불 바우처] + [사다리형 중간 마일스톤 데모데이]<br>
                • <b>행정 허들 경감:</b> 필수 제출 서류 70% 간소화 및 온라인 표준 체크리스트 제공으로 지원 장벽 해소
              </div>
            </div>

            <!-- 지정 폴더 데이터 및 현장 접수 현황 -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px;">
              <div style="font-weight: 700; color: #334155; font-size: 12px; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                📁 [지정 폴더 및 접수 실적]
              </div>
              <div style="font-size: 11.5px; color: #64748b; line-height: 1.45;">
                • 지정 데이터 폴더: <code>.data/files/${esc(state.p || '')}</code> (공고문, 운영지침서, 지원서류)<br>
                • 심사 실행 데이터: 실시간 접수 기업 심사 내역 및 적격 승인율 연동 분석
              </div>
            </div>

            <div style="background: #fffbeb; padding: 10px; border-radius: 6px; border: 1px dashed #f59e0b; font-size: 11.5px; color: #92400e;">
              ⚖️ <b>전략 수렴 원칙:</b> 1단계 기획 자료(거시 목표/예산)와 2단계 FGI(미시 VoC/장벽)의 격차(Gap)를 조정하여 상호 수용 가능한 최종 정합성 의결서를 채택합니다.
            </div>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px;">
            <button type="button" id="startConvergenceActionBtn" class="primary" style="background: #7c3aed; border-color: #7c3aed; padding: 10px; font-size: 13px;">
              🚀 거시·미시 전략 수렴 심의 개시
            </button>
            <button type="button" id="goToSettlementAfterConvergenceBtn" class="button outline" style="text-align: center; font-size: 12px; padding: 8px; color: #0284c7; border-color: #0284c7;">
              📊 의결서 채택 완료 ➔ 사후 결과보고 탭으로 이동
            </button>
          </div>
        </div>

        <!-- 우측: 전략 수렴 토론 회의록 피드 및 의결서 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <strong style="font-size: 14px; color: var(--navy);">💬 거시·미시 전략 수렴 심의 회의록</strong>
            <span class="muted" style="font-size: 11px;">거시전략관 🎯 ↔ 미시현장관 🔍 ↔ 전략수렴관 ⚖️</span>
          </div>

          <div id="convergenceDialogueFeed" style="display: flex; flex-direction: column; gap: 10px; min-height: 380px; max-height: 480px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
            ${chamberState.convergenceDialogue.length > 0 ? '' : `
              <div style="text-align: center; color: var(--muted); margin: auto; padding: 40px 10px;">
                <div style="font-size: 32px; margin-bottom: 8px;">🌐</div>
                <div style="font-weight: 600; font-size: 13px;">전략 수렴 심의 대기 중</div>
                <div style="font-size: 12px; margin-top: 4px;">좌측의 [거시·미시 전략 수렴 심의 개시]를 누르면<br>전사 거시 전략과 현장 미시 증거 간 상호 격차를 조정하는 다자 토론이 시작됩니다.</div>
              </div>
            `}
          </div>

          <div id="convergenceSummaryCard" style="display: none; margin-top: 12px; padding: 12px; background: #faf5ff; border: 1px solid #7c3aed; border-radius: 6px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <strong style="color: #6b21a8; font-size: 12.5px;">⚖️ 전략적 정합성 의결서 (Strategic Alignment Resolution)</strong>
              <span id="convergenceScoreBadge" class="badge" style="background: #7c3aed; color: #fff; font-weight: 700; font-size: 11px;">정합도 94%</span>
            </div>
            <div id="convergenceSummaryContent" style="font-size: 12px; line-height: 1.5; color: #1e293b;"></div>
            <div id="convergenceMatrixTableArea" style="margin-top: 10px; overflow-x: auto;"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 탭 4: 사후 결과보고 자료 기반 성과 토의 (분리 독립된 사후 인사이트 분석) -->
    <div id="paneSettlement" style="display: ${chamberState.activeTab === 'settlement' ? 'block' : 'none'};">
      <div class="split" style="display: grid; grid-template-columns: 1fr 1.3fr; gap: 16px; align-items: start;">
        <!-- 좌측: 사업 운영 실적 요약 및 토의 트리거 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <strong style="font-size: 14px; color: var(--navy);">📊 사업 운영 실적 데이터베이스</strong>
            <span class="badge" style="font-size: 11px;">실적 자동 집계</span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 10px; font-size: 13px; margin-bottom: 16px;">
            <div style="background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid var(--border);">
              <div style="color: var(--muted); font-size: 11px; margin-bottom: 2px;">사업명</div>
              <div style="font-weight: 700; color: var(--navy);">${esc(p.name)}</div>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <div style="background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid var(--border);">
                <div style="color: var(--muted); font-size: 11px;">총 사업 예산</div>
                <div style="font-weight: 700; color: var(--teal); font-size: 14px;">${esc(currentPlan.total_budget || '5억원')}</div>
              </div>
              <div style="background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid var(--border);">
                <div style="color: var(--muted); font-size: 11px;">목표 선발 규모</div>
                <div style="font-weight: 700; color: var(--navy); font-size: 14px;">${esc(currentPlan.target_count || '20팀')}</div>
              </div>
            </div>

            <div style="background: #eff6ff; padding: 10px; border-radius: 6px; border: 1px dashed #93c5fd; font-size: 12px; color: #1e40af;">
              💡 <b>정산 데이터 연동:</b> 등록된 영수증, 신청서 및 심사 결과 기록부를 바탕으로 성과 평가 에이전트들이 차년도 개선 정책을 도출합니다.
            </div>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px;">
            <button type="button" id="startSettlementActionBtn" class="primary" style="background: #0284c7; border-color: #0284c7; padding: 10px; font-size: 13px;">
              🚀 성과 분석 멀티 에이전트 토의 가동
            </button>
            <a href="/api/projects/${state.p}/settlement/export" class="button outline" style="text-align: center; text-decoration: none; font-size: 12px; padding: 8px;">
              📥 최종 종합 성과보고서 (DOCX) 발행
            </a>
          </div>
        </div>

        <!-- 우측: 성과 토의 회의록 피드 -->
        <div class="card" style="padding: 16px; background: #fff; border-radius: 8px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <strong style="font-size: 14px; color: var(--navy);">💬 성과 평가 에이전트 심의 회의록</strong>
            <span class="muted" style="font-size: 11px;">실적집계관 ↔ 원인분석관 ↔ 차년도제언관</span>
          </div>

          <div id="settlementDialogueFeed" style="display: flex; flex-direction: column; gap: 10px; min-height: 380px; max-height: 480px; overflow-y: auto; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid var(--border);">
            ${chamberState.settlementDialogue.length > 0 ? '' : `
              <div style="text-align: center; color: var(--muted); margin: auto; padding: 40px 10px;">
                <div style="font-size: 32px; margin-bottom: 8px;">📈</div>
                <div style="font-weight: 600; font-size: 13px;">성과 분석 대기 중</div>
                <div style="font-size: 12px; margin-top: 4px;">좌측의 [성과 분석 멀티 에이전트 토의 가동]을 누르면<br>실적 집계, 원인 규명, 차년도 개선안 합의 회의가 진행됩니다.</div>
              </div>
            `}
          </div>

          <div id="settlementSummaryCard" style="display: none; margin-top: 12px; padding: 12px; background: #f0fdf4; border: 1px solid #16a34a; border-radius: 6px;">
            <strong style="color: #166534; font-size: 12px;">🎯 차년도 개선 권고안 최종 합의</strong>
            <div id="settlementSummaryContent" style="font-size: 12px; line-height: 1.5; color: #1e293b; margin-top: 4px;"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  bindChamberEvents();
  renderInterviewConsole();
  renderChamberReferenceDocList();

  // 4번 요구사항: 페이지 재방문 시 기존 토론 회의록 및 기획안 초안 즉시 복원
  if (chamberState.brainstormDialogue && chamberState.brainstormDialogue.length > 0) {
    const feed = $('#chamberDialogueFeed');
    if (feed) {
      feed.innerHTML = '';
      renderDialogueCards(chamberState.brainstormDialogue, feed, 0, false);
    }
  }
  if (chamberState.draftPlan) {
    updatePlanSummaryCard(chamberState.draftPlan);
  }

  if (chamberState.serviceDesignData) {
    renderServiceDesignContent(chamberState.serviceDesignData);
  } else {
    renderSyntheticCards(getActivePersonas());
  }
}

function bindChamberEvents() {
  // 탭 전환 이벤트
  $('#tabPlanBtn')?.addEventListener('click', () => switchChamberTab('planning'));
  $('#tabSyntheticBtn')?.addEventListener('click', () => switchChamberTab('synthetic'));
  $('#tabConvergenceBtn')?.addEventListener('click', () => switchChamberTab('convergence'));
  $('#tabSettlementBtn')?.addEventListener('click', () => switchChamberTab('settlement'));

  // 1) 기획안 폼 저장
  $('#planningMainForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const selectedDocIds = Array.from(document.querySelectorAll('.chamber-ref-doc-cb:checked')).map(cb => cb.value);
    chamberState.referenceDocIds = selectedDocIds;
    const payload = {
      goal: fd.get('goal')?.trim() || '',
      target_audience: fd.get('target_audience')?.trim() || '',
      target_count: fd.get('target_count')?.trim() || '',
      total_budget: fd.get('total_budget')?.trim() || '',
      schedule: fd.get('schedule')?.trim() || '',
      reference_doc_ids: selectedDocIds,
      status: 'draft',
      actor: '사업관리자'
    };
    try {
      const saved = await post(`/api/projects/${state.p}/planning`, payload);
      chamberState.planningData = saved;
      // 로컬스토리지에도 보존
      if (state.p) {
        localStorage.setItem(`ventureops_ref_docs_${state.p}`, JSON.stringify(selectedDocIds));
      }
      toast('사업 기획안이 안전하게 저장되었습니다.');
    } catch (err) {
      alert(err.message || '기획안 저장 실패');
    }
  });

  // 2) 기획 브레인스토밍 토론 시작 & 연장/단축 & 초기화
  $('#startBrainstormActionBtn')?.addEventListener('click', runBrainstormChamber);
  $('#btnEarlyStopChamber')?.addEventListener('click', earlyStopChamber);
  $('#btnNextRoundContinue')?.addEventListener('click', () => continueNextRoundChamber(1));
  $('#btnNextTwoRoundsContinue')?.addEventListener('click', () => continueNextRoundChamber(2));
  $('#chamberInterjectionForm')?.addEventListener('submit', sendInterjectionChamber);
  $('#btnResetChamberBrainstorm')?.addEventListener('click', resetBrainstormChamber);

  // 참고 문서 즉시 업로드 바인딩
  const uploadRefDocBtn = $('#btnChamberQuickUploadRefDoc');
  const refFileInput = $('#chamberRefDocFileInput');
  if (uploadRefDocBtn && refFileInput) {
    uploadRefDocBtn.onclick = () => refFileInput.click();
    refFileInput.onchange = async () => {
      const file = refFileInput.files?.[0];
      if (!file) return;
      uploadRefDocBtn.disabled = true;
      uploadRefDocBtn.textContent = '업로드 중...';
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', '모집공고');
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
        toast(`'${newDoc.name}' 참고 문서가 등록되었습니다.`);
        state.data = await get(`/api/projects/${state.p}/overview`);
        if (!chamberState.referenceDocIds) chamberState.referenceDocIds = [];
        if (!chamberState.referenceDocIds.includes(newDoc.id)) {
          chamberState.referenceDocIds.push(newDoc.id);
        }
        renderChamberReferenceDocList();
      } catch (err) {
        alert(err.message || '문서 업로드 실패');
      } finally {
        refFileInput.value = '';
        uploadRefDocBtn.disabled = false;
        uploadRefDocBtn.textContent = '＋ 새 문서 첨부';
      }
    };
  }

  // 3) 합성사용자 FGI 실행
  $('#runSyntheticFgiBtn')?.addEventListener('click', runSyntheticFgi);

  // 3-1) 합성사용자 페르소나 설정 및 동적 생성 이벤트
  $('#generateDynamicPersonaBtn')?.addEventListener('click', generateDynamicPersonas);
  $('#togglePersonaConfigBtn')?.addEventListener('click', togglePersonaConfig);
  $('#resetPersonaDefaultBtn')?.addEventListener('click', resetPersonaDefault);
  $('#addPersonaRowBtn')?.addEventListener('click', addPersonaRow);
  $('#savePersonaConfigBtn')?.addEventListener('click', savePersonaConfig);

  // 3-2) 1:1 대화형 심층 인터뷰 이벤트
  $('#interviewSendBtn')?.addEventListener('click', () => sendInterviewQuestion());
  $('#interviewInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendInterviewQuestion();
    }
  });
  document.querySelectorAll('#interviewPromptChips .chip-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const q = e.currentTarget.dataset.q;
      sendInterviewQuestion(q);
    });
  });

  // 3-3) 어피니티 다이어그램 뷰 모드 및 필터
  $('#affModeBoardBtn')?.addEventListener('click', () => setAffinityViewMode('board'));
  $('#affModeGridBtn')?.addEventListener('click', () => setAffinityViewMode('grid'));
  $('#affModeWallBtn')?.addEventListener('click', () => setAffinityViewMode('wall'));
  document.querySelectorAll('.aff-filter-btn').forEach(btn => {
    btn.addEventListener('click', (e) => setAffinityFilter(e.target.dataset.filter));
  });

  // 3-4) 거시·미시 전략 수렴 랩 심의 실행 & 결과보고 인계
  $('#startConvergenceActionBtn')?.addEventListener('click', runConvergenceChamber);
  $('#goToSettlementAfterConvergenceBtn')?.addEventListener('click', () => switchChamberTab('settlement'));

  // 4) 성과 분석 토의 시작
  $('#startSettlementActionBtn')?.addEventListener('click', runSettlementChamber);

  // 1단계 토론 연계 배너 및 인터뷰 질문 칩 초기 렌더링
  renderSyntheticLinkageBanner();
  renderInterviewPromptChips();
}

/**
 * 1번 요구사항: 토론 참고 문서 목록 렌더링 및 체크박스 바인딩
 */
function renderChamberReferenceDocList() {
  const container = $('#chamberRefDocsListContainer');
  if (!container) return;
  const docs = (state.data?.documents || []).filter(x => x.allowed);
  const selectedIds = new Set(chamberState.referenceDocIds || []);

  if (docs.length === 0) {
    container.innerHTML = `
      <div style="padding: 10px; text-align: center; color: var(--muted); font-size: 11px;">
        등록된 사업 문서가 없습니다. 우측 상단의 [＋ 새 문서 첨부]를 눌러 공고문/지침서를 등록해 보세요.
      </div>
    `;
    updateChamberRefDocsBadge();
    return;
  }

  container.innerHTML = docs.map(doc => {
    const isChecked = selectedIds.has(doc.id);
    return `
      <label style="display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px; border-radius: 4px; background: ${isChecked ? '#f0fdf4' : '#fafafa'}; cursor: pointer; font-size: 11.5px; border: 1px solid ${isChecked ? '#bbf7d0' : '#f1f5f9'};">
        <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
          <input type="checkbox" class="chamber-ref-doc-checkbox" value="${doc.id}" ${isChecked ? 'checked' : ''} style="margin: 0; cursor: pointer;">
          <span style="font-weight: ${isChecked ? '700' : '500'}; color: var(--navy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px;">
            ${esc(doc.name)}
          </span>
        </div>
        <span class="badge ${doc.category === '모집공고' ? 'teal' : ''}" style="font-size: 9.5px; flex-shrink: 0;">
          ${esc(doc.category || '문서')}
        </span>
      </label>
    `;
  }).join('');

  container.querySelectorAll('.chamber-ref-doc-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const curSelected = Array.from(container.querySelectorAll('.chamber-ref-doc-checkbox:checked')).map(x => x.value);
      chamberState.referenceDocIds = curSelected;
      updateChamberRefDocsBadge();
      const parentLabel = cb.closest('label');
      if (parentLabel) {
        parentLabel.style.background = cb.checked ? '#f0fdf4' : '#fafafa';
        parentLabel.style.borderColor = cb.checked ? '#bbf7d0' : '#f1f5f9';
      }
    });
  });

  updateChamberRefDocsBadge();
}

function updateChamberRefDocsBadge() {
  const badge = $('#chamberRefDocsCountBadge');
  if (badge) {
    const count = (chamberState.referenceDocIds || []).length;
    badge.textContent = `${count}건 선택됨`;
    badge.className = count > 0 ? 'badge good' : 'badge teal';
  }
}

/**
 * 4번 요구사항 보완: 토론 회의록 및 기획안 초안 초기화
 */
async function resetBrainstormChamber() {
  if (!confirm('현재 진행된 3인 에이전트 심의 토론 대화록과 기획안 초안을 모두 초기화하시겠습니까?\n\n※ 초기화 후 새로운 의제로 처음부터 토론을 시작할 수 있습니다.')) {
    return;
  }
  try {
    await post(`/api/projects/${state.p}/planning/brainstorm/reset`, {});
    chamberState.brainstormDialogue = [];
    chamberState.draftPlan = null;

    const feed = $('#chamberDialogueFeed');
    if (feed) {
      feed.innerHTML = `
        <div style="text-align: center; color: var(--muted); margin: auto; padding: 40px 10px;">
          <div style="font-size: 32px; margin-bottom: 8px;">⚖️</div>
          <div style="font-weight: 600; font-size: 13px;">토론 준비 완료</div>
          <div style="font-size: 12px; margin-top: 4px;">좌측의 [멀티 에이전트 심의 토론 개시] 버튼을 누르면<br>전략, 예산, 평가 3인의 페르소나가 목표 라운드에 맞춰 교차 검증을 시작합니다.</div>
        </div>
      `;
    }
    const sumCard = $('#planSummaryCard');
    if (sumCard) sumCard.style.display = 'none';

    if (state.p) {
      try {
        localStorage.removeItem(`ventureops_dialogue_${state.p}`);
        localStorage.removeItem(`ventureops_draft_plan_${state.p}`);
      } catch (e) {}
    }

    toast('토론 회의록이 초기화되었습니다.');
  } catch (err) {
    alert(err.message || '토론 초기화 실패');
  }
}

function switchChamberTab(tabId) {
  chamberState.activeTab = tabId;
  const p1 = $('#panePlanning');
  const p2 = $('#paneSynthetic');
  const p3 = $('#paneConvergence');
  const p4 = $('#paneSettlement');
  if (p1) p1.style.display = tabId === 'planning' ? 'block' : 'none';
  if (p2) p2.style.display = tabId === 'synthetic' ? 'block' : 'none';
  if (p3) p3.style.display = tabId === 'convergence' ? 'block' : 'none';
  if (p4) p4.style.display = tabId === 'settlement' ? 'block' : 'none';

  const t1 = $('#tabPlanBtn');
  const t2 = $('#tabSyntheticBtn');
  const t3 = $('#tabConvergenceBtn');
  const t4 = $('#tabSettlementBtn');
  [t1, t2, t3, t4].forEach(btn => {
    if (!btn) return;
    btn.style.fontWeight = '500';
    btn.style.borderBottomColor = 'transparent';
    btn.style.color = 'var(--muted)';
  });

  if (tabId === 'planning' && t1) {
    t1.style.fontWeight = '700'; t1.style.borderBottomColor = 'var(--teal)'; t1.style.color = 'var(--teal)';
  } else if (tabId === 'synthetic' && t2) {
    t2.style.fontWeight = '700'; t2.style.borderBottomColor = '#6366f1'; t2.style.color = '#6366f1';
    renderSyntheticLinkageBanner();
    renderInterviewPromptChips();
    if (!chamberState.serviceDesignData) {
      runSyntheticFgi();
    }
  } else if (tabId === 'convergence' && t3) {
    t3.style.fontWeight = '700'; t3.style.borderBottomColor = '#7c3aed'; t3.style.color = '#7c3aed';
  } else if (tabId === 'settlement' && t4) {
    t4.style.fontWeight = '700'; t4.style.borderBottomColor = '#0284c7'; t4.style.color = '#0284c7';
  }
}

// ----------------------------------------------------
// 합성사용자 페르소나 설정기 (Persona Configurator) 로직
// ----------------------------------------------------
function togglePersonaConfig() {
  chamberState.personaConfigOpen = !chamberState.personaConfigOpen;
  const container = $('#personaConfigContainer');
  if (container) {
    container.style.display = chamberState.personaConfigOpen ? 'block' : 'none';
  }
  if (chamberState.personaConfigOpen) {
    renderPersonaConfigList();
  }
}

function renderPersonaConfigList() {
  const listEl = $('#personaListEditor');
  if (!listEl) return;
  const personas = chamberState.customPersonas || [];
  if (personas.length === 0) {
    listEl.innerHTML = '<div class="muted" style="font-size: 11px; padding: 10px;">등록된 페르소나가 없습니다. [기본 4대 페르소나 복원] 또는 [+ 새 페르소나 추가]를 눌러주세요.</div>';
    return;
  }

  listEl.innerHTML = personas.map((p, idx) => `
    <div style="background: #ffffff; border: 1px solid #cbd5e1; border-left: 3px solid #6366f1; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; gap: 6px; font-size: 11.5px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
        <div style="display: flex; align-items: center; gap: 6px; flex: 1;">
          <input type="text" class="persona-code-input" data-idx="${idx}" value="${esc(p.code || `U${idx + 1}`)}" style="width: 45px; font-weight: 800; font-size: 10.5px; padding: 2px 4px; text-align: center; border: 1px solid #c7d2fe; border-radius: 4px; background: #eef2ff; color: #312e81;">
          <input type="text" class="persona-name-input" data-idx="${idx}" value="${esc(p.name || '')}" placeholder="이름 (나이 / 직업 / 배경)" style="flex: 1.2; font-weight: 700; font-size: 11.5px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
          <input type="text" class="persona-tag-input" data-idx="${idx}" value="${esc(p.tag || '')}" placeholder="트랙/분야 (예: 로컬 비즈니스)" style="flex: 0.8; font-size: 11px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </div>
        <div style="display: flex; align-items: center; gap: 6px;">
          <label style="font-size: 10.5px; color: #475569; display: flex; align-items: center; gap: 4px;">
            장벽 점수:
            <input type="number" step="0.1" min="1" max="5" class="persona-barrier-input" data-idx="${idx}" value="${p.barrier_score ?? 3.5}" style="width: 48px; padding: 2px 4px; font-size: 11px; text-align: center; border: 1px solid #cbd5e1; border-radius: 4px;">
          </label>
          <button type="button" class="del-persona-row-btn" data-idx="${idx}" style="background: transparent; border: none; color: #ef4444; font-size: 13px; cursor: pointer; padding: 2px 6px;" title="삭제">
            ✕
          </button>
        </div>
      </div>

      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px 8px; display: flex; flex-direction: column; gap: 4px;">
        <div style="display: flex; gap: 6px;">
          <div style="flex: 1.5;">
            <span style="font-size: 10px; color: #1e1b4b; font-weight: 700;">🏢 집중 추진 사업 (프로덕트명):</span>
            <input type="text" class="persona-bizitem-input" data-idx="${idx}" value="${esc(p.business_item || '')}" placeholder="예: AI 기반 도로 노면 파손 진단 SaaS 'RoadScan'" style="width: 100%; font-size: 11px; font-weight: 600; padding: 2px 5px; border: 1px solid #cbd5e1; border-radius: 4px;">
          </div>
          <div style="flex: 1;">
            <span style="font-size: 10px; color: #047857; font-weight: 700;">🚀 사업 단계:</span>
            <input type="text" class="persona-bizstage-input" data-idx="${idx}" value="${esc(p.biz_stage || '')}" placeholder="예: MVP 개발 완료 · PoC 대기" style="width: 100%; font-size: 10.5px; padding: 2px 5px; border: 1px solid #cbd5e1; border-radius: 4px;">
          </div>
        </div>
        <div>
          <span style="font-size: 10px; color: #475569; font-weight: 600;">📌 핵심 솔루션 상세:</span>
          <input type="text" class="persona-proddetail-input" data-idx="${idx}" value="${esc(p.product_detail || '')}" placeholder="예: 차량용 엣지 AI 센서로 포트홀 0.5초 내 감지 및 관제 연동" style="width: 100%; font-size: 10.5px; padding: 2px 5px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
        <div>
          <span style="font-size: 10px; color: #6366f1; font-weight: 600;">🧬 Big-5 OCEAN 심리 특성:</span>
          <input type="text" class="persona-psy-input" data-idx="${idx}" value="${esc(p.psychometrics || '')}" placeholder="예: 개방성 85% · 성실성 70% · 행정 스트레스 高" style="width: 100%; font-size: 10.5px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </div>
        <div>
          <span style="font-size: 10px; color: #0284c7; font-weight: 600;">💡 정책 제언 요구사항:</span>
          <input type="text" class="persona-sug-input" data-idx="${idx}" value="${esc(p.suggestion || '')}" placeholder="예: 사업계획서 3장 요약형 단순화 희망" style="width: 100%; font-size: 10.5px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px;">
        </div>
      </div>

      <div>
        <span style="font-size: 10px; color: #854d0e; font-weight: 600;">🎙️ 사전 인터뷰 Think-Aloud 발언 (Pain Point & Expectation):</span>
        <textarea rows="2" class="persona-quote-input" data-idx="${idx}" placeholder="실제 창업자가 공고문 접수 시 느끼는 핵심 고민과 기대 발언" style="width: 100%; font-size: 11px; padding: 3px 6px; border: 1px solid #cbd5e1; border-radius: 4px; line-height: 1.4;">${esc(p.quote || '')}</textarea>
      </div>
    </div>
  `).join('');

  // 삭제 버튼 바인딩
  listEl.querySelectorAll('.del-persona-row-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx, 10);
      collectPersonaEditorState();
      chamberState.customPersonas.splice(idx, 1);
      renderPersonaConfigList();
    });
  });
}

function collectPersonaEditorState() {
  const listEl = $('#personaListEditor');
  if (!listEl) return;
  const codes = listEl.querySelectorAll('.persona-code-input');
  const names = listEl.querySelectorAll('.persona-name-input');
  const tags = listEl.querySelectorAll('.persona-tag-input');
  const barriers = listEl.querySelectorAll('.persona-barrier-input');
  const bizitems = listEl.querySelectorAll('.persona-bizitem-input');
  const bizstages = listEl.querySelectorAll('.persona-bizstage-input');
  const proddetails = listEl.querySelectorAll('.persona-proddetail-input');
  const psys = listEl.querySelectorAll('.persona-psy-input');
  const sugs = listEl.querySelectorAll('.persona-sug-input');
  const quotes = listEl.querySelectorAll('.persona-quote-input');

  const updated = [];
  codes.forEach((cEl, idx) => {
    updated.push({
      id: chamberState.customPersonas?.[idx]?.id || `su_${idx + 1}`,
      code: cEl.value.trim() || `U${idx + 1}`,
      name: names[idx]?.value.trim() || `지원자 ${idx + 1}`,
      tag: tags[idx]?.value.trim() || '청년 창업팀',
      business_item: bizitems[idx]?.value.trim() || chamberState.customPersonas?.[idx]?.business_item || '',
      biz_stage: bizstages[idx]?.value.trim() || chamberState.customPersonas?.[idx]?.biz_stage || '',
      product_detail: proddetails[idx]?.value.trim() || chamberState.customPersonas?.[idx]?.product_detail || '',
      founder_profile: chamberState.customPersonas?.[idx]?.founder_profile || '',
      avatar: chamberState.customPersonas?.[idx]?.avatar || '👤',
      psychometrics: psys[idx]?.value.trim() || '개방성 80% · 성실성 70%',
      barrier_score: parseFloat(barriers[idx]?.value) || 3.5,
      sentiment: chamberState.customPersonas?.[idx]?.sentiment || '참여 검토 중',
      quote: quotes[idx]?.value.trim() || '',
      suggestion: sugs[idx]?.value.trim() || ''
    });
  });
  chamberState.customPersonas = updated;
}

function addPersonaRow() {
  collectPersonaEditorState();
  const nextNum = (chamberState.customPersonas?.length || 0) + 1;
  chamberState.customPersonas.push({
    id: `su_${nextNum}`,
    code: `U${nextNum}`,
    name: `새 지원자 (만 30세 / 창업 준비생)`,
    tag: '초기 스타트업',
    avatar: '💡',
    psychometrics: '개방성 85% · 성실성 75% · 실전 실행형',
    barrier_score: 3.5,
    sentiment: '지원 의사 높음',
    quote: '지원사업을 통해 시제품 제작 자금과 멘토링을 연계받고 싶습니다.',
    suggestion: '공고문 필수 서류 안내를 명확히 해주고 온라인 사전 점검 도구를 제공해주세요.'
  });
  renderPersonaConfigList();
}

async function savePersonaConfig() {
  collectPersonaEditorState();
  try {
    const res = await post(`/api/projects/${state.p}/planning/personas`, {
      personas: chamberState.customPersonas
    });
    toast('합성사용자 페르소나 설정이 저장되었습니다!');
    // 저장 후 즉시 FGI 재분석 가동
    runSyntheticFgi();
  } catch (err) {
    alert(err.message || '페르소나 저장 실패');
  }
}

async function resetPersonaDefault() {
  if (!confirm('기본 4대 페르소나(대학생, 로컬크리에이터, 재도전가, 소셜벤처) 프리셋으로 복원하시겠습니까?')) return;
  try {
    const pRes = await get(`/api/projects/${state.p}/planning/personas`);
    if (pRes && pRes.personas) {
      // 서버에서 기본 페르소나 다시 취득
      chamberState.customPersonas = pRes.personas;
      chamberState.interviewActivePersonaId = pRes.personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(pRes.personas);
      toast('기본 4대 페르소나로 복원되었습니다.');
      runSyntheticFgi();
    }
  } catch (e) {
    alert('기본값 복원 실패: ' + e.message);
  }
}

// ----------------------------------------------------
// 1단계 심의토론 연계 상태 배너 및 질문 칩 동적화
// ----------------------------------------------------
function renderSyntheticLinkageBanner() {
  const container = $('#syntheticLinkageBanner');
  if (!container) return;

  const dp = chamberState.draftPlan || chamberState.planningData || {};
  const dialogue = chamberState.brainstormDialogue || [];
  const hasDebate = dialogue.length > 0 || (dp && Object.keys(dp).length > 0);

  const topic = dp.goal || state.data?.project?.name || '사업기획 안건';
  const target = dp.target_audience || '초기 창업팀';
  const scale = dp.target_count || '선발규모 협의 중';
  const budget = dp.total_budget || '예산 협의 중';
  const budgetWatch = dp.budget_watch || '';

  if (hasDebate) {
    container.innerHTML = `
      <div style="background: linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%); border: 1.5px solid #86efac; border-radius: 8px; padding: 12px 16px; margin-bottom: 14px; box-shadow: 0 1px 3px rgba(16,185,129,0.08);">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 22px;">🔗</span>
            <div>
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span class="badge" style="background: #15803d; color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px;">1단계 심의토론 실시간 연동 완료</span>
                <strong style="font-size: 13.5px; color: #14532d;">${esc(topic)}</strong>
              </div>
              <div style="font-size: 11.5px; color: #166534; margin-top: 4px; display: flex; gap: 12px; flex-wrap: wrap;">
                <span>🎯 <b>지원 대상:</b> ${esc(target)}</span>
                <span>👥 <b>선발 규모:</b> ${esc(scale)}</span>
                <span>💰 <b>지원 예산:</b> ${esc(budget)}</span>
                ${budgetWatch ? `<span>📝 <b>정산 기준:</b> ${esc(budgetWatch.length > 35 ? budgetWatch.substring(0, 35) + '...' : budgetWatch)}</span>` : ''}
              </div>
            </div>
          </div>
          <div style="text-align: right;">
            <span class="badge" style="background: #dcfce7; color: #15803d; border: 1px solid #86efac; font-size: 10.5px; font-weight: 600;">
              ✨ 3인 전문 에이전트 합의 조건 100% 반영
            </span>
          </div>
        </div>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px 14px; margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
        <div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: #475569;">
          <span style="font-size: 16px;">💡</span>
          <span><b>[안내]</b> 1단계 사업기획 탭에서 전문 에이전트 심의 토론을 가동하시면 합의된 선발 규모·예산·심사 지침이 2단계 페르소나 4인에게 실시간 자동 동기화됩니다.</span>
        </div>
        <button type="button" class="ghost" onclick="switchChamberTab('planning')" style="font-size: 11px; padding: 3px 8px; border: 1px solid #94a3b8; color: #334155;">
          👉 1단계 토론 바로가기
        </button>
      </div>
    `;
  }
}

function renderInterviewPromptChips() {
  const container = $('#interviewPromptChips');
  if (!container) return;

  const dp = chamberState.draftPlan || chamberState.planningData || {};
  const scale = dp.target_count || '선발 규모';
  const budget = dp.total_budget || '사업비';
  const budgetWatch = dp.budget_watch || '증빙 및 정산 지침';
  const evalMetric = dp.eval_metric || '아이템 및 실행역량 평가';

  const chips = [
    {
      label: `💬 [선발 규모] ${scale} 선발 경쟁률 체감 의견`,
      q: `공고문에 명시된 ${scale} 선발 규모와 경쟁 방식에 대해 실제 지원자로서 어떻게 체감하시나요?`
    },
    {
      label: `💬 [예산 지원] ${budget} 중 시제품/바우처 선지급 의견`,
      q: `총 ${budget} 지원금 중 시제품 제작이나 연구용 바우처를 초기에 선집행할 수 있게 해주는 제도에 대해 어떻게 생각하시나요?`
    },
    {
      label: `💬 [행정 정산] ${budgetWatch.length > 15 ? budgetWatch.substring(0, 15) + '...' : budgetWatch} 부담 여부`,
      q: `에이전트들이 합의한 '${budgetWatch}' 관리 지침에 대해 팀의 행정적 부담이나 건의사항이 있으신가요?`
    },
    {
      label: `💬 [심사 기준] ${evalMetric.length > 15 ? evalMetric.substring(0, 15) + '...' : evalMetric} 준비 소감`,
      q: `심사 평가지표인 '${evalMetric}' 기준을 볼 때 서류 및 발표 평가에서 합격할 자신이 있으신가요?`
    }
  ];

  container.innerHTML = chips.map(c => `
    <button type="button" class="chip-btn" data-q="${esc(c.q)}" style="padding: 4px 10px; font-size: 11px; background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; border-radius: 14px; cursor: pointer; transition: all 0.15s;">
      ${esc(c.label)}
    </button>
  `).join('');

  container.querySelectorAll('.chip-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const q = e.currentTarget.dataset.q;
      sendInterviewQuestion(q);
    });
  });
}

// ----------------------------------------------------
// 1단계 사업기획 타깃 맞춤형 페르소나 자동 생성
// ----------------------------------------------------
async function generateDynamicPersonas() {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }
  const btn = $('#generateDynamicPersonaBtn');
  let elapsedSec = 0;
  let timer = null;

  if (btn) {
    btn.disabled = true;
    btn.textContent = '1단계 토론 반영 페르소나 AI 생성 중... (⏱️ 0초)';
    timer = setInterval(() => {
      elapsedSec += 1;
      if (btn) btn.textContent = `1단계 토론 반영 페르소나 AI 생성 중... (⏱️ ${elapsedSec}초)`;
    }, 1000);
  }

  const currentPlan = chamberState.planningData || {};
  const form = $('#planningMainForm');
  const fd = form ? new FormData(form) : null;
  const topic = fd?.get('goal')?.trim() || currentPlan.goal || state.data?.project?.name || '';
  const target = fd?.get('target_audience')?.trim() || currentPlan.target_audience || '초기 창업팀';
  const budget = fd?.get('total_budget')?.trim() || currentPlan.total_budget || '5억원';
  const modelSelect = $('#modelSelect');
  const selectedModel = modelSelect ? modelSelect.value : '';

  try {
    const res = await post(`/api/projects/${state.p}/planning/personas/generate`, {
      topic,
      target,
      budget,
      model: selectedModel,
      dialogue: chamberState.brainstormDialogue || [],
      draft_plan: chamberState.draftPlan || currentPlan || {}
    });
    if (timer) clearInterval(timer);
    if (res && res.personas) {
      chamberState.customPersonas = res.personas;
      chamberState.interviewActivePersonaId = res.personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(res.personas);
      renderSyntheticLinkageBanner();
      renderInterviewPromptChips();
      toast(`🎯 1단계 토론 합의안을 반영한 [${res.target}] 타깃 맞춤형 페르소나 4인이 실시간 생성되었습니다!`);
      // 즉시 FGI 및 어피니티 분석 재가동
      runSyntheticFgi();
    }
  } catch (err) {
    if (timer) clearInterval(timer);
    alert(err.message || '맞춤형 페르소나 생성 실패');
  } finally {
    if (timer) clearInterval(timer);
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🎯 1단계 토론 기반 타깃 페르소나 AI 생성';
    }
  }
}

// ----------------------------------------------------
// 1:1 대화형 심층 인터뷰 (In-depth Interview) 엔진
// ----------------------------------------------------
function getActivePersonas() {
  if (chamberState.customPersonas && chamberState.customPersonas.length > 0) {
    return chamberState.customPersonas;
  }
  if (chamberState.serviceDesignData?.synthetic_users && chamberState.serviceDesignData.synthetic_users.length > 0) {
    return chamberState.serviceDesignData.synthetic_users;
  }
  return [
    {
      id: 'su_1',
      code: 'U1',
      name: '김민준 대표 (29세 / 풀타임 4인팀)',
      tag: 'U1: 원천 딥테크·AI 하드웨어 실증 트랙',
      business_item: "AI 기반 도로 노면 파손(포트홀/균열) 실시간 진단 및 관제 SaaS 'RoadScan'",
      product_detail: '차량 탑재형 비전 센서 및 엣지 AI 분석으로 노면 파손을 0.5초 내 감지하고 지자체 유지보수 시스템과 실시간 연동하는 솔루션',
      biz_stage: 'MVP 하드웨어 시제품 제작 완료 · 지자체 도로관리과 PoC 필드테스트 대기',
      founder_profile: '컴퓨터비전 석사 출신 대표(29세) 및 엣지 컴퓨팅·임베디드 엔지니어 등 4인 풀타임 팀',
      avatar: '🔬',
      psychometrics: '개방성 92% · 성실성 88% · 연구 기술 중심',
      barrier_score: 4.2,
      sentiment: '기술 검증 및 실증 연계 기대',
      quote: '저희 RoadScan의 엣지 컴퓨팅 하드웨어 제작비 1,000만원과 도로 주행 테스트베드 연계가 절실한 시점입니다. 1단계에서 시제품 검증 바우처를 선지급해주신다면 빠르게 센서 양산 테스트를 마치고 지자체에 납품할 수 있습니다.',
      suggestion: '시제품 제작비 선지급 바우처와 함께 지자체·공공기관 테스트베드 실증 연계를 공식 지원 패키지에 명시해주세요.'
    },
    {
      id: 'su_2',
      code: 'U2',
      name: '이지원 대표 (34세 / 팀원 3명)',
      tag: 'U2: B2B 플랫폼·물류 SaaS 실증 트랙',
      business_item: "중소 풀필먼트 센터 간 유휴 적재공간 실시간 중개 및 동적 배차 플랫폼 'SpaceShare'",
      product_detail: '중소 창고의 남는 파레트 공간을 실시간 집계하여 이커머스 화주와 매칭하고, 밀크런 동적 순회 배차 알고리즘으로 물류비를 절감하는 B2B SaaS',
      biz_stage: '클로즈드 베타 운영 중 · 화주사 5곳 대상 유료 결제 전환 검증 단계',
      founder_profile: '대기업 물류 SCM 기획 6년차 재직 후 스핀오프 창업한 34세 대표 및 풀스택 개발자 등 3인 팀',
      avatar: '💼',
      psychometrics: '외향성 78% · 성실성 94% · 비즈니스 시장 검증형',
      barrier_score: 3.6,
      sentiment: '시장 확장 및 공공 PoC 관심',
      quote: '클라우드 인프라 비용과 화주사 확보 마케팅이 시급합니다. 공공 조달 레퍼런스가 없는 초기 B2B 기업에게는 단순 지원금보다 공공 물류 거점과의 PoC 실증 기회가 100배 절실합니다.',
      suggestion: '공공기관 및 지역 산하기관 물류 거점과의 실증 협약(PoC) 매칭 데이를 1단계 성과 검증 트랙에 신설해주세요.'
    },
    {
      id: 'su_3',
      code: 'U3',
      name: '박성호 대표 (41세 / 팀원 5명)',
      tag: 'U3: 재도전·친환경 푸드테크 피벗 트랙',
      business_item: "못난이 농산물 업사이클링 동결건조 단백질 바 및 탄소저감 대체식품 'Re-Harvest'",
      product_detail: '산지 폐기되는 비규격 과채류를 저온 동결건조 공법으로 추출 가공하여 고단백 대체 스낵 및 B2B 원료 분말로 재생산하는 순환자원 솔루션',
      biz_stage: 'OEM 시생산 계약 체결 · 크라우드펀딩 1.2억원 달성 후 B2B 유통망 입점 추진 중',
      founder_profile: '1차 푸드 제조 스타트업 폐업 후 유통 경험을 살려 재창업한 41세 연쇄 창업가 및 식품가공 연구원 등 5인 팀',
      avatar: '🔄',
      psychometrics: '생존력 96% · 성실성 90% · 리스크 민감형',
      barrier_score: 3.9,
      sentiment: '성실실패 안전망 여부 주시',
      quote: '과거 폐업 이력 때문에 지원사업 서류 심사에서 자동 감점당할까 봐 늘 불안했습니다. 사다리형 마일스톤과 성실실패 안전망이 실질적으로 작동한다면 이번 Re-Harvest 생산 라인 확장에 사활을 걸겠습니다.',
      suggestion: '과거 폐업 이력에 대한 징벌적 감점을 전면 폐지하고, 사후 영수증 정산 행정 부담을 전자세금계산서 연동으로 간소화해주세요.'
    },
    {
      id: 'su_4',
      code: 'U4',
      name: '최유진 대표 (26세 / 팀원 3명)',
      tag: 'U4: 청년 로컬·소셜 임팩트 크리에이터 트랙',
      business_item: "지역 유휴 양곡창고 리모델링 기반 청년 창작자 복합문화 공간 및 로컬 F&B 팝업 플랫폼 '로컬하이브'",
      product_detail: '지방 소멸 위험 지역의 버려진 산업 유휴공간을 로컬 청년 크리에이터 공방 및 지역 특산물 기반 F&B 팝업 스토어로 전환하는 온·오프라인 임팩트 플랫폼',
      biz_stage: '지자체 유휴시설 무상임대 협약 체결 완료 · 시제품 파일럿 팝업 3회 운영 완료',
      founder_profile: '비수도권 출신 청년 공간디자이너(26세) 및 로컬 브랜딩 디렉터 등 20대 청년 3인 팀',
      avatar: '🌱',
      psychometrics: '친화성 95% · 개방성 88% · 가치지향형',
      barrier_score: 4.1,
      sentiment: '공정 심사 및 바우처 지원 기대',
      quote: '재무제표와 과거 매출 실적으로만 평가하면 수도권 지원금 사냥꾼 기업들을 당해낼 수 없습니다. 지역 유휴공간 재생과 청년 일자리 창출이라는 소셜 임팩트 가치를 심사에 반드시 반영해주셔야 합니다.',
      suggestion: '비수도권 청년 가점(우대 쿼터)을 실질적으로 배정하고, 초기 공간 인테리어 및 시제품 파일럿 전용 바우처를 선지원해주세요.'
    }
  ];
}

function renderInterviewConsole() {
  const tabsContainer = $('#interviewPersonaTabs');
  const bannerContainer = $('#interviewActiveBanner');
  const chatFeed = $('#interviewChatFeed');
  if (!tabsContainer || !bannerContainer || !chatFeed) return;

  const personas = getActivePersonas();
  if (personas.length === 0) return;

  if (!chamberState.interviewActivePersonaId || !personas.some(p => p.id === chamberState.interviewActivePersonaId)) {
    chamberState.interviewActivePersonaId = personas[0].id;
  }
  const activeP = personas.find(p => p.id === chamberState.interviewActivePersonaId) || personas[0];

  // 1) 페르소나 전환 탭 버튼들 렌더링
  tabsContainer.innerHTML = personas.map(p => {
    const isAct = p.id === activeP.id;
    return `
      <button type="button" class="interview-persona-tab-btn" data-pid="${p.id}" style="padding: 4px 10px; font-size: 11.5px; border-radius: 6px; cursor: pointer; transition: all 0.2s; font-weight: ${isAct ? '700' : '500'}; background: ${isAct ? '#4f46e5' : '#f1f5f9'}; color: ${isAct ? '#fff' : '#475569'}; border: ${isAct ? '1px solid #4f46e5' : '1px solid #cbd5e1'};">
        ${p.avatar || '👤'} <b>${esc(p.code || 'U')}</b> ${esc(p.name.split(' ')[0] || p.name)}
      </button>
    `;
  }).join('');

  // 탭 버튼 클릭 이벤트 바인딩
  tabsContainer.querySelectorAll('.interview-persona-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      chamberState.interviewActivePersonaId = e.currentTarget.dataset.pid;
      renderInterviewConsole();
    });
  });

  // 2) 선택된 페르소나 실시간 상태 배너 렌더링
  const score = activeP.barrier_score ?? 3.5;
  const hurdleColor = score >= 4 ? '#ef4444' : score >= 3 ? '#f59e0b' : '#10b981';
  bannerContainer.innerHTML = `
    <div style="display: flex; align-items: center; gap: 10px;">
      <span style="font-size: 28px; background: #fff; padding: 4px 8px; border-radius: 8px; border: 1px solid #e2e8f0;">${activeP.avatar || '👤'}</span>
      <div>
        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <span class="badge" style="background: #312e81; color: #e0e7ff; font-weight: 800; font-size: 11px;">${esc(activeP.code || 'U')}</span>
          <strong style="font-size: 13.5px; color: var(--navy);">${esc(activeP.name)}</strong>
          <span class="badge" style="background: #e0f2fe; color: #0369a1; font-size: 10.5px;">${esc(activeP.tag || '')}</span>
          ${activeP.biz_stage ? `<span class="badge" style="background: #ecfdf5; color: #047857; font-size: 10px; font-weight: 700;">🚀 ${esc(activeP.biz_stage)}</span>` : ''}
        </div>
        ${activeP.business_item ? `
          <div style="font-size: 11.5px; color: #1e1b4b; font-weight: 700; margin-top: 3px;">
            🏢 <b>추진 사업:</b> ${esc(activeP.business_item)}
          </div>
        ` : ''}
        <div style="font-size: 11px; color: #64748b; margin-top: 2px;">
          🧬 <b>심리 특성:</b> ${esc(activeP.psychometrics || '성실성 80% · 개방성 85%')}
        </div>
      </div>
    </div>
    <div style="display: flex; align-items: center; gap: 12px;">
      <div style="text-align: right;">
        <div style="font-size: 10.5px; color: #64748b;">현재 심리 태도</div>
        <span class="badge" style="background: #f1f5f9; color: #334155; font-weight: 600; font-size: 11px;">${esc(activeP.sentiment || '긍정적')}</span>
      </div>
      <div style="background: #fff; padding: 4px 10px; border-radius: 6px; border: 1px solid ${hurdleColor}; text-align: center;">
        <div style="font-size: 9.5px; color: #64748b;">체감 지원 장벽</div>
        <div style="font-size: 14px; font-weight: 800; color: ${hurdleColor};">${score} <span style="font-size: 10px; font-weight: 400; color: #94a3b8;">/ 5.0</span></div>
      </div>
    </div>
  `;

  // 3) 대화 기록 피드 렌더링
  const history = chamberState.interviewHistory[activeP.id] || [];
  if (history.length === 0) {
    chatFeed.innerHTML = `
      <div style="text-align: center; color: var(--muted); margin: auto; padding: 20px 10px;">
        <div style="font-size: 24px; margin-bottom: 6px;">${activeP.avatar || '👤'}</div>
        <div style="font-weight: 700; font-size: 13px; color: #334155;">
          ${esc(activeP.name)} 님과의 1:1 심층 인터뷰 세션이 시작되었습니다.
        </div>
        <div style="font-size: 11.5px; color: #64748b; margin-top: 4px; max-width: 480px; margin-left: auto; margin-right: auto; line-height: 1.45;">
          "안녕하세요! 저는 ${esc(activeP.name)}입니다. 이번 사업 기획(바우처, 마일스톤, 정산 기준 등)에 대해 궁금하신 점을 아래 추천 질문이나 직접 입력으로 질문해주세요."
        </div>
      </div>
    `;
  } else {
    chatFeed.innerHTML = history.map(msg => {
      const isMgr = msg.sender === 'manager';
      if (isMgr) {
        return `
          <div style="align-self: flex-end; max-width: 78%; display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
            <div style="font-size: 10.5px; color: #64748b; font-weight: 600;">👤 사업 관리자 (나) <span style="font-weight: 400; font-size: 9.5px;">${esc(msg.time || '')}</span></div>
            <div style="background: #4f46e5; color: #ffffff; padding: 8px 12px; border-radius: 12px 12px 2px 12px; font-size: 12.5px; line-height: 1.45; word-break: break-word; box-shadow: 0 1px 2px rgba(0,0,0,0.06);">
              ${esc(msg.text)}
            </div>
          </div>
        `;
      } else {
        const hurdleC = (msg.barrier_score ?? 3.5) >= 4 ? '#ef4444' : (msg.barrier_score ?? 3.5) >= 3 ? '#f59e0b' : '#10b981';
        return `
          <div style="align-self: flex-start; max-width: 82%; display: flex; flex-direction: column; align-items: flex-start; gap: 2px;">
            <div style="display: flex; align-items: center; gap: 6px; font-size: 10.5px; color: #334155; font-weight: 700;">
              <span>${activeP.avatar || '👤'} ${esc(activeP.name)}</span>
              <span class="badge" style="background: #eef2ff; color: #4338ca; font-size: 9.5px;">${esc(msg.sentiment || activeP.sentiment || '답변')}</span>
              <span style="font-size: 9.5px; color: ${hurdleC}; font-weight: 700;">장벽 ${msg.barrier_score ?? activeP.barrier_score}점</span>
              <span style="font-weight: 400; font-size: 9.5px; color: #94a3b8;">${esc(msg.time || '')}</span>
            </div>
            <div style="background: #ffffff; color: #1e293b; padding: 10px 14px; border-radius: 12px 12px 12px 2px; font-size: 12.5px; line-height: 1.5; word-break: break-word; border: 1px solid #cbd5e1; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
              ${esc(msg.text)}
            </div>
          </div>
        `;
      }
    }).join('');
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }
}

async function sendInterviewQuestion(customQuestion) {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }

  const inputEl = $('#interviewInput');
  const questionText = (customQuestion || inputEl?.value || '').trim();
  if (!questionText) {
    alert('인터뷰 질문 내용을 입력해 주세요.');
    return;
  }

  const personas = getActivePersonas();
  const activeP = personas.find(p => p.id === chamberState.interviewActivePersonaId) || personas[0];
  if (!activeP) return;

  const pId = activeP.id;
  if (!chamberState.interviewHistory[pId]) {
    chamberState.interviewHistory[pId] = [];
  }

  // 1) 관리자 질문 즉시 UI 반영
  const nowTime = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  chamberState.interviewHistory[pId].push({
    sender: 'manager',
    text: questionText,
    time: nowTime
  });
  if (inputEl) inputEl.value = '';
  renderInterviewConsole();

  // 2) 로딩 스피너 카드 임시 삽입
  const chatFeed = $('#interviewChatFeed');
  const typingId = `typing_${Date.now()}`;
  if (chatFeed) {
    const typingEl = document.createElement('div');
    typingEl.id = typingId;
    typingEl.style.cssText = 'align-self: flex-start; max-width: 80%; display: flex; align-items: center; gap: 8px; background: #fff; padding: 8px 12px; border-radius: 12px; border: 1px solid #cbd5e1; font-size: 12px; color: #64748b;';
    typingEl.innerHTML = `${activeP.avatar || '👤'} <b>${esc(activeP.name)}</b> 님이 프롬프트를 바탕으로 답변을 작성하고 있습니다... ⏳`;
    chatFeed.appendChild(typingEl);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  const sendBtn = $('#interviewSendBtn');
  if (sendBtn) sendBtn.disabled = true;

  try {
    const currentPlan = chamberState.planningData || {};
    const payload = {
      persona: activeP,
      question: questionText,
      history: chamberState.interviewHistory[pId] || [],
      topic: currentPlan.goal || state.data?.project?.name || '',
      target: currentPlan.target_audience || '',
      model: state.health?.models?.[0] || ''
    };

    const res = await post(`/api/projects/${state.p}/planning/interview/chat`, payload);
    const r = res.result || {};

    // 임시 로딩 제거
    const typ = $(`#${typingId}`);
    if (typ) typ.remove();

    // 페르소나 상태 업데이트
    if (r.barrier_score) activeP.barrier_score = r.barrier_score;
    if (r.sentiment) activeP.sentiment = r.sentiment;

    // 답변 히스토리에 보존
    chamberState.interviewHistory[pId].push({
      sender: 'user',
      text: r.answer || '답변을 생성하지 못했습니다.',
      sentiment: r.sentiment || activeP.sentiment,
      barrier_score: r.barrier_score ?? activeP.barrier_score,
      persona_name: activeP.name,
      persona_code: activeP.code,
      time: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });

    renderInterviewConsole();
    // 하단 요약 카드도 갱신
    renderSyntheticCards(personas);
  } catch (err) {
    alert(err.message || '인터뷰 질의 실패');
    const typ = $(`#${typingId}`);
    if (typ) typ.remove();
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

function renderSyntheticCards(users) {
  const grid = $('#syntheticCardGrid');
  if (!grid || !users) return;
  grid.innerHTML = users.map(u => {
    const score = u.barrier_score ?? 3.5;
    const hurdleColor = score >= 4 ? '#ef4444' : score >= 3 ? '#f59e0b' : '#10b981';
    const code = u.code || 'U';
    return `
      <div class="card" style="padding: 12px; background: #fff; border-radius: 8px; border: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span class="badge" style="background: #1e1b4b; color: #c7d2fe; font-weight: 800; font-size: 10px; padding: 2px 6px;">${esc(code)}</span>
            <div style="font-weight: 700; font-size: 13px; color: var(--navy);">
              ${u.avatar || '👤'} ${esc(u.name)}
            </div>
          </div>
          <span class="badge" style="background: ${hurdleColor}15; color: ${hurdleColor}; font-weight: 700; font-size: 11px;">
            지원 장벽 ${score} / 5.0
          </span>
        </div>

        <div style="display: flex; flex-direction: column; gap: 4px; font-size: 11px;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span class="badge" style="font-size: 10px; background: #f1f5f9; color: #475569;">${esc(u.tag)}</span>
            <span style="color: var(--muted); font-size: 10.5px;">${esc(u.sentiment)}</span>
          </div>
          ${u.psychometrics ? `
            <div style="font-size: 10px; color: #6366f1; background: #eef2ff; padding: 2px 6px; border-radius: 4px; display: inline-block;">
              🧬 <b>OCEAN 심리:</b> ${esc(u.psychometrics)}
            </div>
          ` : ''}
        </div>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px;">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;">
            <span style="font-size: 11.5px; font-weight: 800; color: #1e1b4b; display: flex; align-items: center; gap: 4px;">
              🏢 <b>집중 추진 사업:</b> ${esc(u.business_item || u.tag || '미지정 사업')}
            </span>
            ${u.biz_stage ? `<span class="badge" style="background: #ecfdf5; color: #047857; font-size: 9.5px; font-weight: 700;">🚀 ${esc(u.biz_stage)}</span>` : ''}
          </div>
          ${u.product_detail ? `
            <div style="font-size: 11px; color: #334155; line-height: 1.4;">
              <b>솔루션 상세:</b> ${esc(u.product_detail)}
            </div>
          ` : ''}
          ${u.founder_profile ? `
            <div style="font-size: 10px; color: #64748b;">
              👥 <b>팀 현황:</b> ${esc(u.founder_profile)}
            </div>
          ` : ''}
        </div>

        <div style="background: #fdfbf7; border-left: 3px solid #f59e0b; padding: 8px 10px; font-style: italic; font-size: 12px; color: #1e293b; border-radius: 4px; line-height: 1.45; border-top: 1px solid #fef3c7; border-bottom: 1px solid #fef3c7; border-right: 1px solid #fef3c7;">
          "${esc(u.quote || '')}"
        </div>

        <div style="background: #eff6ff; padding: 6px 8px; border-radius: 4px; font-size: 11px; color: #1e40af; border: 1px dashed #93c5fd;">
          <b>💡 정책 제언:</b> ${esc(u.suggestion || '')}
        </div>
      </div>
    `;
  }).join('');
}

// ----------------------------------------------------
// 어피니티 다이어그램 뷰 모드 및 필터링 제어
// ----------------------------------------------------
function setAffinityViewMode(mode) {
  chamberState.affinityViewMode = mode;
  const modes = ['board', 'grid', 'wall'];
  modes.forEach(m => {
    const cap = m.charAt(0).toUpperCase() + m.slice(1);
    const btn = $(`#affMode${cap}Btn`);
    if (!btn) return;
    const active = mode === m;
    btn.style.fontWeight = active ? '700' : '500';
    btn.style.color = active ? 'var(--navy)' : '#64748b';
    btn.style.background = active ? '#fff' : 'transparent';
    btn.style.border = active ? '1px solid #cbd5e1' : 'none';
  });
  if (chamberState.serviceDesignData) {
    renderAffinitySection(chamberState.serviceDesignData.affinity_clusters || []);
  }
}

function setAffinityFilter(filterKey) {
  chamberState.affinityFilter = filterKey;
  document.querySelectorAll('.aff-filter-btn').forEach(btn => {
    const active = btn.dataset.filter === filterKey;
    btn.style.background = active ? 'var(--navy)' : '#fff';
    btn.style.color = active ? '#fff' : '#475569';
  });
  if (chamberState.serviceDesignData) {
    renderAffinitySection(chamberState.serviceDesignData.affinity_clusters || []);
  }
}

// ----------------------------------------------------
// 1. 사업기획 멀티 에이전트 심의 토론 (N-라운드, 속개, 담당자 개입)
// ----------------------------------------------------

async function renderDialogueCards(messages, feedContainer, startIndex = 0, animate = true) {
  let lastRound = 0;
  // 기존 피드에 렌더링된 마지막 라운드 번호 추적
  feedContainer.querySelectorAll('[data-round-num]').forEach(el => {
    const r = parseInt(el.getAttribute('data-round-num'), 10);
    if (r > lastRound) lastRound = r;
  });

  for (let i = startIndex; i < messages.length; i++) {
    const d = messages[i];
    const isUser = d.role.includes('담당자') || d.role.includes('사용자');

    if (d.round !== lastRound) {
      lastRound = d.round;
      const rh = document.createElement('div');
      rh.setAttribute('data-round-num', lastRound);
      rh.style.cssText = isUser
        ? 'padding: 6px 10px; font-weight: 700; font-size: 11.5px; color: #fff; background: #312e81; border-radius: 4px; margin: 8px 0 4px 0; border-left: 4px solid #a5b4fc;'
        : 'padding: 6px 10px; font-weight: 700; font-size: 11px; color: var(--navy); background: #e2e8f0; border-radius: 4px; margin: 8px 0 4px 0; border-left: 3px solid var(--navy);';
      rh.textContent = isUser ? `💬 [담당자 직접 개입 라운드 ${lastRound}] 실무 의견 제시 및 추가 토론` : (chamberRoundTitles[lastRound] || `[심의 라운드 ${lastRound}]`);
      feedContainer.appendChild(rh);
    }

    const card = document.createElement('div');
    if (isUser) {
      card.style.cssText = `background: #1e1b4b; color: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid #818cf8; margin-bottom: 4px; ${animate ? 'animation: fadeIn 0.25s ease;' : ''}`;
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="font-weight: 700; font-size: 12px; color: #a5b4fc;">👤 ${esc(d.role)}</span>
            <span class="badge" style="background: rgba(255,255,255,0.2); color: #fff; font-size: 9.5px;">총괄 지시</span>
          </div>
          <span class="badge" style="font-size: 10px; background: rgba(255,255,255,0.15); color: #fff;">Round ${d.round}</span>
        </div>
        <div style="font-size: 12px; line-height: 1.55; color: #f8fafc;">${esc(d.message)}</div>
      `;
    } else {
      const isStrat = d.role.includes('전략');
      const isBudg = d.role.includes('예산');
      const color = isStrat ? 'var(--teal)' : isBudg ? '#eab308' : '#6366f1';
      card.style.cssText = `background: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid ${color}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; margin-bottom: 4px; ${animate ? 'animation: fadeIn 0.25s ease;' : ''}`;
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="font-weight: 700; font-size: 12px; color: var(--navy);">${d.avatar} ${esc(d.role)}</span>
            ${chamberActionBadges[d.round] || ''}
          </div>
          <span class="badge" style="font-size: 10px;">Round ${d.round}</span>
        </div>
        <div style="font-size: 12px; line-height: 1.55; color: #1e293b;">${esc(d.message)}</div>
      `;
    }

    feedContainer.appendChild(card);
    feedContainer.scrollTop = feedContainer.scrollHeight;
    if (animate) {
      await new Promise(r => setTimeout(r, 160));
    }
  }
}

function updatePlanSummaryCard(dp) {
  if (!dp) return;
  const form = $('#planningMainForm');
  const sumCard = $('#planSummaryCard');
  const sumContent = $('#planSummaryContent');
  if (sumCard && sumContent) {
    sumCard.style.display = 'block';
    sumContent.innerHTML = `
      <div><b>• 목표:</b> ${esc(dp.goal)}</div>
      <div><b>• 대상:</b> ${esc(dp.target_audience)} (${esc(dp.target_count)})</div>
      <div><b>• 예산:</b> ${esc(dp.total_budget)}</div>
      <div><b>• 일정:</b> ${esc(dp.schedule)}</div>
    `;

    $('#applyDraftToFormBtn').onclick = () => {
      if (!form) return;
      if (dp.goal) form.querySelector('[name="goal"]').value = dp.goal;
      if (dp.target_audience) form.querySelector('[name="target_audience"]').value = dp.target_audience;
      if (dp.target_count) form.querySelector('[name="target_count"]').value = dp.target_count;
      if (dp.total_budget) form.querySelector('[name="total_budget"]').value = dp.total_budget;
      if (dp.schedule) form.querySelector('[name="schedule"]').value = dp.schedule;
      toast('합의 기획안이 입력 폼에 반영되었습니다!');
    };
  }
}

async function runBrainstormChamber() {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }
  const form = $('#planningMainForm');
  if (!form) return;
  const fd = new FormData(form);
  const selectedRounds = parseInt($('#chamberRoundsSelect')?.value || '3', 10);

  // 선택된 참고 문서 ID 수집
  const selectedDocIds = [];
  document.querySelectorAll('.chamber-ref-doc-cb:checked').forEach(cb => {
    if (cb.value) selectedDocIds.push(cb.value);
  });
  chamberState.referenceDocIds = selectedDocIds;

  const rawTopic = fd.get('goal')?.trim() || state.data?.project?.name || '사업 기획 안건';
  const payload = {
    topic: rawTopic.slice(0, 1000),
    target: (fd.get('target_audience')?.trim() || '').slice(0, 500),
    budget: (fd.get('total_budget')?.trim() || '').slice(0, 300),
    rounds: selectedRounds,
    reference_doc_ids: selectedDocIds
  };

  const btn = $('#startBrainstormActionBtn');
  btn.disabled = true;
  btn.textContent = `3인 에이전트 ${selectedRounds}R 심의 진행 중...`;

  const feed = $('#chamberDialogueFeed');
  if (feed) {
    feed.innerHTML = `
      <div style="background: #1e1b4b; color: #fff; padding: 10px 14px; border-radius: 6px; font-size: 11.5px; line-height: 1.5; margin-bottom: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <strong style="color: #a5b4fc; font-size: 12px;">⚖️ 3인 전문 에이전트 ${selectedRounds}R 심의 토론 개시</strong>
          <span class="badge" style="background: rgba(255,255,255,0.2); color: #fff; font-size: 10px;">목표 ${selectedRounds}라운드 교차 검증</span>
        </div>
        <div style="font-size: 11px; opacity: 0.92;">
          ${selectedDocIds.length > 0 ? `• <b style="color:#fde047;">📌 참고 문서 ${selectedDocIds.length}건 연계:</b> 에이전트들이 공고/지침 조항을 직접 인용([참고: 문서명])하며 검증합니다.<br>` : ''}
          • <b>1R [입론 및 맹점 폭로]:</b> 각 페르소나 가치관에 입각한 초기 제안 및 현실성·변별력 공격<br>
          • <b>2R [교차 반론 & 조건부 대안]:</b> 상대방 비판에 대한 논리적 반박 및 타협 가능한 안전장치 역제안<br>
          • <b>3R [조건부 수용 & 1차 의결]:</b> 상호 보완장치를 결합한 만장일치 공식 사업기획안 의결<br>
          ${selectedRounds >= 5 ? '• <b>4~5R [환수 및 가점 쿼터 심화 공방]:</b> 고의 부정 환수 기준 및 로컬/재창업 20% 쿼터제<br>' : ''}
          ${selectedRounds >= 7 ? '• <b>6~7R [사후관리 및 전원 서명 의결]:</b> 공공조달 사후 마일스톤 및 3인 최종 만장일치 서명 선포<br>' : ''}
        </div>
      </div>
      <div id="chamberLiveIndicator" style="display: flex; align-items: center; gap: 8px; padding: 12px; background: #eef2ff; border: 1px dashed #6366f1; border-radius: 6px; font-size: 12px; color: #3730a3;">
        <span style="font-size: 14px;">💬</span>
        <span id="chamberLiveStatusText">🎯 [1R 입론 분석] 전략기획관이 사업 추진 체계를 상정 중입니다...</span>
      </div>
    `;
    feed.scrollTop = feed.scrollHeight;
  }

  const statusSteps = [
    '🎯 [1R 입론 분석] 전략기획관이 사업 추진 체계와 타깃 선발안을 상정 중입니다...',
    '💰 [1R 교차 반론] 예산심의관이 세금 낭비 및 중도포기 맹점을 지적하고 있습니다...',
    '⚖️ [1R 변별력 비판] 평가지표설계관이 서류 헌터 착시와 정량 변별력 한계를 폭로 중입니다...',
    '⚡ [2R 사다리 공방] 전략기획관이 2단계 사다리형 절충안으로 역제안하고 있습니다...',
    '💳 [2R 바우처 합의] 예산심의관이 지정 바우처 카드 및 자부담금 조건을 심의 중입니다...',
    '🤝 [3R 종합 의결] 3인 에이전트가 완결된 정책 타협안을 조율하고 있습니다...',
    '⚖️ [심화 공방 & 지침 대조] 참고 문서 규정 및 로컬 쿼터제 안전장치를 심의하고 있습니다...',
    '📜 [최종 합의 의결] 3인이 최종 만장일치 서명 의결안을 확정하고 있습니다...'
  ];
  let stepIdx = 0;
  let elapsedSec = 0;
  const statusTimer = setInterval(() => {
    elapsedSec++;
    const el = $('#chamberLiveStatusText');
    if (el) {
      if (stepIdx < statusSteps.length && elapsedSec % 3 === 0) {
        stepIdx++;
      }
      const curText = statusSteps[Math.min(stepIdx, statusSteps.length - 1)];
      el.textContent = `${curText} (⏱️ ${elapsedSec}초)`;
    }
  }, 1000);

  try {
    const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
    clearInterval(statusTimer);
    chamberState.brainstormDialogue = res.dialogue || [];
    chamberState.draftPlan = res.draft_plan || null;

    // 브라우저 로컬스토리지에도 이중 백업 보존
    if (state.p) {
      try {
        localStorage.setItem(`ventureops_dialogue_${state.p}`, JSON.stringify(res.dialogue || []));
        if (res.draft_plan) localStorage.setItem(`ventureops_draft_plan_${state.p}`, JSON.stringify(res.draft_plan));
        localStorage.setItem(`ventureops_ref_docs_${state.p}`, JSON.stringify(selectedDocIds));
      } catch (e) {}
    }

    const liveInd = $('#chamberLiveIndicator');
    if (liveInd) liveInd.remove();

    await renderDialogueCards(chamberState.brainstormDialogue, feed, 0);
    updatePlanSummaryCard(res.draft_plan);
    if (res.custom_personas && res.custom_personas.length > 0) {
      chamberState.customPersonas = res.custom_personas;
      chamberState.interviewActivePersonaId = res.custom_personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(res.custom_personas);
      renderSyntheticLinkageBanner();
      renderInterviewPromptChips();
    }
    toast(`총 ${res.rounds_completed || selectedRounds}라운드 멀티 에이전트 심의가 완료되었습니다. (2단계 타깃 페르소나 자동 연계)`);
  } catch (err) {
    clearInterval(statusTimer);
    alert(err.message || '토론 진행 실패');
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 멀티 에이전트 심의 토론 개시';
  }
}

/**
 * 현 시점 즉시 조기 종료 및 기획안 합의 의결 (단축)
 */
async function earlyStopChamber() {
  if (!chamberState.brainstormDialogue || chamberState.brainstormDialogue.length === 0) {
    alert('먼저 좌측의 [멀티 에이전트 심의 토론 개시]를 눌러 토론을 진행해 주세요.');
    return;
  }
  if (!confirm('불필요한 논쟁을 멈추고, 현 시점까지의 논의를 바탕으로 기획안 합의를 조기 의결(승인)하시겠습니까?')) {
    return;
  }

  const form = $('#planningMainForm');
  const fd = form ? new FormData(form) : null;
  const btn = $('#btnEarlyStopChamber');
  btn.disabled = true;
  btn.textContent = '조기 의결 처리 중...';

  const feed = $('#chamberDialogueFeed');
  const startIdx = chamberState.brainstormDialogue.length;

  const selectedDocIds = [];
  document.querySelectorAll('.chamber-ref-doc-cb:checked').forEach(cb => {
    if (cb.value) selectedDocIds.push(cb.value);
  });
  if (selectedDocIds.length > 0) chamberState.referenceDocIds = selectedDocIds;

  const payload = {
    topic: fd?.get('goal')?.trim() || state.data?.project?.name || '',
    target: fd?.get('target_audience')?.trim() || '',
    budget: fd?.get('total_budget')?.trim() || '',
    existing_messages: chamberState.brainstormDialogue,
    early_stop: true,
    reference_doc_ids: chamberState.referenceDocIds || []
  };

  try {
    const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
    const newDialogue = res.dialogue || [];
    chamberState.brainstormDialogue = newDialogue;
    chamberState.draftPlan = res.draft_plan || chamberState.draftPlan;

    if (state.p) {
      try {
        localStorage.setItem(`ventureops_dialogue_${state.p}`, JSON.stringify(newDialogue));
        if (res.draft_plan) localStorage.setItem(`ventureops_draft_plan_${state.p}`, JSON.stringify(res.draft_plan));
      } catch (e) {}
    }

    await renderDialogueCards(newDialogue, feed, startIdx);
    updatePlanSummaryCard(res.draft_plan);
    if (res.custom_personas && res.custom_personas.length > 0) {
      chamberState.customPersonas = res.custom_personas;
      chamberState.interviewActivePersonaId = res.custom_personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(res.custom_personas);
      renderSyntheticLinkageBanner();
      renderInterviewPromptChips();
    }
    toast('🛑 현 시점 기획안 조기 합의 의결이 완료되었습니다! (2단계 지원자 페르소나 자동 동기화)');
  } catch (err) {
    alert(err.message || '조기 종료 처리 실패');
  } finally {
    btn.disabled = false;
    btn.textContent = '🛑 즉시 조기 종료 및 의결 (단축)';
  }
}

/**
 * 다음 심화 라운드 속개 / 연장 (+1R or +2R)
 */
async function continueNextRoundChamber(extensionRounds = 1) {
  if (!chamberState.brainstormDialogue || chamberState.brainstormDialogue.length === 0) {
    alert('먼저 좌측의 [멀티 에이전트 심의 토론 개시]를 눌러 1차 토론을 진행해 주세요.');
    return;
  }

  const form = $('#planningMainForm');
  const fd = form ? new FormData(form) : null;
  const btn = extensionRounds === 2 ? $('#btnNextTwoRoundsContinue') : $('#btnNextRoundContinue');
  
  let elapsedSec = 0;
  let extTimer = null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = extensionRounds === 2 ? '+2R 심화 진행 중... (⏱️ 0초)' : '+1R 속개 진행 중... (⏱️ 0초)';
    extTimer = setInterval(() => {
      elapsedSec++;
      if (btn) {
        btn.textContent = extensionRounds === 2 ? `+2R 심화 진행 중... (⏱️ ${elapsedSec}초)` : `+1R 속개 진행 중... (⏱️ ${elapsedSec}초)`;
      }
    }, 1000);
  }

  const feed = $('#chamberDialogueFeed');
  const startIdx = chamberState.brainstormDialogue.length;

  const selectedDocIds = [];
  document.querySelectorAll('.chamber-ref-doc-cb:checked').forEach(cb => {
    if (cb.value) selectedDocIds.push(cb.value);
  });
  if (selectedDocIds.length > 0) chamberState.referenceDocIds = selectedDocIds;

  const modelVal = fd?.get('model') || (state.data?.models && state.data.models[0]) || '';
  const payload = {
    topic: fd?.get('goal')?.trim() || state.data?.project?.name || '',
    target: fd?.get('target_audience')?.trim() || '',
    budget: fd?.get('total_budget')?.trim() || '',
    model: modelVal,
    existing_messages: chamberState.brainstormDialogue,
    extension_rounds: extensionRounds,
    reference_doc_ids: chamberState.referenceDocIds || []
  };

  try {
    const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
    if (extTimer) clearInterval(extTimer);
    const newDialogue = res.dialogue || [];
    chamberState.brainstormDialogue = newDialogue;
    chamberState.draftPlan = res.draft_plan || chamberState.draftPlan;

    if (state.p) {
      try {
        localStorage.setItem(`ventureops_dialogue_${state.p}`, JSON.stringify(newDialogue));
        if (res.draft_plan) localStorage.setItem(`ventureops_draft_plan_${state.p}`, JSON.stringify(res.draft_plan));
      } catch (e) {}
    }

    await renderDialogueCards(newDialogue, feed, startIdx);
    updatePlanSummaryCard(res.draft_plan);
    if (res.custom_personas && res.custom_personas.length > 0) {
      chamberState.customPersonas = res.custom_personas;
      chamberState.interviewActivePersonaId = res.custom_personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(res.custom_personas);
      renderSyntheticLinkageBanner();
      renderInterviewPromptChips();
    }
    toast(`추가 심화 라운드(${res.rounds_completed}R) 토론이 이어졌습니다. (2단계 지원자 페르소나 자동 동기화)`);
  } catch (err) {
    if (extTimer) clearInterval(extTimer);
    alert(err.message || '추가 라운드 진행 실패');
  } finally {
    if (extTimer) clearInterval(extTimer);
    if (btn) {
      btn.disabled = false;
      btn.textContent = extensionRounds === 2 ? '⏩ +2R 연속 심화 (연장)' : '⚡ +1R 속개';
    }
  }
}

/**
 * 사업 총괄 담당자(사용자) 직접 의견 제시 및 추가 토론 지시
 */
async function sendInterjectionChamber(e) {
  e.preventDefault();
  const input = $('#chamberInterjectionInput');
  const text = input?.value?.trim();
  if (!text) {
    alert('담당자 의견 또는 토론 지시사항을 입력해 주세요.');
    return;
  }

  if (!chamberState.brainstormDialogue || chamberState.brainstormDialogue.length === 0) {
    alert('먼저 상단의 [멀티 에이전트 심의 토론 개시]를 진행한 뒤 의견을 개입해 주세요.');
    return;
  }

  const form = $('#planningMainForm');
  const fd = form ? new FormData(form) : null;
  const btn = $('#btnSendInterjection');
  btn.disabled = true;
  
  let elapsedSec = 0;
  btn.textContent = '반영 지시 중... (⏱️ 0초)';
  const timer = setInterval(() => {
    elapsedSec++;
    if (btn) btn.textContent = `반영 지시 중... (⏱️ ${elapsedSec}초)`;
  }, 1000);

  const feed = $('#chamberDialogueFeed');
  const startIdx = chamberState.brainstormDialogue.length;

  const selectedDocIds = [];
  document.querySelectorAll('.chamber-ref-doc-cb:checked').forEach(cb => {
    if (cb.value) selectedDocIds.push(cb.value);
  });
  if (selectedDocIds.length > 0) chamberState.referenceDocIds = selectedDocIds;

  const rawTopic = fd?.get('goal')?.trim() || state.data?.project?.name || '사업 기획 안건';
  const modelVal = fd?.get('model') || (state.data?.models && state.data.models[0]) || '';
  const payload = {
    topic: rawTopic.slice(0, 1000),
    target: (fd?.get('target_audience')?.trim() || '').slice(0, 500),
    budget: (fd?.get('total_budget')?.trim() || '').slice(0, 300),
    model: modelVal,
    existing_messages: chamberState.brainstormDialogue || [],
    interjection: text,
    reference_doc_ids: chamberState.referenceDocIds || []
  };

  try {
    const res = await post(`/api/projects/${state.p}/planning/brainstorm`, payload);
    clearInterval(timer);
    const newDialogue = res.dialogue || [];
    chamberState.brainstormDialogue = newDialogue;
    chamberState.draftPlan = res.draft_plan || chamberState.draftPlan;

    if (state.p) {
      try {
        localStorage.setItem(`ventureops_dialogue_${state.p}`, JSON.stringify(newDialogue));
        if (res.draft_plan) localStorage.setItem(`ventureops_draft_plan_${state.p}`, JSON.stringify(res.draft_plan));
      } catch (e) {}
    }

    await renderDialogueCards(newDialogue, feed, startIdx);
    updatePlanSummaryCard(res.draft_plan);
    if (res.custom_personas && res.custom_personas.length > 0) {
      chamberState.customPersonas = res.custom_personas;
      chamberState.interviewActivePersonaId = res.custom_personas[0]?.id;
      renderPersonaConfigList();
      renderInterviewConsole();
      renderSyntheticCards(res.custom_personas);
      renderSyntheticLinkageBanner();
      renderInterviewPromptChips();
    }
    input.value = '';
    toast('담당자 개입 의견이 반영되어 3인 에이전트의 즉각 반박 및 수정 합의안이 도출되었습니다! (2단계 페르소나 갱신 완료)');
  } catch (err) {
    clearInterval(timer);
    alert(err.message || '담당자 개입 토론 실패');
  } finally {
    clearInterval(timer);
    btn.disabled = false;
    btn.textContent = '💬 의견 반영 지시';
  }
}

// ----------------------------------------------------
// 2. 합성사용자 FGI 및 서비스디자인 실행
// ----------------------------------------------------
async function runSyntheticFgi() {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }
  const btn = $('#runSyntheticFgiBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'FGI 패널 심층인터뷰 진행 중...';
  }

  const currentPlan = chamberState.planningData || {};
  const payload = {
    topic: currentPlan.goal || state.data?.project?.name || '',
    target: currentPlan.target_audience || '만 39세 이하 청년 창업팀',
    budget: currentPlan.total_budget || '5억원',
    custom_personas: chamberState.customPersonas || []
  };

  try {
    const res = await post(`/api/projects/${state.p}/planning/service-design`, payload);
    chamberState.serviceDesignData = res;
    if (res.synthetic_users) {
      chamberState.customPersonas = res.synthetic_users;
      if (!chamberState.interviewActivePersonaId) {
        chamberState.interviewActivePersonaId = res.synthetic_users[0]?.id;
      }
    }
    renderServiceDesignContent(res);
    renderInterviewConsole();
    toast('합성사용자 심층인터뷰(FGI) 및 어피니티 다이어그램 분석 완료!');
  } catch (err) {
    alert(err.message || 'FGI 분석 실패');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ 합성사용자 FGI & 어피니티 분석 가동';
    }
  }
}

function renderServiceDesignContent(res) {
  // 1) 합성사용자 FGI 카드 렌더링
  if (res.synthetic_users) {
    renderSyntheticCards(res.synthetic_users);
  }
  // 2) 1:1 대화형 심층 인터뷰 콘솔 동기화
  renderInterviewConsole();
  // 3) 대규모 어피니티 다이어그램 렌더링 (가로형 화이트보드 캔버스 / 다단 그리드 / 벽면 모자이크)
  renderAffinitySection(res.affinity_clusters || []);
}

// KJ Method 스타일 포스트잇 뷰어 렌더링
function renderAffinitySection(clusters) {
  const affArea = $('#affinityClusterArea');
  if (!affArea) return;

  const filter = chamberState.affinityFilter || 'all';
  const mode = chamberState.affinityViewMode || 'board';
  const meta = chamberState.serviceDesignData?.workshop_meta || {
    title: '서비스디자인 Co-Design 워크숍 (합성 FGI 패널 4인 × 다학제 심의관 5인)',
    facilitator: 'Lead Service Design Facilitator',
    methodology: '상향식 친화도 수렴 기법 (KJ Method Cross-Clustering)'
  };

  // 워크숍 메타 헤더 HTML
  const workshopMetaBanner = `
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color: #f8fafc; padding: 10px 14px; border-radius: 8px; margin-bottom: 14px; border: 1px solid #334155; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
      <div style="display: flex; align-items: center; gap: 8px;">
        <span style="font-size: 16px;">🧭</span>
        <div>
          <strong style="font-size: 12.5px; color: #7ef5d4;">${esc(meta.title || 'Co-Design 워크숍')}</strong>
          <div style="font-size: 11px; color: #cbd5e1; margin-top: 1px;">
            <b>주관:</b> ${esc(meta.facilitator || 'Lead Facilitator')} · <b>수렴 방법:</b> ${esc(meta.methodology || 'KJ Method Cross-Clustering')}
          </div>
        </div>
      </div>
      <div style="display: flex; gap: 6px; align-items: center;">
        <span class="badge" style="background: rgba(126,245,212,0.15); color: #7ef5d4; border: 1px solid rgba(126,245,212,0.3); font-size: 11px;">
          👥 다학제 참여자 전원 교차 배치
        </span>
      </div>
    </div>
  `;

  // 카드 필터링 함수
  function matchFilter(card) {
    if (filter === 'all') return true;
    const code = (card.code || '').toUpperCase();
    if (filter === 'user') return code.startsWith('U');
    if (filter === 'agent') return code.startsWith('S') || code.startsWith('B') || code.startsWith('E');
    if (filter === 'field') return code.startsWith('M') || code.startsWith('O') || code.startsWith('V') || code.startsWith('F');
    return true;
  }

  // 전체 카드 수 집계
  let totalCardsCount = 0;
  clusters.forEach(c => { totalCardsCount += (c.cards || []).length; });
  const totalBadge = $('#affinityTotalBadge');
  if (totalBadge) totalBadge.textContent = `총 ${totalCardsCount}장 관찰 메모지 집적`;

  if (mode === 'wall') {
    // 1) 전체 벽면 모자이크 뷰: 모든 포스트잇이 하나의 큰 벽면에 빽빽하게 배치
    let allCards = [];
    clusters.forEach(c => {
      (c.cards || []).forEach(card => {
        if (matchFilter(card)) {
          allCards.push({ ...card, clusterTheme: c.theme, clusterBorder: c.border_color });
        }
      });
    });

    affArea.innerHTML = `
      ${workshopMetaBanner}
      <div style="background: #f1f5f9; padding: 14px; border-radius: 8px; border: 1px solid #cbd5e1; box-shadow: inset 0 2px 4px rgba(0,0,0,0.04);">
        <div style="font-size: 11.5px; color: #475569; margin-bottom: 12px; font-weight: 600;">
          🧱 KJ Method 전면 뷰: 수집된 원시 포스트잇 VoC ${allCards.length}장이 전면에 배치되어 상향식 수렴을 준비합니다.
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px;">
          ${allCards.map((card, idx) => renderSingleStickyNote(card, idx)).join('')}
        </div>
      </div>
    `;
    return;
  }

  if (mode === 'grid') {
    // 2) 바둑판 다단 그리드 뷰: 2~3열 격자 배치로 세로 스크롤을 대폭 단축
    affArea.innerHTML = `
      ${workshopMetaBanner}
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px;">
        ${clusters.map((c, cIdx) => {
          const visibleCards = (c.cards || []).filter(matchFilter);
          return `
            <div style="background: #fafaf9; border: 1px solid ${c.border_color || '#cbd5e1'}; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; box-shadow: 0 1px 3px rgba(0,0,0,0.03);">
              <div style="background: ${c.border_color || '#0d9488'}; color: #ffffff; padding: 8px 10px; border-radius: 6px; box-shadow: 1px 2px 4px rgba(0,0,0,0.1);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                  <span style="font-size: 9.5px; opacity: 0.9; font-weight: 700; letter-spacing: 0.3px;">🎯 KJ 핵심 인사이트 테마</span>
                  <span class="badge" style="background: rgba(255,255,255,0.25); color: #fff; font-size: 9.5px; border: none; font-weight: 700;">${visibleCards.length}장</span>
                </div>
                <strong style="font-size: 12.5px; color: #ffffff; display: block; margin-top: 2px;">${esc(c.theme || '')}</strong>
                ${c.criterion ? `<div style="font-size: 10px; background: rgba(0,0,0,0.2); border-radius: 4px; padding: 2px 6px; margin-top: 4px; display: inline-block;">🔍 분류 기준: ${esc(c.criterion)}</div>` : ''}
              </div>
              <div style="font-size: 11px; color: #64748b; margin: 6px 2px 4px 2px; font-style: italic; line-height: 1.35;">
                📌 ${esc(c.summary || '')}
              </div>
              ${c.facilitator_note ? `
                <div style="font-size: 10px; color: #0284c7; background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 4px; padding: 4px 6px; margin-bottom: 8px; line-height: 1.3;">
                  🧭 <b>퍼실리테이터 조율:</b> ${esc(c.facilitator_note)}
                </div>
              ` : ''}
              <div style="display: flex; flex-direction: column; gap: 8px; max-height: 480px; overflow-y: auto; padding: 2px;">
                ${visibleCards.map((card, idx) => renderSingleStickyNote(card, idx)).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  // 3) 가로형 화이트보드 캔버스 (기본 모드): 각 클러스터가 컬럼으로 가로 나열되어 좌우 횡스크롤 탐색 (세로 스크롤 고통 해결!)
  affArea.innerHTML = `
    ${workshopMetaBanner}
    <div style="display: flex; gap: 16px; overflow-x: auto; padding-bottom: 14px; align-items: stretch; scroll-behavior: smooth;">
      ${clusters.map((c, cIdx) => {
        const visibleCards = (c.cards || []).filter(matchFilter);
        return `
          <div style="flex: 0 0 320px; max-width: 340px; background: #fafaf9; border: 1px solid ${c.border_color || '#cbd5e1'}; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
            <!-- 테마 헤더 포스트잇 -->
            <div style="background: ${c.border_color || '#0d9488'}; color: #ffffff; padding: 8px 10px; border-radius: 6px; box-shadow: 1px 2px 4px rgba(0,0,0,0.1);">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px;">
                <span style="font-size: 9.5px; opacity: 0.9; font-weight: 700; letter-spacing: 0.3px;">🎯 KJ 핵심 인사이트 테마</span>
                <span class="badge" style="background: rgba(255,255,255,0.25); color: #fff; font-size: 9.5px; border: none; font-weight: 700;">
                  ${visibleCards.length}장
                </span>
              </div>
              <strong style="font-size: 12.5px; color: #ffffff; display: block; line-height: 1.35;">${esc(c.theme || '')}</strong>
              ${c.criterion ? `<div style="font-size: 10px; background: rgba(0,0,0,0.2); border-radius: 4px; padding: 2px 6px; margin-top: 4px; display: inline-block;">🔍 분류 기준: ${esc(c.criterion)}</div>` : ''}
            </div>
            <div style="font-size: 11px; color: #64748b; margin: 6px 2px 4px 2px; font-style: italic; line-height: 1.35;">
              📌 ${esc(c.summary || '')}
            </div>
            ${c.facilitator_note ? `
              <div style="font-size: 10px; color: #0284c7; background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 4px; padding: 4px 6px; margin-bottom: 8px; line-height: 1.3;">
                🧭 <b>퍼실리테이터 조율:</b> ${esc(c.facilitator_note)}
              </div>
            ` : ''}

            <!-- 개별 관찰 원시 포스트잇 군집 -->
            <div style="display: flex; flex-direction: column; gap: 8px; overflow-y: auto; max-height: 520px; padding: 2px;">
              ${visibleCards.map((card, idx) => renderSingleStickyNote(card, idx)).join('')}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// 개별 포스트잇 렌더러 (파스텔 색상, 미세 회전각, 투표 스티커, 태그)
function renderSingleStickyNote(card, idx) {
  const rotList = ['-1.2deg', '0.8deg', '-0.6deg', '1.4deg', '-0.9deg', '0.5deg'];
  const rot = rotList[idx % rotList.length];
  const code = card.code || `U${idx + 1}`;
  const bgColor = card.color || '#fef9c3';
  const votes = card.votes || 3;
  const dots = '🔴'.repeat(Math.min(votes, 5));

  return `
    <div style="background: ${bgColor}; border: 1px solid rgba(0,0,0,0.08); padding: 9px 10px; border-radius: 3px; font-size: 11px; color: #1e293b; box-shadow: 2px 3px 6px rgba(0,0,0,0.07); transform: rotate(${rot}); transition: transform 0.15s ease, box-shadow 0.15s ease; position: relative;"
         onmouseover="this.style.transform='scale(1.04) rotate(0deg)'; this.style.zIndex='10'; this.style.boxShadow='0 6px 14px rgba(0,0,0,0.14)';"
         onmouseout="this.style.transform='rotate(${rot})'; this.style.zIndex='1'; this.style.boxShadow='2px 3px 6px rgba(0,0,0,0.07)';">
      <!-- 상단 마스킹 테이프 장식 효과 -->
      <div style="width: 40px; height: 8px; background: rgba(255,255,255,0.6); position: absolute; top: -4px; left: 50%; transform: translateX(-50%); border-radius: 1px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);"></div>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; border-bottom: 1px dashed rgba(0,0,0,0.12); padding-bottom: 3px;">
        <span style="font-weight: 800; font-size: 9.5px; color: #1e1b4b; background: rgba(0,0,0,0.06); padding: 1px 4px; border-radius: 2px;">
          #${esc(code)}
        </span>
        <span style="font-size: 9px; opacity: 0.85;" title="공감 투표 스티커 ${votes}표">
          ${dots}
        </span>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
        <span style="font-weight: 700; font-size: 10px; color: #334155;">
          ${esc(card.role || card.author || '')}
        </span>
        ${card.tag ? `<span class="badge" style="font-size: 8.5px; padding: 1px 4px; background: rgba(0,0,0,0.05); color: #475569;">#${esc(card.tag)}</span>` : ''}
      </div>

      <div style="line-height: 1.45; font-size: 11px; word-break: keep-all;">
        ${esc(card.content || '')}
      </div>
    </div>
  `;
}

// 3. 거시·미시 전략 수렴 랩 심의 실행
async function runConvergenceChamber() {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }
  const btn = $('#startConvergenceActionBtn');
  btn.disabled = true;
  btn.textContent = '거시·미시 전략 수렴 심의 진행 중...';

  const feed = $('#convergenceDialogueFeed');
  if (feed) feed.innerHTML = '';

  try {
    const payload = {
      planning: chamberState.planningData || {},
      service_design: chamberState.serviceDesignData || {}
    };
    const res = await post(`/api/projects/${state.p}/convergence`, payload);
    chamberState.convergenceDialogue = res.dialogue || [];
    chamberState.convergenceData = res;

    const roundTitles = {
      1: '🎯 [1라운드] 1단계 거시 기획(목표·예산·전사ROI) vs 2단계 미시 현장 실증(FGI VoC·데스밸리) 대조',
      2: '⚔️ [2라운드] 상호 쟁점 공방 (감사 무결성 ↔ 초기 선지급 및 행정 간소화 격돌)',
      3: '⚖️ [3라운드] 거시·미시 전략 수렴 및 정합성 의결서 최종 채택'
    };

    let curRound = 0;
    for (const d of res.dialogue) {
      if (d.round !== curRound) {
        curRound = d.round;
        const rh = document.createElement('div');
        rh.style.cssText = 'padding: 4px 8px; font-weight: 700; font-size: 11px; color: #5b21b6; background: #ede9fe; border-radius: 4px; margin: 4px 0;';
        rh.textContent = roundTitles[curRound] || `[라운드 ${curRound}]`;
        feed.appendChild(rh);
      }

      const card = document.createElement('div');
      const borderColor = d.role.includes('전략관') ? '#7c3aed' : d.role.includes('현장관') ? '#10b981' : '#f59e0b';
      card.style.cssText = `background: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid ${borderColor}; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; animation: fadeIn 0.3s ease;`;
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <span style="font-weight: 700; font-size: 12px; color: var(--navy);">${d.avatar || '🏛️'} ${esc(d.role)}</span>
          <span class="badge" style="font-size: 10px;">Round ${d.round}</span>
        </div>
        <div style="font-size: 12px; line-height: 1.55; color: #1e293b;">${esc(d.message)}</div>
      `;
      feed.appendChild(card);
      feed.scrollTop = feed.scrollHeight;
      await new Promise(r => setTimeout(r, 140));
    }

    if (res.summary) {
      const sc = $('#convergenceSummaryCard');
      const sContent = $('#convergenceSummaryContent');
      const sBadge = $('#convergenceScoreBadge');
      if (sBadge && res.summary.alignment_score) {
        sBadge.textContent = `정합도 ${res.summary.alignment_score}%`;
      }
      if (sc && sContent) {
        sc.style.display = 'block';
        const kp = res.summary.kpis || res.kpis;
        sContent.innerHTML = `
          <div style="margin-bottom: 4px;"><b>• 심의 판정:</b> <span style="color: #6b21a8; font-weight: 700;">${esc(res.summary.status || '')}</span></div>
          <div style="margin-bottom: 4px;"><b>• 거시 의결:</b> ${esc(res.summary.macro_verdict || '')}</div>
          <div style="margin-bottom: 4px;"><b>• 미시 의결:</b> ${esc(res.summary.micro_verdict || '')}</div>
          <div style="background: #fff; padding: 8px; border-radius: 4px; border: 1px dashed #7c3aed; margin-top: 6px;">
            <b>• 최종 절충 프로토콜:</b> ${esc(res.summary.compromise_protocol || '')}
          </div>
          ${kp ? `
            <div style="margin-top: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11px;">
              <div style="background: #f5f3ff; padding: 6px 8px; border-radius: 4px; border: 1px solid #ddd6fe;">
                <b style="color: #6d28d9;">🎯 1단계 거시 KPI</b><br>
                • 목표 선발: ${esc(kp.target_count || '-')}<br>
                • 총 사업 예산: ${esc(kp.total_budget || '-')}
              </div>
              <div style="background: #f0fdf4; padding: 6px 8px; border-radius: 4px; border: 1px solid #bbf7d0;">
                <b style="color: #15803d;">🔍 2단계 미시 실적 & VoC</b><br>
                • 심사 접수/승인: ${kp.total_runs ?? 0}건 중 ${kp.approved_runs ?? 0}팀 (${esc(kp.pass_rate || '-')})<br>
                • FGI 체감 장벽: ${kp.avg_barrier ?? 3.8}/5.0점
              </div>
            </div>
          ` : ''}
        `;
      }

      // 정합성 매트릭스 표 렌더링
      const matrixArea = $('#convergenceMatrixTableArea');
      if (matrixArea && res.matrix && res.matrix.length > 0) {
        matrixArea.innerHTML = `
          <table style="width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; background: #fff; border-radius: 4px; overflow: hidden; border: 1px solid #e2e8f0;">
            <thead>
              <tr style="background: #f1f5f9; text-align: left; color: #475569;">
                <th style="padding: 6px 8px; border: 1px solid #e2e8f0;">핵심 영역</th>
                <th style="padding: 6px 8px; border: 1px solid #e2e8f0;">거시 전략 요구</th>
                <th style="padding: 6px 8px; border: 1px solid #e2e8f0;">미시 현장 제약</th>
                <th style="padding: 6px 8px; border: 1px solid #e2e8f0; background: #ede9fe; color: #5b21b6;">수렴 절충 합의안</th>
                <th style="padding: 6px 8px; border: 1px solid #e2e8f0; text-align: center;">상태</th>
              </tr>
            </thead>
            <tbody>
              ${res.matrix.map(m => `
                <tr>
                  <td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 700; color: #1e1b4b;">${esc(m.domain)}</td>
                  <td style="padding: 6px 8px; border: 1px solid #e2e8f0; color: #475569;">${esc(m.macro)}</td>
                  <td style="padding: 6px 8px; border: 1px solid #e2e8f0; color: #475569;">${esc(m.micro)}</td>
                  <td style="padding: 6px 8px; border: 1px solid #e2e8f0; font-weight: 600; color: #6b21a8; background: #faf5ff;">${esc(m.resolution)}</td>
                  <td style="padding: 6px 8px; border: 1px solid #e2e8f0; text-align: center;"><span class="badge" style="background: #10b98115; color: #10b981; font-size: 10px; font-weight: 700;">${esc(m.status)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    }
    toast('거시·미시 전략 수렴 심의가 성공적으로 완료되었습니다.');
  } catch (err) {
    alert(err.message || '전략 수렴 심의 실패');
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 거시·미시 전략 수렴 심의 개시';
  }
}

// 4. 사후 결과보고 성과 분석 멀티 에이전트 회의 실행
async function runSettlementChamber() {
  if (!state.p) {
    alert('먼저 좌측 상단에서 사업을 선택하거나 새로 생성해 주세요.');
    return;
  }
  const btn = $('#startSettlementActionBtn');
  btn.disabled = true;
  btn.textContent = '성과 분석 에이전트 회의 진행 중...';

  const feed = $('#settlementDialogueFeed');
  if (feed) feed.innerHTML = '';

  try {
    const res = await post(`/api/projects/${state.p}/settlement/analyze`, {});
    chamberState.settlementDialogue = res.dialogue || [];

    const roundTitles = {
      1: '📊 [1라운드] 사업 정량 집행 실적 집계 및 진단',
      2: '🔍 [2라운드] 부진 원인 규명 및 정책적 보완책 제언',
      3: '🤝 [3라운드] 차년도 지침 개정안 최종 합의 의결'
    };

    let curRound = 0;
    for (const d of res.dialogue) {
      if (d.round !== curRound) {
        curRound = d.round;
        const rh = document.createElement('div');
        rh.style.cssText = 'padding: 4px 8px; font-weight: 700; font-size: 11px; color: var(--navy); background: #e2e8f0; border-radius: 4px; margin: 4px 0;';
        rh.textContent = roundTitles[curRound] || `[라운드 ${curRound}]`;
        feed.appendChild(rh);
      }

      const card = document.createElement('div');
      card.style.cssText = `background: #fff; padding: 10px 12px; border-radius: 6px; border-left: 4px solid #0284c7; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; animation: fadeIn 0.3s ease;`;
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <span style="font-weight: 700; font-size: 12px; color: var(--navy);">${d.avatar || '📊'} ${esc(d.role)}</span>
          <span class="badge" style="font-size: 10px;">Round ${d.round}</span>
        </div>
        <div style="font-size: 12px; line-height: 1.55; color: #1e293b;">${esc(d.message)}</div>
      `;
      feed.appendChild(card);
      feed.scrollTop = feed.scrollHeight;
      await new Promise(r => setTimeout(r, 140));
    }

    if (res.summary) {
      const sc = $('#settlementSummaryCard');
      const sContent = $('#settlementSummaryContent');
      if (sc && sContent) {
        sc.style.display = 'block';
        sContent.innerHTML = `
          <div><b>• 총 접수 지원자:</b> ${res.summary.total_applicants}개 팀</div>
          <div><b>• 최종 승인 수료:</b> ${res.summary.approved_count}개 팀 (목표: ${esc(res.summary.target_count)})</div>
          <div><b>• 차년도 핵심 제언:</b> ${esc(res.summary.recommendation)}</div>
        `;
      }
    }
  } catch (err) {
    alert(err.message || '성과 분석 실패');
  } finally {
    btn.disabled = false;
    btn.textContent = '🚀 성과 분석 멀티 에이전트 토의 가동';
  }
}
