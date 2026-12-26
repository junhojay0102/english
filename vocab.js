/*! english · 📚 함보카 VoCat×FSRS 95% 영단어 (vocab.js)
 *  - 데이터: data/hamboka.json (클래스카드 '함보카 01' DAY 01~30 · 1,202카드)
 *  - FSRS-4.5 기반 간격 반복 스케줄러(목표 기억률 R=0.95, 시험일 역산·클램핑)
 *  - 6모드: 플래시카드 · 4지선다 · 예문 빈칸 · 받아쓰기/스펠링 · 깜빡이(+TTS) · 실전 모의시험
 *  - 📖 암기 리스트(비퀴즈): 클래스카드식 세로 스크롤 리스트 · 모두 보기/뜻 가리기/영단어 가리기 · 전체/별표(모름)/미암기 필터
 *    별표는 localStorage "hamboka.list.stars" 별도 키 — ☁ sync.js 로 기기 간 동기화(단어별 {v:1|0, t:ms} · 해제도 tombstone).
 *    리스트 조작으로는 FSRS·포카 조각·공부 시간·시청권(RSA 영수증)이 오르지 않는다.
 *  - 투바투 포카 조각: study-lab 과 같은 오리진의 localStorage "study_lab_poca_v1" 공유 (v2 스키마)
 *    정답 누적 20개마다 조각 1개(ENG_STREAK_n · 소급 보너스 ENG_RETRO_n 도 '영어' 보상으로 집계), 확률 범규40·태현25·수빈20·연준10·휴닝카이5 → 시즌 1/2 선택
 *    총 10장(시즌 1 Perfect Storm + 시즌 2 7TH YEAR), 4조각=1장, 완성 카드 중복 4개 = ✨ 스페셜 업그레이드 / 🔁 교환
 *  - 외부 도메인/CDN 없음 · 의존성 없음 · 저장은 전부 브라우저 localStorage
 */
(function (root) {
  "use strict";

  /* =====================================================================
   * 0. 유틸
   * ===================================================================== */
  const DAY = 86400000;
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function escapeReg(s) { return String(s == null ? "" : s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function shuffle(arr, rng) {
    const r = typeof rng === "function" ? rng : Math.random;
    const a = (arr || []).slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* 날짜 계산은 기기 타임존과 무관하게 항상 한국 날짜 경계(KST 00:00 · UTC+9, DST 없음)로 한다.
   * 예전에는 new Date(y, m-1, d)·setHours 로 '기기 로컬 자정'을 썼는데, UTC·해외 타임존 기기에서는
   * 시험일 경계가 몇 시간~하루 밀려서(D/N·D-DAY·시험 전 클램핑 임계값이 달라짐) 같은 상태인데도
   * 기기마다 '시험 전'과 간격 표시가 달라졌다.
   * 시험 시각(examTime)도 KST 벽시계 "HH:MM" 그대로 더한다 — examStart = 시험일 KST 00:00 + HH:MM. */
  const KST_OFFSET = 9 * 3600000;
  function kstDate(ms) { return new Date(ms + KST_OFFSET); } // getUTC* 가 곧 KST 벽시계
  function startOfDay(ms) { return Math.floor((ms + KST_OFFSET) / DAY) * DAY - KST_OFFSET; } // KST 00:00 의 UTC ms
  function parseDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return null;
    const p = s.split("-").map(Number);
    const ms = Date.UTC(p[0], p[1] - 1, p[2]) - KST_OFFSET; // 그 날짜의 KST 00:00
    const d = kstDate(ms);
    if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2]) return null;
    return ms;
  }
  /* 시험 시간 "HH:MM"(24시간, KST) — 잘못된 값·빈 값은 ""(미설정)으로 보고, 계산할 때는 00:00으로 본다.
   * 기존 progress.json·localStorage 기록에는 examTime 이 없으므로 빈 값 = 00:00 으로 100% 호환된다. */
  function validExamTime(s) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s == null ? "" : s).trim());
    return m ? m[1] + ":" + m[2] : "";
  }
  function normExamTime(s) { return validExamTime(s) || "00:00"; }
  /* 시험 시작 시각(UTC ms) — 시험일 KST 00:00 + HH:MM. examDate 가 없으면 null */
  function parseExamStart(examDateStr, examTimeStr) {
    const day = parseDateStr(examDateStr);
    if (day == null) return null;
    const t = normExamTime(examTimeStr).split(":");
    return day + Number(t[0]) * 3600000 + Number(t[1]) * 60000;
  }
  function dateStr(ms) { const d = kstDate(ms); return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()); }
  function dateTimeStr(ms) { const d = kstDate(ms); return dateStr(ms) + " " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes()); }
  function weekdayStr(ms) { return ["일", "월", "화", "수", "목", "금", "토"][kstDate(ms).getUTCDay()]; }
  function fmtDate(ms) {
    const d = kstDate(ms);
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "(" + weekdayStr(ms) + ")";
  }
  function fmtDur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ":" + pad2(s % 60);
  }
  function fmtInterval(days) {
    if (!isFinite(days) || days <= 0) return "0분";
    if (days < 1 / 24) return Math.max(1, Math.round(days * 24 * 60)) + "분";
    if (days < 1) return (days * 24).toFixed(days * 24 < 10 ? 1 : 0) + "시간";
    if (days < 10) return days.toFixed(1) + "일";
    if (days < 60) return Math.round(days) + "일";
    return (days / 30).toFixed(1) + "개월";
  }
  function levenshtein(a, b) {
    a = String(a || ""); b = String(b || "");
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  /* =====================================================================
   * 1. FSRS-4.5 스케줄러 (순수 함수)
   *    R(t,S) = (1 + FACTOR·t/S)^DECAY  (DECAY=-0.5, FACTOR=19/81 → t=S일 때 R=0.9)
   *    간격 I(S,r) = S/FACTOR · (r^(1/DECAY) - 1)  → 목표 R=0.95면 I≈0.4605·S
   * ===================================================================== */
  const FSRS = (function () {
    const W = [0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544,
      1.007, 1.9395, 0.11, 0.2938, 2.2701, 2.9898, 0.5165]; // FSRS-4.5 기본 가중치(w15·w16은 아래 보정 계수로 대체)
    const DECAY = -0.5;
    const FACTOR = 19 / 81;
    const TARGET = 0.95;
    const HARD_MULT = 0.8;   // Hard 성공 시 안정성 보정
    const EASY_BONUS = 1.3;  // Easy 성공 시 안정성 보정
    const AGAIN_DELAY_MS = 10 * 60 * 1000; // Again(모름) → 10분 뒤 재복습
    const GRADES = { AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 };

    function D0(g) { return clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10); }
    function S0(g) { return Math.max(0.1, W[g - 1]); }
    function newCard() { return { state: 0, S: 0, D: 0, reps: 0, lapses: 0, last: 0, due: 0 }; }

    function retrievability(elapsedDays, S) {
      if (!(S > 0)) return 0;
      const t = Math.max(0, Number(elapsedDays) || 0);
      return Math.pow(1 + FACTOR * t / S, DECAY);
    }
    function intervalDays(S, r) {
      if (!(S > 0)) return 0;
      const rr = clamp(typeof r === "number" ? r : TARGET, 0.5, 0.99);
      return (S / FACTOR) * (Math.pow(rr, 1 / DECAY) - 1);
    }

    /* grade(card, g, now, examStart) → 새 카드 상태(순수). examStart(시험 시작 시각 ms)가 있으면
     * 다음 복습이 시험 시작 직전으로 클램핑된다. */
    function grade(card, g, now, examStart) {
      const c = card && typeof card === "object" ? card : newCard();
      const cg = clamp(Math.round(g), 1, 4);
      const reps = (c.reps || 0) + 1;
      let S, D, lapses = c.lapses || 0, state;
      if (!c.reps || !(c.S > 0)) {
        S = S0(cg);
        D = D0(cg);
        state = cg === 1 ? 1 : 2;
      } else {
        const elapsed = Math.max(0, (now - (c.last || now)) / DAY);
        const R = retrievability(elapsed, c.S);
        const dDelta = cg === 1 ? W[6] * 2 : (cg === 4 ? -W[6] : 0); // -W6*(g-3)
        const dRaw = clamp(c.D + dDelta, 1, 10);
        D = clamp(W[7] * D0(4) + (1 - W[7]) * dRaw, 1, 10);
        if (cg === 1) {
          S = W[11] * Math.pow(D, -W[12]) * (Math.pow(c.S + 1, W[13]) - 1) * Math.exp((1 - R) * W[14]);
          S = Math.max(0.1, S);
          lapses += 1;
          state = 3;
        } else {
          let mult = 1;
          if (cg === 2) mult = HARD_MULT;
          if (cg === 4) mult = EASY_BONUS;
          S = c.S * (1 + Math.exp(W[8]) * (11 - D) * Math.pow(c.S, -W[9]) * (Math.exp((1 - R) * W[10]) - 1)) * mult;
          S = Math.max(0.1, S);
          state = 2;
        }
      }
      let due;
      if (cg === 1) {
        due = now + AGAIN_DELAY_MS;
      } else {
        /* 최소 간격 — 짧은 간격도 등급 순서(모름 10분 < 어려움 6시간 < 알음 12시간 < 쉬움 15.6시간)를 지키게.
         * 예전에는 알음·쉬움 하한이 둘 다 0.5일이라 S가 작은(방금 틀려 S=0.1) 카드에서 알음·쉬움이 똑같이
         * '12시간'으로 보였다. 쉬움 하한은 알음 하한 × EASY_BONUS 로 둬 항상 쉬움 > 알음. */
        const floor = cg === 2 ? 0.25 : (cg === 3 ? 0.5 : 0.5 * EASY_BONUS);
        const iv = Math.max(intervalDays(S, TARGET), floor);
        due = now + iv * DAY;
        if (examStart) {
          const cap = examStart - 1; // 시험 시작 시각 직전까지
          if (cap > now && due > cap) due = cap;
        }
      }
      return { state: state, S: S, D: D, reps: reps, lapses: lapses, last: now, due: due };
    }

    function previewInterval(card, g, now, examStart) {
      const n = grade(card, g, now, examStart);
      return (n.due - now) / DAY;
    }

    /* 평가 버튼 미리보기 — examStart 때문에 due 가 '시험 전'(examStart-1)으로 당겨졌는지 구조적으로 판정한다.
     * (예전 표시 코드는 (due-now)/DAY*DAY >= examStart-1-now 라는 부동소수점 동률 비교를 써서, 같은 상태라도
     *  now 의 밀리초에 따라 '시험 전'과 '8.3시간' 사이를 오갔다.)
     *  clamped=true → days = 시험 전까지 남은 실제 간격, naturalDays = 시험일 클램핑을 무시한 FSRS 원래 간격. */
    function previewInfo(card, g, now, examStart) {
      const natural = grade(card, g, now, 0);
      const actual = examStart ? grade(card, g, now, examStart) : natural;
      return {
        due: actual.due,
        days: (actual.due - now) / DAY,
        naturalDays: (natural.due - now) / DAY,
        clamped: actual.due < natural.due
      };
    }

    return {
      W: W, DECAY: DECAY, FACTOR: FACTOR, TARGET: TARGET, DAY: DAY,
      HARD_MULT: HARD_MULT, EASY_BONUS: EASY_BONUS, AGAIN_DELAY_MS: AGAIN_DELAY_MS, GRADES: GRADES,
      D0: D0, S0: S0, newCard: newCard, retrievability: retrievability, intervalDays: intervalDays,
      grade: grade, previewInterval: previewInterval, previewInfo: previewInfo
    };
  })();

  /* =====================================================================
   * 2. Plan — 시험일 역산 · 오늘의 최적 플랜 · 상태 분류
   * ===================================================================== */
  const Plan = (function () {
    const COMFORT = 60;   // 하루 권장 분량
    const HARD = 100;     // 하루 과부하 경고
    const NEW_COMFORT = 25; // 하루 새 단어 권장 상한
    const NEW_HARD = 40;  // 하루 새 단어 과부하
    const STUDY_CAP = 90; // 하루 처리 가능한 복습 터치 상한(추정)

    function rNow(card, now) {
      if (!card || !card.reps || !(card.S > 0)) return 0;
      return FSRS.retrievability((now - card.last) / DAY, card.S);
    }
    function rExam(card, examStart) {
      if (!card || !card.reps || !(card.S > 0)) return 0;
      if (!examStart) return rNow(card, Date.now());
      return FSRS.retrievability(Math.max(0, (examStart - card.last) / DAY), card.S);
    }
    /* 목표 기준 기억률 — 시험 시작 시각이 미래(examStart)면 시험 시각 예측 R(exam), 없으면(시험일 없음·시험 시작 후) 지금 R(now).
     * '95%+ 완전암기' · DAY 평균 · D-1 약점 · D-Day 스캔 · D-1 배너 · 오늘 플랜 큐가 전부 이 하나의 기준을 쓴다. */
    function targetR(card, now, examStart) {
      if (!card || !card.reps || !(card.S > 0)) return 0;
      return examStart ? rExam(card, examStart) : rNow(card, now);
    }
    /* 완전암기 = 복습 대기 아님(due > now) 이고 목표 기준 기억률 ≥ 95% — status()의 "mastered" 와 정확히 같은 조건
     * (복습 대기 카드는 기억률이 95% 위여도 '완전암기'로 세지 않는다·리스트 '미암기' 필터와도 같은 기준) */
    function isMastered(card, now, examStart) {
      return !!(card && card.reps) && card.due > now && targetR(card, now, examStart) >= FSRS.TARGET;
    }
    function isWeak(card, now, examStart) { return !isMastered(card, now, examStart); }
    function status(card, now, examStart) {
      if (!card || !card.reps) return "new";
      if (card.due <= now) return "due";
      return isMastered(card, now, examStart) ? "mastered" : "learning";
    }
    const STATUS_LABEL = { new: "미학습", learning: "학습중", due: "복습예정", mastered: "95%+ 완전암기" };

    function computePlan(cards, examDateStr, now, examTimeStr) {
      const list = cards || [];
      const todayStart = startOfDay(now);
      const examStart = parseExamStart(examDateStr, examTimeStr); // 시험 시작 시각(KST HH:MM 반영)
      /* 표시용 D-N 은 달력 날짜(KST) 기준 — 시험 시각이 몇 시든 그날은 D-DAY */
      const examDayStart = examStart == null ? null : startOfDay(examStart);
      const daysLeft = examStart == null ? null : Math.round((examDayStart - todayStart) / DAY);
      /* 시험 종료 판정은 시험 시작 시각 기준 — 시험 당일이라도 시험 시각 전(09:00 시험이면 그날 08:59)까지는 시험 전 */
      const examOver = examStart != null && now >= examStart;
      /* 시험 예측 기준은 시험 시작 전이면 시험 시각(examStart) — D-DAY 당일 아침(시험 전)도 시험 시각 예측 R(exam). 시험 시작 후에는 지금 기준 R(now) */
      const examRef = (examStart != null && !examOver) ? examStart : null;

      let learned = 0, mastered = 0, sumR = 0, sumTarget = 0;
      const dueNow = [], unseen = [], weakLearned = [];
      list.forEach(function (c) {
        const st = status(c, now, examRef);
        sumR += rNow(c, now);
        sumTarget += targetR(c, now, examRef);
        if (c && c.reps) learned++;
        if (isMastered(c, now, examRef)) mastered++;
        if (st === "due") dueNow.push(c);
        if (st === "new") unseen.push(c);
        else if (st !== "mastered") weakLearned.push(c);
      });
      const total = list.length;
      const avgRetention = total ? sumR / total : 0;            // 지금 기억률 R(now) 평균 (참고)
      const avgTargetRetention = total ? sumTarget / total : 0; // 목표 기준(시험일 예측 또는 지금) 기억률 평균
      const weakTarget = total - mastered;                      // 목표 기준 95% 미만(미학습 포함) — mastered 와 합이 total

      let focus = "none";
      if (!total) focus = "empty";
      else if (daysLeft == null) focus = "none";
      else if (daysLeft < 0 || examOver) focus = "past";
      else if (daysLeft === 0) focus = "dday";
      else if (daysLeft === 1) focus = "d1";
      else focus = "normal";

      let newToday = 0;
      const reviewToday = dueNow.length;
      if (focus === "normal") {
        const newDays = Math.max(1, daysLeft - 1); // D-1은 약점 압축 스캔용으로 비움
        newToday = Math.ceil(unseen.length / newDays);
      } else if (focus === "d1" || focus === "dday") {
        newToday = unseen.length;
      } else if (focus === "none") {
        newToday = unseen.length ? Math.min(unseen.length, 20) : 0;
      } // past · empty → 0

      // 지금 기준 95% 미만·복습 대기(미학습 포함) = 즉시 취약 수 (D-Day·참고용)
      let weakNow = 0;
      list.forEach(function (c) { if (!isMastered(c, now, null)) weakNow++; });

      // ── 루틴 시뮬레이션(오늘부터 D-1까지, 매일 Good 가정) ──
      const timeline = [];
      let d1Scan = null, ddayScan = null;
      if (examStart != null && daysLeft != null && daysLeft >= 1 && daysLeft <= 120 && total) {
        const sim = list.map(function (c) {
          const isNew = !(c && c.reps);
          return {
            isNew: isNew,
            card: isNew ? FSRS.newCard() : { state: c.state || 2, S: c.S, D: c.D, reps: c.reps, lapses: c.lapses || 0, last: c.last, due: c.due }
          };
        });
        const newIdx = [];
        sim.forEach(function (s, i) { if (s.isNew) newIdx.push(i); });
        let newPtr = 0;
        const newDays = daysLeft >= 2 ? daysLeft - 1 : 1;
        for (let d = 0; d < daysLeft; d++) {
          const dayNow = d === 0 ? now : (todayStart + d * DAY + 10 * 3600 * 1000);
          let reviewCount = 0, newCount = 0;
          if (d < newDays && newToday > 0) {
            for (let k = 0; k < newToday && newPtr < newIdx.length; k++) {
              const i = newIdx[newPtr++];
              sim[i].card = FSRS.grade(sim[i].card, 3, dayNow, examStart);
              sim[i].isNew = false;
              newCount++;
            }
          }
          for (let i = 0; i < sim.length; i++) {
            const s = sim[i];
            if (s.isNew) continue;
            if (s.card.due <= dayNow) {
              s.card = FSRS.grade(s.card, 3, dayNow, examStart);
              reviewCount++;
            }
          }
          let remaining = 0;
          for (let i = 0; i < sim.length; i++) {
            const s = sim[i];
            if (s.isNew) { remaining++; continue; }
            const rE = FSRS.retrievability(Math.max(0, (examStart - s.card.last) / DAY), s.card.S);
            if (rE < FSRS.TARGET) remaining++;
          }
          timeline.push({
            d: d,
            daysLeft: daysLeft - d,
            newCount: newCount,
            reviewCount: reviewCount,
            remaining: remaining
          });
        }
        d1Scan = timeline.length ? timeline[timeline.length - 1].remaining : weakNow;
        ddayScan = d1Scan;
      } else if (daysLeft === 0) {
        ddayScan = examRef ? weakTarget : weakNow; // 시험 시각 전이면 시험 시각 기준, 시험 시작 후면 지금 기준
      } else if (daysLeft === 1) {
        d1Scan = weakNow;
        ddayScan = weakNow;
      }

      // ── 페이스 진단 ──
      const warnings = [];
      let level = "none";
      function push(levelName, icon, text) { warnings.push({ level: levelName, icon: icon, text: text }); if (levelName === "danger") level = "danger"; else if (levelName === "warn" && level !== "danger") level = "warn"; else if (level === "none") level = "ok"; }
      if (focus === "empty") {
        push("ok", "📚", "시험 범위로 DAY 2~3개를 먼저 체크해 주세요.");
      } else if (focus === "none") {
        push("ok", "📅", "시험일을 입력하면 D-N과 95%(R=0.95) 역산 루틴을 자동으로 계산해요.");
      } else if (focus === "past") {
        push("warn", "⏰", "시험 시각이 지났어요. 새 시험일·시간을 입력해 주세요.");
      } else if (focus === "dday") {
        if (weakTarget === 0) push("ok", "🎉", "모든 단어가 95%+ 완전암기예요. 시험 잘 보세요!");
        else push("warn", "🔥", "시험 당일! 아직 완전암기 아닌 " + weakTarget + "개만 압축 스캔하고 시험 보러 가요.");
      } else if (focus === "d1") {
        if (unseen.length > 0) push("warn", "🔥", "D-1! 아직 미학습 " + unseen.length + "개가 있어요. 시험일 기준 95% 미만 " + weakTarget + "개(미학습 포함)를 오늘 모두 압축 스캔하세요.");
        else if (weakTarget > 0) push("warn", "🔥", "D-1 최종 약점 압축 스캔 — 시험일 기준 95% 미만 " + weakTarget + "개만 빠르게 훑어요.");
        else push("ok", "🎉", "D-1인데 모든 단어가 시험일 기준 95%+예요. 가볍게 한 번만 훑고 쉬어요.");
      } else if (focus === "normal") {
        const load = reviewToday + newToday;
        const needTouches = Math.ceil(unseen.length * 2 + weakLearned.length * 1.2 + dueNow.length);
        const capacity = Math.max(1, daysLeft) * STUDY_CAP;
        let feasible = true;
        if (newToday > NEW_HARD || load > HARD) {
          feasible = false;
          push("danger", "🚨", "오늘 분량 " + load + "개(새 단어 " + newToday + ")로 과부하예요. 범위를 줄이거나 시험일을 미루지 않으면 95%를 지키기 어려워요.");
        } else if (newToday > NEW_COMFORT || load > COMFORT) {
          push("warn", "⚠️", "오늘 분량이 빡세요 — 새 단어 " + newToday + " + 복습 " + reviewToday + ". 하루 20~25개 이하로 나누는 걸 추천해요.");
        }
        if (needTouches > capacity) {
          feasible = false;
          push("danger", "📉", "남은 " + daysLeft + "일 동안 필요한 복습 약 " + needTouches + "회 vs 하루 여유 " + STUDY_CAP + "회. 시험일을 늘리거나 DAY를 줄여 주세요.");
        } else if (feasible) {
          push("ok", "✅", "하루 새 단어 " + newToday + "개 페이스 · 남은 " + daysLeft + "일이면 95% 달성 가능해요.");
        }
      }

      return {
        now: now, todayStart: todayStart, examStart: examStart, examRef: examRef, examOver: examOver,
        daysLeft: daysLeft, total: total, learned: learned, mastered: mastered,
        avgRetention: avgRetention, avgTargetRetention: avgTargetRetention,
        unseenCount: unseen.length, dueNowCount: dueNow.length,
        reviewToday: reviewToday, newToday: newToday, weakNow: weakNow, weakTarget: weakTarget,
        d1Scan: d1Scan, ddayScan: ddayScan, timeline: timeline,
        warnings: warnings, level: level, focus: focus,
        target: FSRS.TARGET
      };
    }

    /* 목표 기준 95% 미만 약점 카드 — 기억률이 낮은 순 */
    function weakCards(cards, now, examRef) {
      const weak = (cards || []).filter(function (c) { return isWeak(c, now, examRef); });
      weak.sort(function (a, b) { return targetR(a, now, examRef) - targetR(b, now, examRef); });
      return weak;
    }

    /* 오늘의 학습 큐 (기준 통일)
     *  - D-1·D-Day: 목표 기준(시험일 예측 / D-Day는 지금) 95% 미만 약점 스캔 전체 → mode "scan"
     *  - 그 외: (오늘 복습 대기 due≤now) + (새 단어 newToday개) → mode "plan"
     *    둘 다 0개인데 목표 기준 95% 미만인 '학습한' 약점이 남아 있으면 약점 보충 → mode "weakfill"
     *  반환 { ids, mode, due, neu, weak } */
    function queueFor(cards, plan, now) {
      const list = cards || [];
      const examRef = plan && plan.examRef;
      if (plan && (plan.focus === "dday" || plan.focus === "d1")) {
        const weak = weakCards(list, now, examRef);
        return { ids: weak.map(function (c) { return c.id; }), mode: "scan", due: 0, neu: 0, weak: weak.length };
      }
      const due = list.filter(function (c) { return c.reps && c.due <= now; }).sort(function (a, b) { return a.due - b.due; });
      const neu = list.filter(function (c) { return !c.reps; });
      const take = plan ? Math.min(plan.newToday, neu.length) : neu.length;
      const ids = due.map(function (c) { return c.id; }).concat(neu.slice(0, take).map(function (c) { return c.id; }));
      if (ids.length) return { ids: ids, mode: "plan", due: due.length, neu: take, weak: 0 };
      const weakLearned = weakCards(list.filter(function (c) { return !!(c && c.reps); }), now, examRef);
      if (weakLearned.length) return { ids: weakLearned.map(function (c) { return c.id; }), mode: "weakfill", due: 0, neu: 0, weak: weakLearned.length };
      return { ids: [], mode: "plan", due: 0, neu: 0, weak: 0 };
    }
    function todayQueue(cards, plan, now) { return queueFor(cards, plan, now).ids; }

    /* 플래시카드용 우선순위 정렬: 복습 대기 → 새 단어 → 학습중 → 완전암기 */
    function priorityOrder(ids, cardState, now, examStart) {
      const order = { due: 0, new: 1, learning: 2, mastered: 3 };
      return ids.slice().sort(function (a, b) {
        const sa = cardState[a] || {}, sb = cardState[b] || {};
        const oa = order[status(sa, now, examStart)] || 9, ob = order[status(sb, now, examStart)] || 9;
        if (oa !== ob) return oa - ob;
        return (sa.due || 0) - (sb.due || 0);
      });
    }

    return {
      COMFORT: COMFORT, HARD: HARD, NEW_COMFORT: NEW_COMFORT, NEW_HARD: NEW_HARD, STUDY_CAP: STUDY_CAP,
      STATUS_LABEL: STATUS_LABEL,
      rNow: rNow, rExam: rExam, targetR: targetR, isMastered: isMastered, isWeak: isWeak,
      status: status, computePlan: computePlan, queueFor: queueFor, todayQueue: todayQueue, priorityOrder: priorityOrder
    };
  })();

  /* =====================================================================
   * 3. Poca — study-lab "study_lab_poca_v1" 공유 저장소 (study-lab poca.js v2와 정확히 같은 스키마)
   *    정답 누적 20개마다 조각 1개, awardedQuestions 키는 ENG_STREAK_n (소급 보너스 ENG_RETRO_n 도 영어 보상으로 집계)
   *    v2 = { v:2, pieces:{cardId:0..4}, dup:{cardId:n}, special:{cardId:true},
   *           awardedQuestions:{...}, completedCount, history }
   *    총 10장: 시즌 1 Perfect Storm(beomgyu…) + 시즌 2 7TH YEAR(s2_beomgyu…)
   *    추첨: 멤버 확률(범규40·태현25·수빈20·연준10·휴닝카이5) → 해당 멤버 시즌 1/2 선택
   *          (한쪽 시즌만 미완성이면 그 시즌 70% · 완성 쪽 30%, 같으면 50/50)
   *    완성 카드에 조각이 더 나오면 dup+1 · dup 4개 → ✨ 스페셜 업그레이드 / 🔁 원하는 카드 1조각 교환
   * ===================================================================== */
  const Poca = (function () {
    const STORE_KEY = "study_lab_poca_v1";
    const PER_CARD = 4;
    const PIECE_EVERY = 20; // ★ 정답 20개 누적마다 포카 조각 1개
    const DUP_UPGRADE_COST = 4;
    const DUP_EXCHANGE_COST = 4;
    const HISTORY_MAX = 120;
    const SCHEMA_VERSION = 2;
    const MEMBERS = [
      { id: "beomgyu", name: "범규", grade: "N", cls: "n", prob: 40 },
      { id: "taehyun", name: "태현", grade: "N+", cls: "np", prob: 25 },
      { id: "soobin", name: "수빈", grade: "R", cls: "r", prob: 20 },
      { id: "yeonjun", name: "연준", grade: "SR", cls: "sr", prob: 10 },
      { id: "hueningkai", name: "휴닝카이", grade: "SSR", cls: "ssr", prob: 5 }
    ];
    const SEASONS = [
      { id: "s1", tag: "S1", label: "시즌 1", title: "Perfect Storm", sub: "휴닝카이 핑머", imgPrefix: "", idPrefix: "" },
      { id: "s2", tag: "S2", label: "시즌 2", title: "7TH YEAR", sub: "가시덤불에 잠시 바람이 멈췄을 때", imgPrefix: "s2-", idPrefix: "s2_" }
    ];
    const CARDS = [];
    SEASONS.forEach(function (sea) {
      MEMBERS.forEach(function (m) {
        CARDS.push({
          id: sea.idPrefix + m.id, member: m.id, name: m.name, grade: m.grade, cls: m.cls, prob: m.prob,
          season: sea.id, seasonTag: sea.tag, seasonLabel: sea.label, seasonTitle: sea.title, seasonSub: sea.sub,
          img: "assets/poca/" + sea.imgPrefix + m.id + ".webp"
        });
      });
    });

    function storage() {
      try { return root.localStorage || null; } catch (e) { return null; }
    }
    function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function memberById(id) {
      for (let i = 0; i < MEMBERS.length; i++) if (MEMBERS[i].id === id) return MEMBERS[i];
      return null;
    }
    function cardById(id) {
      const k = String(id == null ? "" : id);
      for (let i = 0; i < CARDS.length; i++) if (CARDS[i].id === k) return CARDS[i];
      return null;
    }
    function cardOf(memberId, season) {
      return cardById((season === "s2" ? "s2_" : "") + memberId);
    }
    function clampRand(r) {
      let x = (typeof r === "number" && isFinite(r)) ? r : Math.random();
      if (x < 0) x = 0;
      if (x >= 1) x = 0.9999999999;
      return x;
    }
    function emptyState() {
      const pieces = {}, dup = {}, dupSeq = {};
      CARDS.forEach(function (c) { pieces[c.id] = 0; dup[c.id] = 0; dupSeq[c.id] = 0; });
      return { v: SCHEMA_VERSION, rev: 0, pieces: pieces, dup: dup, dupSeq: dupSeq, special: {}, awardedQuestions: {}, completedCount: 0, history: [] };
    }
    /* dup 변경 번호(카드별) — 여분 중복은 적립(+1)·교환/업그레이드 차감(−4) 어느 쪽이든 번호를 올린다.
       sync.js mergePoca 가 번호 높은 쪽 dup 을 채택해 차감 부활(2026-12-21 '여분 부족' 깜빡임)을 막는다. */
    function bumpDupSeq(st, cardId) {
      if (!st.dupSeq || typeof st.dupSeq !== "object") st.dupSeq = {};
      st.dupSeq[cardId] = Math.max(0, Math.floor(Number(st.dupSeq[cardId]) || 0)) + 1;
    }
    function pieceCount(st, card) {
      if (!card) return 0;
      return Math.max(0, Math.min(PER_CARD, Math.floor(Number(st.pieces[card.id]) || 0)));
    }
    function dupCountOf(st, card) {
      if (!card) return 0;
      return Math.max(0, Math.floor(Number(st.dup && st.dup[card.id]) || 0));
    }
    function isComplete(st, card) { return pieceCount(st, card) >= PER_CARD; }
    function isSpecial(st, card) { return !!(card && st.special && st.special[card.id]); }
    function totalPieces(st) { let n = 0; CARDS.forEach(function (c) { n += pieceCount(st, c) + dupCountOf(st, c); }); return n; }
    function totalDup(st) { let n = 0; CARDS.forEach(function (c) { n += dupCountOf(st, c); }); return n; }
    function totalCompleted(st) { let n = 0; CARDS.forEach(function (c) { if (isComplete(st, c)) n++; }); return n; }
    function totalSpecial(st) { let n = 0; CARDS.forEach(function (c) { if (isComplete(st, c) && isSpecial(st, c)) n++; }); return n; }

    function normalize(raw) {
      const st = emptyState();
      if (!raw || typeof raw !== "object") return st;
      st.rev = Math.max(0, Math.floor(Number(raw.rev) || 0));   // 서버 롤백 세대 — 높은 쪽이 정본(sync.js mergePoca)
      const srcPieces = (raw.pieces && typeof raw.pieces === "object") ? raw.pieces : {};
      const srcDup = (raw.dup && typeof raw.dup === "object") ? raw.dup : {};
      const srcSeq = (raw.dupSeq && typeof raw.dupSeq === "object") ? raw.dupSeq : {};
      CARDS.forEach(function (c) {
        let n = Math.max(0, Math.floor(Number(srcPieces[c.id]) || 0));
        let d = Math.max(0, Math.floor(Number(srcDup[c.id]) || 0));
        /* v1 마이그레이션: 4조각 초과분은 dup(여분 중복)으로 보존 */
        if (n > PER_CARD) { d += n - PER_CARD; n = PER_CARD; }
        st.pieces[c.id] = n;
        st.dup[c.id] = d;
        st.dupSeq[c.id] = Math.max(0, Math.floor(Number(srcSeq[c.id]) || 0));
      });
      if (Array.isArray(raw.special)) {
        raw.special.forEach(function (k) { const c = cardById(k); if (c && isComplete(st, c)) st.special[c.id] = true; });
      } else if (raw.special && typeof raw.special === "object") {
        Object.keys(raw.special).forEach(function (k) { const c = cardById(k); if (raw.special[k] && c && isComplete(st, c)) st.special[c.id] = true; });
      }
      if (Array.isArray(raw.awardedQuestions)) {
        raw.awardedQuestions.forEach(function (k) { const c = String(k || "").trim().toUpperCase(); if (c) st.awardedQuestions[c] = {}; });
      } else if (raw.awardedQuestions && typeof raw.awardedQuestions === "object") {
        Object.keys(raw.awardedQuestions).forEach(function (k) {
          const c = String(k || "").trim().toUpperCase();
          if (c) st.awardedQuestions[c] = raw.awardedQuestions[k] === true ? {} : raw.awardedQuestions[k];
        });
      }
      st.completedCount = totalCompleted(st);
      if (Array.isArray(raw.history)) st.history = raw.history.slice(0, HISTORY_MAX);
      return st;
    }
    function load() {
      let raw = null;
      try { const s = storage(); raw = s ? JSON.parse(s.getItem(STORE_KEY) || "null") : null; } catch (e) { raw = null; }
      return normalize(raw);
    }
    function save(st) {
      st.v = SCHEMA_VERSION;
      st.completedCount = totalCompleted(st);
      try { const s = storage(); if (s) s.setItem(STORE_KEY, JSON.stringify(st)); } catch (e) { /* 저장소 차단 → 메모리 유지 */ }
    }
    /* 확률 뽑기: [0,40) 범규 · [40,65) 태현 · [65,85) 수빈 · [85,95) 연준 · [95,100) 휴닝카이 */
    function drawMember(rand) {
      const roll = Math.floor(clampRand(rand) * 100);
      let acc = 0;
      for (let i = 0; i < MEMBERS.length; i++) {
        acc += MEMBERS[i].prob;
        if (roll < acc) return MEMBERS[i];
      }
      return MEMBERS[MEMBERS.length - 1];
    }
    /* 시즌 선택 — 한쪽 시즌만 미완성이면 그 시즌 70% · 완성 쪽 30%, 둘 다 같으면 50/50 */
    function seasonBias(st, memberId) {
      const d1 = isComplete(st, cardOf(memberId, "s1")), d2 = isComplete(st, cardOf(memberId, "s2"));
      let pS2 = 0.5;
      if (!d1 && d2) pS2 = 0.3;
      else if (d1 && !d2) pS2 = 0.7;
      return pS2;
    }
    function pickSeason(st, memberId, rand) {
      const pS1 = Math.round((1 - seasonBias(st, memberId)) * 100);   // 시즌 1 확률(%): 50 또는 70/30
      return Math.floor(clampRand(rand) * 100) < pS1 ? "s1" : "s2";
    }
    /* 영어 보상 키 집계 — 누적 정답 ENG_STREAK_n + 소급 보너스 ENG_RETRO_n 둘 다 '영어' 개수에 포함 */
    const ENG_AWARD_KEY_RE = /^ENG_(STREAK|RETRO)_\d+$/;
    function engAwardedCount(st) {
      let n = 0;
      Object.keys((st && st.awardedQuestions) || {}).forEach(function (k) { if (ENG_AWARD_KEY_RE.test(k)) n++; });
      return n;
    }
    /* 조각 1개 지급(고유 키 ENG_STREAK_{n}) — study-lab 의 다른 키(SC101·KR101…)·ENG_RETRO_n 은 그대로 보존.
     * n = engAwardedCount+1 이라 ENG_RETRO_1~6 이 있으면 다음 키는 ENG_STREAK_7(충돌 없음) + while 로 기존 키 건너뜀 */
    function awardPiece(st, opts) {
      const o = opts || {};
      const now = (typeof o.now === "number" && isFinite(o.now)) ? o.now : Date.now();
      let n = engAwardedCount(st) + 1;
      let key = "ENG_STREAK_" + n;
      while (hasOwn(st.awardedQuestions, key)) { n++; key = "ENG_STREAK_" + n; }
      const m = drawMember(o.rand);
      const season = pickSeason(st, m.id, o.seasonRand);
      const card = cardOf(m.id, season);
      const before = pieceCount(st, card);
      const wasDone = before >= PER_CARD;
      let completed = false, duplicate = false;
      if (wasDone) {
        st.dup[card.id] = dupCountOf(st, card) + 1;
        bumpDupSeq(st, card.id);
        duplicate = true;
      } else {
        st.pieces[card.id] = before + 1;
        completed = st.pieces[card.id] >= PER_CARD;
      }
      st.awardedQuestions[key] = { member: m.id, card: card.id, season: season, at: now };
      const piecesAfter = pieceCount(st, card);
      const dupAfter = dupCountOf(st, card);
      const rec = {
        code: key, member: m.id, card: card.id, season: season, grade: m.grade,
        total: piecesAfter, progress: piecesAfter, completed: completed,
        duplicate: duplicate, dup: dupAfter, special: isSpecial(st, card), at: now
      };
      st.history.unshift(rec);
      if (st.history.length > HISTORY_MAX) st.history.length = HISTORY_MAX;
      st.completedCount = totalCompleted(st);
      save(st);
      return {
        code: key, member: m.id, name: m.name, grade: m.grade, cls: m.cls, prob: m.prob,
        card: card.id, season: card.season, seasonTag: card.seasonTag, seasonLabel: card.seasonLabel,
        seasonTitle: card.seasonTitle, seasonSub: card.seasonSub, img: card.img,
        total: piecesAfter, progress: piecesAfter, completed: completed,
        duplicate: duplicate, dupCount: dupAfter, special: isSpecial(st, card),
        completedCount: st.completedCount, totalSpecial: totalSpecial(st)
      };
    }
    /* 정답 1개 누적: streak(0..19) → { streak: 새 값, piece: 지급 결과|null } */
    function recordCorrect(streak, opts) {
      let s = Math.floor(Number(streak) || 0);
      s = ((s % PIECE_EVERY) + PIECE_EVERY) % PIECE_EVERY;
      s += 1;
      if (s >= PIECE_EVERY) {
        const st = load();
        const piece = awardPiece(st, opts);
        return { streak: 0, piece: piece };
      }
      return { streak: s, piece: null };
    }
    /* ✨ 스페셜 홀로그램 업그레이드: 완성 카드 dup 4개 → special:true (study-lab 바인더와 같은 규칙) */
    function upgradeSpecial(cardId, opts) {
      const o = opts || {};
      const st = load();
      const card = cardById(cardId);
      if (!card) return { ok: false, reason: "not_found" };
      if (!isComplete(st, card)) return { ok: false, reason: "not_complete" };
      if (isSpecial(st, card)) return { ok: false, reason: "already_special" };
      const d = dupCountOf(st, card);
      if (d < DUP_UPGRADE_COST) return { ok: false, reason: "not_enough_dup", need: DUP_UPGRADE_COST - d, dup: d };
      st.dup[card.id] = d - DUP_UPGRADE_COST;
      bumpDupSeq(st, card.id);
      st.special[card.id] = true;
      st.history.unshift({ type: "special", code: "스페셜", member: card.member, card: card.id, season: card.season, grade: card.grade, special: true, dup: st.dup[card.id], at: (typeof o.now === "number" ? o.now : Date.now()) });
      if (st.history.length > HISTORY_MAX) st.history.length = HISTORY_MAX;
      save(st);
      return { ok: true, card: card.id, name: card.name, season: card.season, dupLeft: st.dup[card.id], specialCount: totalSpecial(st) };
    }
    /* 🔁 중복 조각 교환: 전체 dup 4개 → 원하는 카드 1조각 (미완성 pieces+1 · 완성 dup+1) */
    function canExchange(st) { return totalDup(st) >= DUP_EXCHANGE_COST; }
    function exchangeDup(targetId, opts) {
      const o = opts || {};
      const st = load();
      const target = cardById(targetId);
      if (!target) return { ok: false, reason: "not_found" };
      const have = totalDup(st);
      if (have < DUP_EXCHANGE_COST) return { ok: false, reason: "not_enough_dup", need: DUP_EXCHANGE_COST - have, dup: have };
      let need = DUP_EXCHANGE_COST;
      const deducted = [];
      const order = CARDS.slice().sort(function (a, b) { return dupCountOf(st, b) - dupCountOf(st, a); });
      for (let i = 0; i < order.length && need > 0; i++) {
        const c = order[i];
        const d = dupCountOf(st, c);
        if (d <= 0) continue;
        const take = Math.min(d, need);
        st.dup[c.id] = d - take;
        bumpDupSeq(st, c.id);
        need -= take;
        deducted.push({ card: c.id, n: take });
      }
      let completed = false, duplicate = false;
      if (!isComplete(st, target)) {
        st.pieces[target.id] = pieceCount(st, target) + 1;
        completed = st.pieces[target.id] >= PER_CARD;
      } else {
        st.dup[target.id] = dupCountOf(st, target) + 1;
        bumpDupSeq(st, target.id);
        duplicate = true;
      }
      const now = (typeof o.now === "number" && isFinite(o.now)) ? o.now : Date.now();
      st.history.unshift({ type: "exchange", code: "교환", member: target.member, card: target.id, season: target.season, grade: target.grade, total: pieceCount(st, target), progress: pieceCount(st, target), completed: completed, duplicate: duplicate, dup: dupCountOf(st, target), deducted: deducted, at: now });
      if (st.history.length > HISTORY_MAX) st.history.length = HISTORY_MAX;
      st.completedCount = totalCompleted(st);
      save(st);
      return { ok: true, target: target.id, name: target.name, season: target.season, seasonTag: target.seasonTag, pieces: pieceCount(st, target), completed: completed, duplicate: duplicate, dupCount: dupCountOf(st, target), deducted: deducted, totalDupLeft: totalDup(st), completedCount: st.completedCount };
    }
    function isSpecialCard(cardId) {
      const st = load();
      const c = cardById(cardId);
      return !!(c && isComplete(st, c) && isSpecial(st, c));
    }
    function summary() {
      const st = load();
      return { pieces: totalPieces(st), completed: totalCompleted(st), special: totalSpecial(st), dup: totalDup(st), engAwarded: engAwardedCount(st), awardedTotal: Object.keys(st.awardedQuestions || {}).length };
    }

    return {
      STORE_KEY: STORE_KEY, PER_CARD: PER_CARD, PIECE_EVERY: PIECE_EVERY,
      DUP_UPGRADE_COST: DUP_UPGRADE_COST, DUP_EXCHANGE_COST: DUP_EXCHANGE_COST, SCHEMA_VERSION: SCHEMA_VERSION,
      MEMBERS: MEMBERS, SEASONS: SEASONS, CARDS: CARDS,
      memberById: memberById, cardById: cardById, cardOf: cardOf,
      normalize: normalize, load: load, save: save, drawMember: drawMember, seasonBias: seasonBias, pickSeason: pickSeason,
      awardPiece: awardPiece, recordCorrect: recordCorrect, upgradeSpecial: upgradeSpecial, exchangeDup: exchangeDup,
      canExchange: canExchange, isSpecialCard: isSpecialCard, summary: summary, engAwardedCount: engAwardedCount,
      emptyState: emptyState, totalPieces: totalPieces, totalCompleted: totalCompleted, totalSpecial: totalSpecial, totalDup: totalDup,
      bumpDupSeq: bumpDupSeq
    };
  })();

  /* ── 🔒 엄격 검증 타이머 코어 ────────────────────────────────────────
   *  브라우저(reward.js)와 Node 단위 테스트(qa/sync.test.js)가 같은 코드를 쓰도록 분리했다.
   *  english/vocab.js 의 TimeReward 도 같은 코어(createStrictTimerCore)를 쓴다.
   *  opts: { key, storage, now, isVisible, isStudyContext, isKoreanContext }
   * ─────────────────────────────────────────────────────────────────── */
  function createStrictTimerCore(opts) {
    opts = opts || {};
    var coreKey = opts.key || "study_lab_time_v1";
    var TICK_MS_C = 5000;
    var MAX_TICK_MS = 15000;                    // 절전·탭 정지 뒤 한 번에 많이 더하지 않도록
    var IDLE_CAP_MS = 90 * 1000;                // 무입력 90초 컷 (기존 5분 → 90초)
    var PENDING_CAP_MS = 180 * 1000;            // 기본 인정 버퍼 상한 180초 (과학·국어 객관식·영어)
    var PENDING_CAP_KOREAN_MS = 240 * 1000;     // 국어 비문학 지문/서술형 화면 상한 240초
    var MARK_THROTTLE_MS = 800;
    var PROOF_VERSION = 2;
    var nowFn = opts.now || function () { return Date.now(); };
    var isVisibleFn = opts.isVisible || function () { return true; };
    var isStudyFn = opts.isStudyContext || function () { return true; };
    var isKoreanFn = opts.isKoreanContext || function () { return false; };
    var store = opts.storage || null;

    var pendingMs = 0;        // 실제 풀이 액션이 있을 때만 확정할 임시 버퍼(영속 저장 안 함)
    var discardCarryMs = 0;   // 1초 미만 폐기분 이월
    var lastTick = nowFn();
    var lastMarkAt = 0;
    var st = load();

    function defaultProof() {
      return {
        sci_actions: 0, kor_actions: 0, vocab_actions: 0,
        discarded_seconds: 0, discarded_events: 0, last_action_at: 0,
        idle_cap_s: IDLE_CAP_MS / 1000, version: PROOF_VERSION
      };
    }
    function normalizeProof(raw) {
      var p = defaultProof();
      if (raw && typeof raw === "object") {
        p.sci_actions = Math.max(0, Math.floor(Number(raw.sci_actions) || 0));
        p.kor_actions = Math.max(0, Math.floor(Number(raw.kor_actions) || 0));
        p.vocab_actions = Math.max(0, Math.floor(Number(raw.vocab_actions) || 0));
        p.discarded_seconds = Math.max(0, Math.floor(Number(raw.discarded_seconds) || 0));
        p.discarded_events = Math.max(0, Math.floor(Number(raw.discarded_events) || 0));
        p.last_action_at = Math.max(0, Math.floor(Number(raw.last_action_at) || 0));
      }
      p.idle_cap_s = IDLE_CAP_MS / 1000;
      p.version = PROOF_VERSION;
      return p;
    }
    function defaults() {
      return {
        v: 1, total_seconds: 0, bucket_seconds: 0, reset_seq: 0, spent_seq: 0,
        last_active: 0, updated_at: 0, proof: defaultProof()
      };
    }
    function normalizeState(raw) {
      var d = defaults();
      if (raw && typeof raw === "object") {
        d.total_seconds = Math.max(0, Math.floor(Number(raw.total_seconds) || 0));
        d.bucket_seconds = Math.min(d.total_seconds, Math.max(0, Math.floor(Number(raw.bucket_seconds) || 0)));
        d.reset_seq = Math.max(0, Math.floor(Number(raw.reset_seq) || 0));
        d.spent_seq = Math.max(0, Math.floor(Number(raw.spent_seq) || 0));
        d.last_active = Math.max(0, Math.floor(Number(raw.last_active) || 0));
        d.updated_at = Math.max(0, Math.floor(Number(raw.updated_at) || 0));
        d.proof = normalizeProof(raw.proof);
      }
      return d;
    }
    function load() {
      var raw = null;
      try { raw = store ? JSON.parse(store.getItem(coreKey) || "null") : null; } catch (e) { raw = null; }
      return normalizeState(raw);
    }
    function save() {
      st.updated_at = nowFn();
      try { if (store) store.setItem(coreKey, JSON.stringify(st)); } catch (e) { /* 저장소 차단 → 메모리 유지 */ }
    }
    function clone(v) { return JSON.parse(JSON.stringify(v)); }
    function getState() { return clone(st); }
    function reload() {
      /* 동기화 반영으로 localStorage 가 바뀌어도 진행 중인 입력 신선도(last_active)와
         아직 확정하지 않은 버퍼(pendingMs)는 유지한다. */
      var l = load();
      l.last_active = Math.max(l.last_active, st.last_active);
      st = l;
    }
    function pendingCapMs() { return isKoreanFn() ? PENDING_CAP_KOREAN_MS : PENDING_CAP_MS; }
    function addDiscarded(ms) {
      if (!(ms > 0)) return;
      discardCarryMs += ms;
      var sec = Math.floor(discardCarryMs / 1000);
      discardCarryMs -= sec * 1000;
      if (sec > 0) st.proof.discarded_seconds += sec;
      st.proof.discarded_events += 1;
    }
    function discardPending() {
      if (pendingMs <= 0) return false;
      addDiscarded(pendingMs);
      pendingMs = 0;
      save();
      return true;
    }
    /* 흐르는 시간을 pending 버퍼에 모은다. 확정(total/bucket)은 절대 여기서 하지 않는다. */
    function accrue(allowHidden) {
      var now = nowFn();
      if (!allowHidden && !isVisibleFn()) { lastTick = now; return false; }
      if (!isStudyFn()) { lastTick = now; return discardPending(); }
      if (now - st.last_active > IDLE_CAP_MS) { lastTick = now; return discardPending(); }
      var delta = Math.min(Math.max(0, now - lastTick), MAX_TICK_MS);
      lastTick = now;
      if (delta <= 0) return false;
      pendingMs += delta;
      var cap = pendingCapMs();
      if (pendingMs > cap) {
        var excess = pendingMs - cap;
        pendingMs = cap;
        addDiscarded(excess);
        save();
        return true;
      }
      return false;
    }
    function tick() { return accrue(false); }
    function resume() { lastTick = nowFn(); }
    /* 화면 숨김·탭 이탈(pagehide·visibilitychange hidden): 마지막으로 흐른 시간까지 버퍼에 모은 뒤
       풀이 액션이 없었으므로 전량 폐기하고 discarded_seconds 에 기록한다. */
    function onHide() {
      var now = nowFn();
      var delta = Math.min(Math.max(0, now - lastTick), MAX_TICK_MS);
      lastTick = now;
      if (delta > 0 && isStudyFn() && now - st.last_active <= IDLE_CAP_MS) {
        pendingMs += delta;
        var cap = pendingCapMs();
        if (pendingMs > cap) {
          var excess = pendingMs - cap;
          pendingMs = cap;
          addDiscarded(excess);
        }
      }
      var discarded = discardPending();
      if (!discarded && delta > 0) {
        /* 버퍼 폐기는 없었지만 상한 초과분만 폐기된 경우 저장 */
        save();
      }
      return discarded;
    }
    function markActive() {
      var now = nowFn();
      if (now - lastMarkAt < MARK_THROTTLE_MS) return;
      lastMarkAt = now;
      st.last_active = now;
    }
    /* 🎯 진짜 풀이 액션: 지금까지 pending 버퍼를 확정(total_seconds·bucket_seconds)하고
       해당 과목의 액션 카운터를 +1 한다. meta.count === false 면 시간만 확정하고 카운터는 건너뛴다
       (서술형 타이핑 중 5초마다 버퍼만 커밋할 때 사용). */
    function noteStudyAction(kind, meta) {
      var now = nowFn();
      accrue(false);
      var sec = Math.floor(pendingMs / 1000);
      var saved = false;
      if (sec > 0) {
        pendingMs -= sec * 1000;
        st.total_seconds += sec;
        st.bucket_seconds = Math.min(st.total_seconds, st.bucket_seconds + sec);
        saved = true;
      }
      var k = String(kind || "").toLowerCase();
      var counterKey = "";
      if (k === "sci") counterKey = "sci_actions";
      else if (k === "kor" || k === "korean") counterKey = "kor_actions";
      else if (k === "vocab" || k === "vocab_actions" || k === "word" || k === "eng" || k === "english") counterKey = "vocab_actions";
      if (!counterKey) return { ok: false, committed_seconds: sec, pending_ms: pendingMs };
      var counted = !(meta && meta.count === false);
      if (counted) {
        st.proof[counterKey] += 1;
        saved = true;
      }
      if (now > st.proof.last_action_at) {
        st.proof.last_action_at = now;
        saved = true;
      }
      if (saved) save();
      return { ok: true, committed_seconds: sec, counter: counterKey, counted: counted, pending_ms: pendingMs };
    }
    /* 서버 상영관 → 공부 화면 복귀 링크(?bucket_reset=N&spent_seq=N) 처리 */
    function applyResetParams(search) {
      var p = null;
      try { p = new URLSearchParams(search || ""); } catch (e) { p = null; }
      if (!p) return { handled: false, changed: false, query: null };
      var changed = false;
      if (p.has("bucket_reset")) {
        var n = Math.max(0, parseInt(p.get("bucket_reset"), 10) || 0);
        if (n > st.reset_seq) { st.reset_seq = n; st.bucket_seconds = 0; changed = true; }
        if (p.has("spent_seq")) {
          var s1 = Math.max(0, parseInt(p.get("spent_seq"), 10) || 0);
          if (s1 > st.spent_seq) { st.spent_seq = s1; changed = true; }
        } else if (n > st.spent_seq) { st.spent_seq = n; changed = true; }
        p.delete("bucket_reset");
        p.delete("spent_seq");
      } else if (p.has("spent_seq")) {
        var s2 = Math.max(0, parseInt(p.get("spent_seq"), 10) || 0);
        if (s2 > st.spent_seq) { st.spent_seq = s2; changed = true; }
        p.delete("spent_seq");
      } else {
        return { handled: false, changed: false, query: null };
      }
      if (changed) save();
      var qs = "";
      try { qs = p.toString(); } catch (e) { qs = ""; }
      return { handled: true, changed: changed, query: qs };
    }

    return {
      KEY: coreKey, TICK_MS: TICK_MS_C, MAX_TICK_MS: MAX_TICK_MS,
      IDLE_CAP_MS: IDLE_CAP_MS, IDLE_CAP_S: IDLE_CAP_MS / 1000,
      PENDING_CAP_MS: PENDING_CAP_MS, PENDING_CAP_KOREAN_MS: PENDING_CAP_KOREAN_MS,
      PROOF_VERSION: PROOF_VERSION,
      getState: getState, reload: reload, save: save, clone: clone,
      tick: tick, resume: resume, onHide: onHide, markActive: markActive,
      noteStudyAction: noteStudyAction, applyResetParams: applyResetParams,
      pendingSeconds: function () { return pendingMs / 1000; },
      pendingCapSeconds: function () { return pendingCapMs() / 1000; },
      normalizeState: normalizeState, defaultProof: defaultProof
    };
  }

  var STRICT_TIMER_CONSTANTS = {
    TICK_MS: 5000, MAX_TICK_MS: 15000,
    IDLE_CAP_MS: 90 * 1000, IDLE_CAP_S: 90,
    PENDING_CAP_MS: 180 * 1000, PENDING_CAP_KOREAN_MS: 240 * 1000,
    PROOF_VERSION: 2
  };

  /* Node 단위 테스트용 내보내기 (브라우저에서는 window.VocabCore) */
  root.VocabCore = { FSRS: FSRS, Plan: Plan, Poca: Poca, StrictTimer: { create: createStrictTimerCore, constants: STRICT_TIMER_CONSTANTS }, _util: { clamp: clamp, parseDateStr: parseDateStr, dateStr: dateStr, dateTimeStr: dateTimeStr, startOfDay: startOfDay, validExamTime: validExamTime, normExamTime: normExamTime, parseExamStart: parseExamStart, fmtInterval: fmtInterval, levenshtein: levenshtein, shuffle: shuffle } };
  if (typeof module !== "undefined" && module.exports) module.exports = root.VocabCore;
  if (typeof document === "undefined") return; // Node에서는 여기까지

  /* =====================================================================
   * 4. 앱 상태 · 상수
   * ===================================================================== */
  const APP_KEY = "omr_vocab_v1";
  const STUDY_LAB_URL = "https://junhojay0102.github.io/study-lab/";
  const MODE_NAMES = { flash: "플래시카드", quiz: "4지선다", cloze: "예문 빈칸", spell: "받아쓰기", blinker: "깜빡이", exam: "실전 모의시험" };
  const TYPE_NAMES = { en2ko: "4지선다 영→한", ko2en: "4지선다 한→영", cloze: "예문 빈칸", spell: "받아쓰기" };
  const LIST_STAR_KEY = "hamboka.list.stars"; // 📖 암기 리스트 별표(모름) — omr_vocab_v1·poca·time 키와 분리

  /* =====================================================================
   * 4.5 공부 시간 트래킹 + 🎬 자컨 상영관(공부 보상 시청권) — study-lab 과 같은 study_lab_time_v1 공유
   *   · 🔒 엄격 검증(2026-12-21): 단어 세션(플래시카드·퀴즈·빈칸·받아쓰기·깜빡이·모의시험)이 보이고
   *     무입력 90초 이내일 때 흐르는 시간은 pending 버퍼에 모으고, 실제 단어 채점(flashGrade·객관식 정답/오답·
   *     빈칸·받아쓰기 제출·모의시험 응답)이 있을 때만 확정 적립한다(기본 상한 180초).
   *   · 서버 상영관 → 공부 화면 복귀 링크(?bucket_reset=N&spent_seq=N)로 저금통 0분 리셋을 적용한다.
   * ===================================================================== */
  const REWARD_URL = "http://151.145.74.100:5000/study/reward/";
  const TIME_KEY = "study_lab_time_v1";
  const TimeReward = (function () {
    const CARDS_PER_TICKET = 5, CARDS_TOTAL = 10;
    function studying() {
      const v = App.ui && App.ui.view;
      return v === "session" || v === "exam" || v === "blinker";
    }
    const core = createStrictTimerCore({
      key: TIME_KEY,
      storage: (typeof localStorage !== "undefined" ? localStorage : null),
      now: function () { return Date.now(); },
      isVisible: function () { return !(document.visibilityState && document.visibilityState !== "visible"); },
      isStudyContext: studying,
      isKoreanContext: function () { return false; }
    });
    function applyUrlParams() {
      const res = core.applyResetParams(location.search);
      if (!res || !res.handled) return;
      const qs = res.query == null ? "" : res.query;
      try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + (location.hash || "")); } catch (e) { /* */ }
    }
    function ticketInfo(completed) {
      const st = core.getState();
      const c = Math.max(0, Math.floor(Number(completed) || 0));
      const earned = Math.floor(c / CARDS_PER_TICKET);
      const spent = Math.max(0, st.spent_seq || 0);
      return { completed: c, total: CARDS_TOTAL, earned: earned, spent: spent, balance: Math.max(0, earned - spent) };
    }
    function rewardLinkURL(completed) {
      const st = core.getState();
      const p = new URLSearchParams();
      p.set("cards", String(Math.max(0, Math.floor(Number(completed) || 0))));
      p.set("study", String(Math.floor(st.total_seconds)));
      p.set("bucket", String(Math.floor(st.bucket_seconds)));
      p.set("seq", String(st.reset_seq));
      p.set("from", "vocab"); // 상영관 '← 돌아가기'가 함보카로 돌아오도록 (오라클 서버 화이트리스트 키)
      return REWARD_URL + "?" + p.toString();
    }
    function fmtStudy(sec) {
      const m = Math.max(0, Math.floor(Number(sec || 0) / 60));
      const h = Math.floor(m / 60), mm = m % 60;
      return h > 0 ? (h + "시간 " + mm + "분") : (mm + "분");
    }
    function init() {
      applyUrlParams();
      const evs = ["pointerdown", "keydown", "touchstart", "wheel", "scroll", "input", "change"];
      for (let i = 0; i < evs.length; i++) {
        try { document.addEventListener(evs[i], core.markActive, { passive: true, capture: true }); } catch (e) { document.addEventListener(evs[i], core.markActive, true); }
      }
      document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") core.onHide(); else core.resume(); });
      window.addEventListener("pagehide", function () { core.onHide(); });
      setInterval(function () { core.tick(); }, core.TICK_MS);
    }
    init();
    return {
      KEY: TIME_KEY, REWARD_URL: REWARD_URL,
      getState: function () { return core.getState(); },
      ticketInfo: ticketInfo, ticketBalance: function (completed) { return ticketInfo(completed).balance; },
      rewardLinkURL: rewardLinkURL, applyUrlParams: applyUrlParams, fmtStudy: fmtStudy,
      noteStudyAction: function (kind, meta) { return core.noteStudyAction(kind, meta); },
      reload: function () { core.reload(); }
    };
  })();

  /* ── 🔐 오라클 RSA-2048 보상 영수증 미러 (study-lab reward.js 와 같은 localStorage 키를 공유) ──
   *  · 상영관에서 돌아올 때 URL 해시(#reward_receipt=…)로 오라클 서명 영수증을 받아 저장하고,
   *    공개키(reward-key.json)로 브라우저에서 검증한다(https 보안 컨텍스트 → crypto.subtle 사용 가능).
   *  · 표시용 미러일 뿐이고, 실제 보상은 오라클 서버 원장 + 서명 영수증만 권위있다.
   * ─────────────────────────────────────────────────────────────────────────── */
  const RECEIPT_KEY = "study_lab_reward_receipt_v1";
  const REWARD_KEY_URL = "reward-key.json";
  const RewardReceipt = (function () {
    function b64ToBytes(b64) {
      let s = String(b64 || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      const bin = atob(s), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    function utf8Bytes(str) {
      if (window.TextEncoder) return new TextEncoder().encode(str);
      const escs = unescape(encodeURIComponent(str)), out = new Uint8Array(escs.length);
      for (let i = 0; i < escs.length; i++) out[i] = escs.charCodeAt(i);
      return out;
    }
    function canonicalJson(v) {
      if (v === null || typeof v !== "object") return JSON.stringify(v);
      if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
      return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canonicalJson(v[k]); }).join(",") + "}";
    }
    function normalize(raw) {
      if (!raw || typeof raw !== "object") return null;
      const rc = raw.receipt && typeof raw.receipt === "object" ? raw.receipt : raw;
      const p = rc.payload && typeof rc.payload === "object" ? rc.payload : null;
      if (!p || typeof rc.signature !== "string" || !rc.signature) return null;
      return {
        v: 1, seq: Math.max(0, Math.floor(Number(p.seq) || 0)),
        receipt: { payload: p, signature: rc.signature },
        verified: raw.verified === true, verified_at: Math.max(0, Math.floor(Number(raw.verified_at) || 0)),
        fingerprint: String(raw.fingerprint || ""), error: String(raw.error || "")
      };
    }
    function load() {
      try { return normalize(JSON.parse(localStorage.getItem(RECEIPT_KEY) || "null")); } catch (e) { return null; }
    }
    function save(v) { try { if (v) localStorage.setItem(RECEIPT_KEY, JSON.stringify(v)); } catch (e) { /* 저장소 차단 */ } }
    function verify(rcpt) {
      return new Promise(function (resolve) {
        try {
          if (!(window.crypto && window.crypto.subtle && window.crypto.subtle.verify)) { resolve({ ok: false, why: "no_webcrypto", fingerprint: "" }); return; }
          fetch(REWARD_KEY_URL + "?t=" + Date.now(), { cache: "no-store" }).then(function (res) {
            if (!res.ok) throw new Error("no_key");
            return res.json();
          }).then(function (keyJson) {
            const pem = String((keyJson || {}).pem || "");
            const der = b64ToBytes(pem.replace(/-----[^-]+-----/g, ""));
            return crypto.subtle.importKey("spki", der.buffer, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]).then(function (key) {
              return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64ToBytes(rcpt.receipt.signature), utf8Bytes(canonicalJson(rcpt.receipt.payload))).then(function (ok) {
                resolve({ ok: !!ok, why: ok ? "" : "signature_mismatch", fingerprint: String((keyJson || {}).fingerprint_sha256 || "") });
              });
            });
          }).catch(function (e) { resolve({ ok: false, why: (e && e.message) || "verify_error", fingerprint: "" }); });
        } catch (e) { resolve({ ok: false, why: "verify_error", fingerprint: "" }); }
      });
    }
    function handleHash() {
      const h = String(location.hash || "").replace(/^#/, "");
      if (!h || h.indexOf("reward_receipt=") === -1) return false;
      let val = "";
      h.split("&").forEach(function (part) { if (part.indexOf("reward_receipt=") === 0) val = part.slice("reward_receipt=".length); });
      if (!val) return false;
      try {
        const obj = JSON.parse(new TextDecoder().decode(b64ToBytes(val)));
        const st0 = normalize({ seq: obj && obj.payload ? obj.payload.seq : 0, receipt: obj, verified: false, verified_at: Date.now(), fingerprint: "" });
        if (st0) {
          save(st0);
          verify(st0).then(function (r) {
            const cur = load();
            if (!cur || cur.seq !== st0.seq || cur.receipt.signature !== st0.receipt.signature) return;
            cur.verified = !!r.ok; cur.verified_at = Date.now(); cur.fingerprint = r.fingerprint || "";
            cur.error = r.ok ? "" : (r.why || "invalid");
            save(cur);
            try { window.dispatchEvent(new CustomEvent("rewardreceipt:updated", { detail: { verified: cur.verified, seq: cur.seq } })); } catch (e) { /* */ }
            try { if (typeof renderPocaStrip === "function") renderPocaStrip(); } catch (e) { /* */ }
          });
        }
      } catch (e) { /* 잘못된 해시는 무시 */ }
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* */ }
      return true;
    }
    return { KEY: RECEIPT_KEY, handleHash: handleHash, load: load };
  })();
  try { RewardReceipt.handleHash(); } catch (e) { /* */ }

  const App = {
    data: null, loadError: null,
    sets: [], cardMap: {}, allCards: [],
    state: null,
    ui: {
      tab: "home", view: "home",
      session: null, exam: null, blinker: null,
      examSetupCount: "20",
      awardQueue: [], award: null, modal: null,
      _lastView: null
    }
  };

  function defaultState() {
    return {
      v: 1, examDate: "", examTime: "", selected: [], cards: {}, customSets: [],
      poca: { streak: 0 },
      pref: { quizDir: "en2ko", clozeInput: "mc", caseInsensitive: true, typo: false, flashShowEx: false },
      stats: { answered: 0, correct: 0 },
      /* 진행 중인 학습 세션 스냅샷 — { updatedAt, data } · 완료/버리기는 data:null tombstone(updatedAt) */
      activeSession: { updatedAt: 0, data: null },
      resetAt: 0, updatedAt: 0
    };
  }
  function loadState() {
    const def = defaultState();
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(APP_KEY) || "null"); } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") return def;
    def.examDate = typeof raw.examDate === "string" ? raw.examDate : "";
    def.examTime = validExamTime(raw.examTime); // 없거나 잘못된 값 → ""(미설정 · 00:00 으로 계산)
    def.selected = Array.isArray(raw.selected) ? raw.selected.filter(function (x) { return typeof x === "string"; }) : [];
    def.cards = (raw.cards && typeof raw.cards === "object") ? raw.cards : {};
    def.customSets = Array.isArray(raw.customSets) ? raw.customSets : [];
    const streak = Math.floor(Number(raw.poca && raw.poca.streak) || 0);
    def.poca = { streak: clamp(streak, 0, Poca.PIECE_EVERY - 1) };
    if (raw.pref && typeof raw.pref === "object") Object.assign(def.pref, raw.pref);
    if (raw.stats && typeof raw.stats === "object") Object.assign(def.stats, raw.stats);
    def.activeSession = normalizeActiveSession(raw.activeSession);
    def.resetAt = Math.max(0, Math.floor(Number(raw.resetAt) || 0));
    def.updatedAt = Math.max(0, Math.floor(Number(raw.updatedAt) || 0));
    return def;
  }
  function saveState() {
    try { localStorage.setItem(APP_KEY, JSON.stringify(App.state)); } catch (e) { /* 저장소 차단 */ }
  }

  /* ── ▶ 이어하기 — 진행 중인 학습 세션 스냅샷 (omr_vocab_v1.activeSession → sync.js vocab.activeSession) ──
   *  · { updatedAt:ms, data:null|{ v:1, mode, title, source, ids, idx, correct, wrong, wrongIds, total, ... } }
   *  · 모드: flash·quiz·cloze·spell (깜빡이·모의시험은 App.ui.blinker / App.ui.exam — 기존처럼 저장 안 함)
   *  · 탭 전환(goTab)으로 지우지 않는다 — 세션 완료(마지막 카드 → 결과) 또는 [버리기] 때만
   *    data:null tombstone + 더 새로운 updatedAt 으로 비운다 (다른 기기에서 옛 세션이 되살아나지 않게)
   *  · 모든 변경(시작·채점·다음·종료)은 updatedAt 을 기존값+1 이상으로 단조 증가시켜 LWW 충돌을 없앤다. */
  const SESSION_MODES = ["flash", "quiz", "cloze", "spell"];
  function normalizeActiveSession(raw) {
    const out = { updatedAt: 0, data: null };
    if (!raw || typeof raw !== "object") return out;
    out.updatedAt = Math.max(0, Math.floor(Number(raw.updatedAt) || 0));
    const d = raw.data;
    if (!d || typeof d !== "object") return out;
    const mode = String(d.mode || "");
    if (SESSION_MODES.indexOf(mode) < 0) return out;
    if (!Array.isArray(d.ids)) return out;
    const ids = d.ids.slice(0, 3000).filter(function (x) { return typeof x === "string" && x; });
    if (!ids.length) return out;
    const idx = Math.floor(Number(d.idx));
    if (!isFinite(idx) || idx < 0 || idx >= ids.length) return out;
    const data = {
      v: 1, mode: mode,
      title: String(d.title == null ? "" : d.title).slice(0, 100) || (MODE_NAMES[mode] || "학습"),
      source: String(d.source == null ? "all" : d.source).slice(0, 24),
      ids: ids, idx: idx,
      correct: Math.max(0, Math.floor(Number(d.correct) || 0)),
      wrong: Math.max(0, Math.floor(Number(d.wrong) || 0)),
      wrongIds: Array.isArray(d.wrongIds) ? d.wrongIds.slice(0, 3000).filter(function (x) { return typeof x === "string" && x; }) : [],
      total: Math.max(0, Math.floor(Number(d.total) || 0))
    };
    if (data.total < data.correct + data.wrong) data.total = data.correct + data.wrong;
    if (mode === "quiz") data.dir = d.dir === "ko2en" ? "ko2en" : "en2ko";
    if (mode === "cloze") data.clozeInput = d.clozeInput === "type" ? "type" : "mc";
    if (d.hint) data.hint = true;
    if (d.firstHint) data.firstHint = true;
    if (d.input) data.input = String(d.input).slice(0, 160);
    if (d.answered) {
      data.answered = true; data.correctNow = !!d.correctNow;
      const pk = Math.floor(Number(d.picked));
      if (isFinite(pk) && pk >= 0) data.picked = pk;
      if (Array.isArray(d.options) && d.options.length && (mode === "quiz" || (mode === "cloze" && data.clozeInput !== "type"))) {
        const opts = d.options.slice(0, 6).filter(function (o) { return o && typeof o === "object"; }).map(function (o) {
          return { text: String(o.text == null ? "" : o.text).slice(0, 160), correct: !!o.correct };
        });
        if (opts.length) data.options = opts;
      }
      if (d.note) data.note = String(d.note).slice(0, 160);
    }
    out.data = data;
    return out;
  }
  /* App.state.activeSession.data (검증된 스냅샷) — 없으면 null */
  function savedSessionData() {
    if (!App.state) return null;
    return normalizeActiveSession(App.state.activeSession).data;
  }
  /* 지금 복원 가능한(미완료 · 카드 데이터 로드됨 · 모든 id 존재) 스냅샷 — 없으면 null */
  function resumableSession() {
    const d = savedSessionData();
    if (!d) return null;
    if (!App.allCards || !App.allCards.length) return null; /* 카드 데이터 로드 전 */
    for (let i = 0; i < d.ids.length; i++) if (!App.cardMap[d.ids[i]]) return null;
    return d;
  }
  /* 현재 App.ui.session → 저장용 스냅샷(작게) */
  function sessionSnapshotOf(s) {
    if (!s || s.finished) return null;
    const ids = Array.isArray(s.queue) ? s.queue.slice() : [];
    if (!ids.length || !(s.idx >= 0 && s.idx < ids.length)) return null;
    const snap = {
      v: 1, mode: s.mode, title: String(s.title || ""), source: String(s.source || "all"),
      ids: ids, idx: s.idx, correct: s.correctCount || 0, wrong: s.wrongCount || 0,
      wrongIds: Array.isArray(s.wrongIds) ? s.wrongIds.slice() : [],
      total: Array.isArray(s.record) ? s.record.length : 0
    };
    if (s.showHint) snap.hint = true;
    if (s.firstHint) snap.firstHint = true;
    if (s.answerInput) snap.input = String(s.answerInput).slice(0, 120);
    if (s.mode === "quiz") snap.dir = (s.prompt && s.prompt.dir) || (App.state.pref.quizDir === "ko2en" ? "ko2en" : "en2ko");
    else if (s.mode === "cloze") snap.clozeInput = s.clozeInput === "type" ? "type" : "mc";
    if (s.answered) {
      snap.answered = true; snap.correctNow = !!s.correct;
      if (s.picked != null) snap.picked = s.picked;
      if (s.options && (s.mode === "quiz" || (s.mode === "cloze" && s.clozeInput !== "type"))) {
        snap.options = s.options.map(function (o) { return { text: String(o.text || ""), correct: !!o.correct }; });
      }
      if (s.typedNote) snap.note = String(s.typedNote);
    }
    return normalizeActiveSession({ updatedAt: 1, data: snap }).data;
  }
  function setActiveSessionData(snap) {
    if (!App.state) return;
    const prev = Math.max(0, Math.floor(Number(App.state.activeSession && App.state.activeSession.updatedAt) || 0));
    const at = Math.max(Date.now(), prev + 1); /* 단조 증가 — 같은 ms 충돌로 tombstone 이 지거나 옛 세션이 되살아나지 않게 */
    App.state.activeSession = { updatedAt: at, data: snap ? normalizeActiveSession({ updatedAt: 1, data: snap }).data : null };
    saveState();
  }
  /* 세션 진행 상태를 저장 — 스냅샷이 유효할 때만 갱신 */
  function saveActiveSessionFromUi(s) {
    const snap = sessionSnapshotOf(s);
    if (snap) setActiveSessionData(snap);
    return !!snap;
  }
  /* 세션 완료·버리기·초기화 — data:null tombstone */
  function clearActiveSession() { setActiveSessionData(null); }
  function restoreSession(d) {
    if (!d) return false;
    stopBlinker(); stopExamTimer();
    const s = makeSession(d.mode, d.ids.slice(), { title: d.title, source: d.source });
    s.idx = d.idx;
    s.correctCount = d.correct; s.wrongCount = d.wrong;
    s.wrongIds = d.wrongIds.slice();
    s.record = [];
    for (let i = 0; i < d.total; i++) s.record.push({ cardId: "", correct: false });
    if (d.mode === "cloze") s.clozeInput = d.clozeInput === "type" ? "type" : "mc";
    buildQuestion(s);
    if (d.mode === "quiz") {
      s.prompt = { dir: d.dir === "ko2en" ? "ko2en" : "en2ko" };
      if (d.answered && d.options && d.options.length) s.options = d.options.map(function (o) { return { text: o.text, correct: !!o.correct }; });
    } else if (d.mode === "cloze" && d.clozeInput !== "type") {
      if (d.answered && d.options && d.options.length) s.options = d.options.map(function (o) { return { text: o.text, correct: !!o.correct }; });
    }
    if (d.input) s.answerInput = d.input;
    if (d.hint) s.showHint = true;
    if (d.firstHint) s.firstHint = true;
    if (d.answered) {
      s.answered = true; s.correct = !!d.correctNow;
      s.picked = (d.picked == null ? null : d.picked);
      s.typedNote = d.note || "";
    }
    App.ui.session = s; App.ui.exam = null;
    App.ui.view = "session"; App.ui.tab = "learn";
    render();
    try { window.scrollTo(0, 0); } catch (e) { /* */ }
    return true;
  }
  function resumeSession() {
    const d = resumableSession();
    if (!d) { toast("이어서 할 학습이 없어요."); render(); return; }
    restoreSession(d);
  }
  function discardSession() {
    const had = !!savedSessionData();
    clearActiveSession();
    if (App.ui.view === "session") { App.ui.session = null; App.ui.view = "learnMenu"; App.ui.tab = "learn"; }
    render();
    if (had) toast("이어하기를 버렸어요 · 지금까지 푼 FSRS 기록은 남아 있어요");
  }
  /* ▶ 이어하기 카드/배너 — 계획(home) · 학습 메뉴에서 표시 */
  function resumeBannerHTML(d, compact) {
    if (!d) return "";
    const total = d.ids.length, cur = Math.min(d.idx + 1, total);
    const pct = total ? Math.round(d.idx / total * 100) : 0;
    const modeLabel = MODE_NAMES[d.mode] || d.mode;
    return '<section class="card resume-card' + (compact ? ' compact' : '') + '" aria-label="이어하기">' +
      '<button type="button" class="resume-main" data-act="resumeSession" aria-label="이어하기 — ' + esc(d.title) + ' (' + cur + '/' + total + ')">' +
        '<span class="ri" aria-hidden="true">▶</span>' +
        '<span class="rb"><b>이어하기 — ' + esc(d.title) + ' (' + cur + '/' + total + ')</b>' +
        '<small>' + esc(modeLabel) + ' · ✓ ' + d.correct + ' ✗ ' + d.wrong + ' · 누르면 바로 이어서 풀어요</small></span>' +
      '</button>' +
      '<span class="resume-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '<button type="button" class="resume-drop" data-act="discardSession" aria-label="이어하기 버리기">× 버리기</button>' +
    '</section>';
  }

  /* ── 📖 비퀴즈 암기 리스트 별표 저장소 (hamboka.list.stars) ──
   *  · omr_vocab_v1(FSRS·진도) / study_lab_poca_v1 / study_lab_time_v1 / 시청권 영수증과 완전히 분리된 로컬 키.
   *  · ☁ sync.js 의 progress.json(listStars)으로 기기 간 동기화 — 단어별 {v:1|0, t:ms} mark.
   *    해제(v:0)도 tombstone 으로 남겨 옛 기기의 별표가 되살아나지 않게 하고,
   *    학습 기록 초기화(resetProgress) 때는 resetAt tombstone 을 남겨 양쪽 기기의 별표를 깨끗이 비운다.
   *  · 이전 형식({v:1, ids:{id:1}, updatedAt})도 그대로 읽는다.
   *  · 리스트에서 스크롤·탭(펼치기)·별표만 해서는 FSRS·포카 조각·공부 시간·시청권이 변하지 않는다. */
  const ListStore = (function () {
    const KEY = LIST_STAR_KEY;
    function parse() {
      const st = { marks: {}, resetAt: 0, updatedAt: 0 };
      try {
        const raw = JSON.parse(localStorage.getItem(KEY) || "null");
        if (!raw || typeof raw !== "object") return st;
        st.resetAt = Math.max(0, Math.floor(Number(raw.resetAt) || 0));
        st.updatedAt = Math.max(0, Math.floor(Number(raw.updatedAt) || 0));
        if (raw.marks && typeof raw.marks === "object") {
          Object.keys(raw.marks).forEach(function (id) {
            const m = raw.marks[id];
            if (!m || typeof m !== "object") return;
            st.marks[id] = { v: m.v ? 1 : 0, t: Math.max(0, Math.floor(Number(m.t) || 0)) };
          });
        } else if (raw.ids && typeof raw.ids === "object") { // 이전 형식 호환
          Object.keys(raw.ids).forEach(function (id) { if (raw.ids[id]) st.marks[id] = { v: 1, t: st.updatedAt }; });
        }
      } catch (e) { /* 손상된 값은 빈 별표로 */ }
      return st;
    }
    function persist(st) {
      try {
        localStorage.setItem(KEY, JSON.stringify({ v: 1, marks: st.marks, resetAt: st.resetAt, updatedAt: st.updatedAt }));
      } catch (e) { /* 저장소 차단 */ }
    }
    function isOn(st, id) {
      const m = st.marks[id];
      return !!(m && m.v === 1 && !(st.resetAt > 0 && !(m.t > st.resetAt)));
    }
    function load() {
      const st = parse();
      const ids = {};
      Object.keys(st.marks).forEach(function (id) { if (isOn(st, id)) ids[id] = 1; });
      return ids;
    }
    function toggle(id) {
      if (!id) return false;
      const st = parse();
      const on = !isOn(st, id);
      const now = Math.max(Date.now(), st.resetAt + 1); // 초기화 직후 같은 ms 에도 새 별표는 t > resetAt
      st.marks[id] = { v: on ? 1 : 0, t: now };
      st.updatedAt = now;
      persist(st);
      return on;
    }
    function reset(t) {
      const now = Math.max(0, Math.floor(Number(t) || Date.now()));
      persist({ marks: {}, resetAt: now, updatedAt: now });
    }
    function clear() { try { localStorage.removeItem(KEY); } catch (e) { /* */ } }
    return { KEY: KEY, load: load, toggle: toggle, reset: reset, clear: clear };
  })();

  /* ── 토스트 ── */
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 1900);
  }

  /* ── 인덱스 ── */
  function rebuildIndex() {
    const builtin = (App.data && Array.isArray(App.data.sets) ? App.data.sets : []).map(function (s) {
      if (!s._annotated) {
        s.cards.forEach(function (c) { c.setId = s.id; c.setName = s.name; c.setDay = s.day; c.custom = false; });
        s._annotated = true;
      }
      return s;
    });
    const custom = (App.state.customSets || []).map(function (s) {
      s.custom = true;
      (s.cards || []).forEach(function (c) { c.setId = s.id; c.setName = s.name; c.custom = true; });
      return s;
    });
    App.sets = builtin.concat(custom);
    App.cardMap = {}; App.allCards = [];
    App.sets.forEach(function (s) {
      s.cardCount = (s.cards || []).length;
      s.cards.forEach(function (c) { App.cardMap[c.id] = c; App.allCards.push(c); });
    });
  }
  function selectedSets() { return App.sets.filter(function (s) { return App.state.selected.indexOf(s.id) >= 0; }); }
  function selectedCards() {
    const out = [];
    selectedSets().forEach(function (s) { (s.cards || []).forEach(function (c) { out.push(c); }); });
    return out;
  }
  function recOf(card) {
    const r = App.state.cards[card.id];
    return Object.assign({ id: card.id }, r || {});
  }
  function selectedRecs() { return selectedCards().map(recOf); }
  function examRefAt(now) {
    const ms = parseExamStart(App.state.examDate, App.state.examTime);
    if (ms == null) return null;
    return ms > now ? ms : null; // 시험 시작 전이면 '시험 시각 예측' 기준 — 시험 시작 후에는 지금 기준
  }
  function gradeCard(card, g) {
    const now = Date.now();
    const prev = App.state.cards[card.id] || null;
    const next = FSRS.grade(prev, g, now, examRefAt(now));
    App.state.cards[card.id] = next;
    saveState();
    return next;
  }

  /* =====================================================================
   * 5. 포카(조각) 연동 — 상단 진행 바 · 획득 팝업
   * ===================================================================== */
  function noteAnswer(correct) {
    App.state.stats.answered = (App.state.stats.answered || 0) + 1;
    if (correct) {
      App.state.stats.correct = (App.state.stats.correct || 0) + 1;
      const r = Poca.recordCorrect(App.state.poca.streak);
      App.state.poca.streak = r.streak;
      if (r.piece) enqueueAward(r.piece);
    }
    saveState();
    renderPocaStrip();
  }
  function enqueueAward(piece) {
    App.ui.awardQueue.push(piece);
    if (!App.ui.award) showNextAward();
    else renderModals();
  }
  function showNextAward() {
    App.ui.award = App.ui.awardQueue.length ? App.ui.awardQueue.shift() : null;
    renderModals();
  }
  function closeAward() {
    App.ui.award = null;
    showNextAward();
  }
  function renderPocaStrip() {
    const el = document.getElementById("pocaStrip");
    if (!el || !App.state) return;
    const streak = App.state.poca.streak || 0;
    const pct = Math.round(streak / Poca.PIECE_EVERY * 100);
    const sum = Poca.summary();
    const tin = TimeReward.ticketInfo(sum.completed);
    el.className = "poca-strip";
    el.innerHTML =
      '<span class="ps-label">🃏 포카 조각까지</span>' +
      '<span class="ps-count">' + streak + '/' + Poca.PIECE_EVERY + '</span>' +
      '<span class="ps-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '<a class="ps-binder" href="' + STUDY_LAB_URL + '" target="_blank" rel="noopener">바인더 ' + sum.completed + '장' + (sum.special ? ' ★' + sum.special : '') + ' →</a>' +
      '<a class="ps-reward" href="' + TimeReward.rewardLinkURL(sum.completed) + '" aria-label="보상센터 열기 — 영상 시청권 ' + tin.balance + '장">🎬 영상 시청권 ' + tin.balance + '장 · 보상센터 →</a>' +
      (function () {
        // 정상 검증(verified) 배지는 평소 UI에 표시하지 않는다 — 위조·불일치 경고만 노출.
        const rc = RewardReceipt.load();
        if (rc && rc.receipt && rc.verified === false) return '<span class="ps-signed bad">⚠️ 영수증 서명 불일치 — 보상 미반영</span>';
        return '';
      })();
  }
  function awardModalHTML(a) {
    const card = Poca.cardById(a.card) || Poca.cardOf(a.member, a.season || "s1") || Poca.memberById(a.member);
    if (!card) return "";
    const justDone = !!a.completed;
    const dupGained = !!a.duplicate;
    const sp = !!a.special && (justDone || dupGained || Poca.isSpecialCard(card.id));
    const lit = justDone || dupGained ? 4 : a.progress;
    const fresh = justDone ? 3 : dupGained ? -1 : a.progress - 1;
    const seasonTag = card.seasonTag || (card.season === "s2" ? "S2" : "S1");
    const seasonName = (card.seasonLabel || (card.season === "s2" ? "시즌 2" : "시즌 1")) + " · " + (card.seasonTitle || (card.season === "s2" ? "7TH YEAR" : "Perfect Storm"));
    let cells = "";
    for (let i = 0; i < 4; i++) {
      const open = i < lit;
      cells += '<span class="aw-cell q' + i + (open ? ' open' : '') + (i === fresh ? ' fresh' : '') + '">' + (open ? "" : "🔒") + '</span>';
    }
    let dots = "";
    for (let i = 0; i < 4; i++) dots += '<i class="' + (i < lit ? "on" : "") + '"></i>';
    /* 문구는 세 경우를 엄격히 분리한다 — 미완성 새 조각(1/4~3/4)에는 여분 중복 안내를 붙이지 않고,
       완성(4/4)·여분 중복(+1)에만 여분 중복 안내를 쓴다. */
    const dupCount = Math.max(0, Math.floor(Number(a.dupCount) || 0));
    const dupReady = dupGained && dupCount >= 4;
    const dupHint = dupReady
      ? (sp ? "여분 중복 " + dupCount + "개 — 🔁 교환 가능!" : "여분 중복 " + dupCount + "개 — 4개 모았어! ✨ 스페셜 업그레이드 or 🔁 교환 가능!")
      : (sp ? "여분 중복 조각 +1! 4개 모으면 🔁 교환" : "여분 중복 조각 +1! 4개 모으면 ✨ 스페셜 업그레이드 or 🔁 교환");
    const kicker = justDone ? "🎊 포카 완성!" : dupGained ? "✨ 여분 중복 조각!" : "🎉 새 포카 조각!";
    const progText = justDone ? "완성! 4/4" : dupGained ? ("여분 중복 +1 · 총 " + dupCount + "개") : (a.progress + "/4 조각");
    const subText = justDone
      ? "완성 카드로 도감 등록! 이 카드 조각이 더 나오면 여분 중복 +1 · 4개 모으면 스페셜 업그레이드 or 교환"
      : dupGained ? dupHint
        : "다음 조각까지 " + (4 - a.progress) + "개 · 4조각 모으면 포카 1장 완성!";
    const banner = justDone
      ? '✦ 4조각을 모아 <b>' + esc(card.name) + '</b> ' + esc(seasonTag) + ' 포카 1장 완성! ✦'
      : dupGained ? dupHint : "";
    return '<div class="modal-ov" data-act="awardBg">' +
      '<div class="modal award-modal g-' + card.cls + (dupGained ? " is-duplicate" : "") + (sp ? " is-special" : "") + '" role="dialog" aria-modal="true" aria-label="포카 조각 획득" style="--poca-img:url(\'' + card.img + '\')">' +
      '<div class="aw-kicker">' + kicker + '</div>' +
      '<div class="aw-season"><span class="aw-season-chip ' + card.season + '">' + esc(seasonTag) + '</span> ' + esc(seasonName) + '</div>' +
      '<div class="aw-art' + (justDone || dupGained ? " complete" : "") + (sp ? " special" : "") + '" aria-hidden="true">' + cells + (justDone || dupGained ? '<span class="aw-holo"></span>' : "") + (sp ? '<span class="aw-special-badge">★ SPECIAL</span>' : "") + '</div>' +
      '<div class="aw-name">' + esc(card.name) + '<span class="aw-grade">' + esc(card.grade) + '</span></div>' +
      '<div class="aw-meta">출현 확률 ' + card.prob + '% · ' + esc(a.code) + ' 보상</div>' +
      '<div class="aw-prog' + (justDone ? " done" : "") + '">' + progText + '</div>' +
      '<div class="aw-dots" aria-hidden="true">' + dots + '</div>' +
      '<div class="aw-sub">' + subText + '</div>' +
      (banner ? '<div class="aw-banner">' + banner + '</div>' : "") +
      '<div class="aw-actions">' +
      '<a class="btn ghost small" href="' + STUDY_LAB_URL + '" target="_blank" rel="noopener">🃏 study-lab 바인더</a>' +
      '<button class="btn primary small" data-act="closeAward">계속 풀기</button>' +
      '</div></div></div>';
  }

  /* =====================================================================
   * 6. 문제 생성 헬퍼
   * ===================================================================== */
  function meaningText(c) { return c.meaning || c.core || c.word; }
  function quizPool(card) {
    let pool = selectedCards().filter(function (c) { return c.id !== card.id; });
    if (pool.length < 3) pool = App.allCards.filter(function (c) { return c.id !== card.id; });
    return pool;
  }
  function buildOptions(card, dir, pool) {
    const correctText = dir === "ko2en" ? card.word : meaningText(card);
    const seen = {}; seen[correctText] = 1;
    const chosen = [];
    const list = shuffle(pool || quizPool(card));
    const prefer = dir === "en2ko" && card.pos ? list.filter(function (c) { return c.pos === card.pos; }) : [];
    function take(arr) {
      for (let i = 0; i < arr.length && chosen.length < 3; i++) {
        const c = arr[i];
        if (c.id === card.id) continue;
        const t = dir === "ko2en" ? c.word : meaningText(c);
        if (!t || seen[t]) continue;
        seen[t] = 1; chosen.push(t);
      }
    }
    take(prefer);
    if (chosen.length < 3) take(list);
    if (chosen.length < 3) take(shuffle(App.allCards.filter(function (c) { return c.id !== card.id; })));
    const opts = chosen.slice(0, 3).map(function (t) { return { text: t, correct: false }; });
    opts.push({ text: correctText, correct: true });
    return shuffle(opts);
  }
  function buildClozeOptions(card, pool) {
    const correctText = card.target || card.word;
    const seen = {}; seen[String(correctText).toLowerCase()] = 1;
    const chosen = [];
    const list = shuffle((pool || quizPool(card)).concat(App.allCards));
    for (let i = 0; i < list.length && chosen.length < 3; i++) {
      const c = list[i];
      if (c.id === card.id) continue;
      const t = c.target || c.word;
      if (!t || seen[String(t).toLowerCase()]) continue;
      seen[String(t).toLowerCase()] = 1; chosen.push(t);
    }
    const opts = chosen.map(function (t) { return { text: t, correct: false }; });
    opts.push({ text: correctText, correct: true });
    return shuffle(opts);
  }
  function maskExample(card) {
    const ex = card.example || "";
    const t = card.target || card.word || "";
    if (!ex) return "______";
    try {
      const re = new RegExp("\\b" + escapeReg(t) + "\\b", "i");
      if (re.test(ex)) return ex.replace(re, "______");
      const re2 = new RegExp("\\b" + escapeReg(card.word || t) + "[a-z]*\\b", "i");
      if (re2.test(ex)) return ex.replace(re2, "______");
    } catch (e) { /* ignore */ }
    return ex + " ( ______ )";
  }
  function highlightExample(card) {
    const ex = esc(card.example || "");
    const t = card.target || card.word || "";
    if (!ex || !t) return ex;
    try {
      const re = new RegExp("\\b" + escapeReg(t) + "\\b", "i");
      if (re.test(ex)) return ex.replace(re, function (m) { return "<b>" + m + "</b>"; });
      const re2 = new RegExp("\\b" + escapeReg(card.word || t) + "[a-z]*\\b", "i");
      if (re2.test(ex)) return ex.replace(re2, function (m) { return "<b>" + m + "</b>"; });
    } catch (e) { /* ignore */ }
    return ex;
  }
  function meaningTagsHTML(card) {
    let h = "";
    if (card.syn && card.syn.length) h += card.syn.map(function (s) { return '<span class="tag">= ' + esc(s) + '</span>'; }).join("");
    if (card.ant && card.ant.length) h += card.ant.map(function (a) {
      const w = typeof a === "string" ? a : a.word;
      const g = typeof a === "string" ? "" : (a.gloss || "");
      return '<span class="tag ant">↔ ' + esc(w) + (g ? " (" + esc(g) + ")" : "") + '</span>';
    }).join("");
    return h;
  }
  function detailHTML(card, extra) {
    let h = '<div class="fb-row"><span class="fb-label">뜻</span><b>' + esc(card.meaning) + '</b></div>';
    const tags = meaningTagsHTML(card);
    if (tags) h += '<div class="fc-tags" style="justify-content:flex-start">' + tags + '</div>';
    if (extra) h += '<div class="fb-row">' + extra + '</div>';
    if (card.example) h += '<div class="fb-row fb-ex"><span class="fb-label">예문</span>' + highlightExample(card) + '<div class="fc-exko">' + esc(card.exampleKo || "") + '</div></div>';
    else if (card.exampleKo) h += '<div class="fb-row"><span class="fb-label">해석</span>' + esc(card.exampleKo) + '</div>';
    return h;
  }
  function normStr(s, ci) { s = String(s == null ? "" : s).trim(); return ci ? s.toLowerCase() : s; }
  function checkSpelling(card, val) {
    const pref = App.state.pref || {};
    const ci = pref.caseInsensitive !== false;
    const v = normStr(val, ci), w = normStr(card.word, ci);
    if (!v) return { correct: false };
    if (v === w) return { correct: true };
    if (pref.typo && w.length >= 4 && Math.abs(v.length - w.length) <= 1 && levenshtein(v, w) <= 1) return { correct: true, typo: true };
    return { correct: false };
  }
  function checkClozeTyped(card, val) {
    const pref = App.state.pref || {};
    const ci = pref.caseInsensitive !== false;
    const v = normStr(val, ci);
    if (!v) return { correct: false };
    const targets = [card.target, card.word].filter(Boolean);
    for (let i = 0; i < targets.length; i++) {
      if (normStr(targets[i], ci) === v) {
        const baseOnly = card.target && card.word && normStr(card.target, ci) !== normStr(card.word, ci) && normStr(card.target, ci) !== v;
        return { correct: true, base: !!baseOnly };
      }
    }
    if (pref.typo) {
      for (let i = 0; i < targets.length; i++) {
        const t = normStr(targets[i], ci);
        if (t.length >= 4 && Math.abs(v.length - t.length) <= 1 && levenshtein(v, t) <= 1) return { correct: true, typo: true };
      }
    }
    return { correct: false };
  }

  /* =====================================================================
   * 7. 세션(플래시카드 · 4지선다 · 예문 빈칸 · 받아쓰기)
   * ===================================================================== */
  function makeSession(mode, ids, opts) {
    const o = opts || {};
    return {
      mode: mode, queue: ids.slice(), idx: 0,
      revealed: false, picked: null, answered: false, correct: false,
      correctCount: 0, wrongCount: 0, wrongIds: [], record: [],
      showHint: false, firstHint: false, answerInput: "", typedNote: "",
      options: null, prompt: null,
      clozeInput: (App.state.pref.clozeInput === "type") ? "type" : "mc",
      title: o.title || MODE_NAMES[mode] || "학습",
      source: o.source || "all",
      finished: false
    };
  }
  function currentCard(s) { return s && s.queue && s.queue[s.idx] != null ? App.cardMap[s.queue[s.idx]] : null; }
  function buildQuestion(s) {
    const card = currentCard(s);
    s.revealed = false; s.picked = null; s.answered = false; s.correct = false;
    s.showHint = false; s.firstHint = false; s.answerInput = ""; s.typedNote = "";
    s.options = null; s.prompt = null;
    if (!card) return;
    if (s.mode === "quiz") {
      const dir = App.state.pref.quizDir === "ko2en" ? "ko2en" : "en2ko";
      s.prompt = { dir: dir };
      s.options = buildOptions(card, dir, quizPool(card));
    } else if (s.mode === "cloze") {
      if (s.clozeInput === "type") s.prompt = { type: "type" };
      else { s.prompt = { type: "mc" }; s.options = buildClozeOptions(card, quizPool(card)); }
    } else if (s.mode === "spell") {
      s.prompt = { type: "spell" };
    }
  }
  function startSession(mode, ids, opts) {
    stopBlinker(); stopExamTimer();
    if (!ids || !ids.length) { toast("학습할 단어가 없어요. DAY를 먼저 체크해 주세요."); return; }
    const s = makeSession(mode, ids, opts);
    App.ui.session = s; App.ui.exam = null;
    App.ui.view = "session"; App.ui.tab = "learn";
    buildQuestion(s);
    saveActiveSessionFromUi(s); /* ▶ 이어하기 스냅샷 — 시작 위치(1/N)부터 저장 */
    render();
    window.scrollTo(0, 0);
  }
  function sessionNext() {
    const s = App.ui.session; if (!s) return;
    s.idx++;
    if (s.idx >= s.queue.length) { s.finished = true; clearActiveSession(); render(); window.scrollTo(0, 0); return; } /* 완료 → tombstone */
    buildQuestion(s);
    saveActiveSessionFromUi(s);
    render();
    window.scrollTo(0, 0);
  }
  function finishAnswer(s, card, correct, picked) {
    if (s.answered) return;
    s.answered = true; s.correct = correct; s.picked = picked;
    if (correct) s.correctCount++;
    else { s.wrongCount++; if (s.wrongIds.indexOf(card.id) < 0) s.wrongIds.push(card.id); }
    s.record.push({ cardId: card.id, correct: correct });
    gradeCard(card, correct ? 3 : 1);
    noteAnswer(correct);
    TimeReward.noteStudyAction("vocab", { type: s.mode || "quiz", card: card.id, correct: !!correct });
    saveActiveSessionFromUi(s); /* 채점 결과 화면(정답·오답·보기 순서)까지 그대로 복원할 수 있게 저장 */
    render();
  }
  function pickOption(i) {
    const s = App.ui.session; if (!s || s.answered || !s.options) return;
    const card = currentCard(s); const opt = s.options[i];
    if (!card || !opt) return;
    finishAnswer(s, card, !!opt.correct, i);
  }
  function submitTyped() {
    const s = App.ui.session; if (!s || s.answered) return;
    const card = currentCard(s); if (!card) return;
    const val = s.answerInput || "";
    if (!String(val).trim()) { toast("철자를 입력해 주세요"); return; }
    let res;
    if (s.mode === "spell") res = checkSpelling(card, val);
    else res = checkClozeTyped(card, val);
    s.typedNote = "";
    if (res.correct) {
      if (res.typo) s.typedNote = "오타 1글자 허용으로 정답 처리 — 철자를 다시 확인해요!";
      else if (res.base) s.typedNote = "기본형 정답 인정 — 빈칸의 실제 형태: " + (card.target || card.word);
    }
    finishAnswer(s, card, res.correct, null);
  }
  function toggleFlashReveal() {
    const s = App.ui.session;
    if (!s || s.mode !== "flash") return;
    s.revealed = !s.revealed;
    if (s.revealed) { render(); return; } /* 펼침(앞→뒤): 높이 증가 — 클램프 없음 */
    /* 접기(뒤→앞): 뜻·예문이 접혀 문서 높이가 줄고 scrollY 가 자동으로 당겨질 수 있다(클램프).
     * 그 변동을 "위로 스크롤"로 오판해 상단 세그먼트 바(#nav)가 튀어나오지 않도록
     * render 직전·직후에 스크롤 기준선을 다시 잡고 잠깐 가드한다. */
    navResetBaseline(NAV_FLIP_GUARD_MS);
    render();
    navResetBaseline(NAV_FLIP_GUARD_MS);
  }
  function flashGrade(g) {
    const s = App.ui.session; if (!s || s.mode !== "flash") return;
    const card = currentCard(s); if (!card) return;
    const now = Date.now();
    const examStart = examRefAt(now);
    const pv = FSRS.previewInfo(App.state.cards[card.id] || null, g, now, examStart);
    gradeCard(card, g);
    const correct = g >= 3;
    noteAnswer(correct); /* 🃏 플래시카드도 포카 조각 누적(streak)·stats 반영 — 알음/쉬움(g>=3)만 +1, 모름/어려움은 streak 유지 */
    TimeReward.noteStudyAction("vocab", { type: "flash", card: card.id, g: g, correct: correct });
    if (correct) s.correctCount++;
    else { s.wrongCount++; if (s.wrongIds.indexOf(card.id) < 0) s.wrongIds.push(card.id); }
    s.record.push({ cardId: card.id, correct: correct, g: g });
    let dueTxt;
    if (pv.clamped) dueTxt = "시험 전 (원래 " + fmtInterval(pv.naturalDays) + ")";
    else dueTxt = fmtInterval(pv.days) + " 후";
    s.idx++;
    if (s.idx >= s.queue.length) { s.finished = true; clearActiveSession(); render(); window.scrollTo(0, 0); revealNav(); return; } /* 완료 → tombstone */
    s.revealed = false;
    saveActiveSessionFromUi(s);
    /* 채점하면 다음 카드 '앞면'으로 바뀌며 카드 뒤(뜻·예문)가 접혀 문서 높이가 줄어든다.
     * 그때 브라우저가 scrollY 를 위로 클램프해도 onWindowScroll 이 "사용자가 위로 스크롤했다"고
     * 오판해 상단 세그먼트 바(#nav)가 튀어나오지 않도록, render 직전·직후에 스크롤 기준선을
     * 다시 잡고 레이아웃 전환이 끝날 만큼 잠깐 가드(NAV_GRADE_GUARD_MS)를 건다. */
    navResetBaseline(NAV_GRADE_GUARD_MS);
    render();
    navResetBaseline(NAV_GRADE_GUARD_MS);
    toast(card.word + " · 다음 복습 " + dueTxt);
  }
  function startPlan() {
    const now = Date.now();
    const recs = selectedRecs();
    if (!recs.length) { toast("시험 범위 DAY를 먼저 체크해 주세요."); return; }
    const plan = Plan.computePlan(recs, App.state.examDate, now, App.state.examTime);
    const q = Plan.queueFor(recs, plan, now);
    if (!q.ids.length) {
      if (plan.focus === "dday" || plan.focus === "d1" || plan.mastered >= plan.total) toast("🎉 오늘 할 복습·새 단어가 없어요! 모든 단어가 95%+예요.");
      else toast("오늘 플랜으로 할 단어가 없어요. 시험일을 확인해 주세요.");
      return;
    }
    let title = "오늘의 플랜";
    if (q.mode === "scan") title = (plan.focus === "dday") ? "D-DAY 최종 스캔" : "D-1 약점 압축 스캔";
    else if (q.mode === "weakfill") title = "약점 보충 스캔 (95% 미만)";
    startSession("flash", q.ids, { title: title, source: "plan" });
  }
  function startMode(mode) {
    if (mode === "exam") { goTab("exam"); return; }
    if (mode === "blinker") { startBlinkerSetup(); return; }
    const cards = selectedCards();
    if (!cards.length) { toast("시험 범위 DAY를 먼저 체크해 주세요."); return; }
    let ids = cards.map(function (c) { return c.id; });
    if (mode === "flash") {
      const now = Date.now();
      ids = Plan.priorityOrder(ids, buildStateMap(cards), now, examRefAt(now));
    } else if (mode === "cloze") {
      const withEx = cards.filter(function (c) { return !!c.example; });
      if (!withEx.length) { toast("예문이 있는 단어가 없어 빈칸 모드를 시작할 수 없어요."); return; }
      if (withEx.length < cards.length) toast("예문이 없는 " + (cards.length - withEx.length) + "개는 빈칸 모드에서 제외돼요.");
      ids = shuffle(withEx.map(function (c) { return c.id; }));
    } else {
      ids = shuffle(ids);
    }
    startSession(mode, ids, { title: MODE_NAMES[mode] });
  }
  function buildStateMap(cards) {
    const m = {};
    cards.forEach(function (c) { m[c.id] = App.state.cards[c.id] || {}; });
    return m;
  }

  /* =====================================================================
   * 8. 실전 모의시험
   * ===================================================================== */
  function buildExamQuestions(cards) {
    const types = ["en2ko", "cloze", "spell", "ko2en"];
    return cards.map(function (card, i) {
      let type = types[i % types.length];
      if (type === "cloze" && !card.example) type = "en2ko";
      const q = { cardId: card.id, type: type, options: null, correctAnswer: "" };
      if (type === "en2ko") { q.options = buildOptions(card, "en2ko", quizPool(card)); q.correctAnswer = meaningText(card); }
      else if (type === "ko2en") { q.options = buildOptions(card, "ko2en", quizPool(card)); q.correctAnswer = card.word; }
      else if (type === "cloze") { q.options = buildClozeOptions(card, quizPool(card)); q.correctAnswer = card.target || card.word; }
      else { q.correctAnswer = card.word; }
      return q;
    });
  }
  let examTimerId = null;
  function startExamTimer() {
    stopExamTimer();
    examTimerId = setInterval(function () {
      const ex = App.ui.exam;
      if (!ex || ex.finished) { stopExamTimer(); return; }
      const el = document.getElementById("examTimer");
      if (el) el.textContent = fmtDur(Date.now() - ex.startedAt);
    }, 500);
  }
  function stopExamTimer() { if (examTimerId) { clearInterval(examTimerId); examTimerId = null; } }
  function startExamFromCards(cards, title) {
    stopBlinker();
    const qs = buildExamQuestions(cards);
    App.ui.session = null;
    App.ui.exam = {
      questions: qs, answers: {}, idx: 0, picked: null, input: "",
      startedAt: Date.now(), finished: false, result: null, title: title || "실전 모의시험"
    };
    App.ui.view = "exam"; App.ui.tab = "exam";
    startExamTimer();
    render();
    window.scrollTo(0, 0);
  }
  function startExamFromSetup() {
    const cards = selectedCards();
    if (!cards.length) { toast("시험 범위 DAY를 먼저 체크해 주세요."); return; }
    const c = App.ui.examSetupCount;
    const n = c === "all" ? cards.length : Math.min(Number(c) || 20, cards.length);
    const picked = shuffle(cards).slice(0, n);
    startExamFromCards(picked, "실전 모의시험");
  }
  function examPick(i) {
    const ex = App.ui.exam; if (!ex || ex.finished) return;
    ex.picked = i;
    render();
  }
  function examNext() {
    const ex = App.ui.exam; if (!ex || ex.finished) return;
    const q = ex.questions[ex.idx];
    const card = App.cardMap[q.cardId];
    if (!card) { ex.idx++; render(); return; }
    let correct = false, your = "";
    if (q.type === "spell") {
      your = ex.input || "";
      if (!String(your).trim()) { toast("철자를 입력해 주세요"); return; }
      correct = checkSpelling(card, your).correct;
    } else {
      if (ex.picked == null) { toast("답을 선택해 주세요"); return; }
      const opt = q.options[ex.picked];
      your = opt.text;
      correct = !!opt.correct;
    }
    ex.answers[ex.idx] = { your: your, correct: correct };
    TimeReward.noteStudyAction("vocab", { type: "exam", card: card.id, correct: correct });
    if (ex.idx + 1 >= ex.questions.length) { finishExam(); return; }
    ex.idx++; ex.picked = null; ex.input = "";
    render();
    window.scrollTo(0, 0);
  }
  function finishExam() {
    const ex = App.ui.exam; if (!ex) return;
    ex.finished = true;
    stopExamTimer();
    const now = Date.now();
    let correctCount = 0;
    const wrong = [];
    ex.questions.forEach(function (q, i) {
      const a = ex.answers[i] || { your: "", correct: false };
      const card = App.cardMap[q.cardId];
      if (a.correct) correctCount++;
      else wrong.push({ q: q, a: a });
      if (card) gradeCard(card, a.correct ? 3 : 1);
      noteAnswer(!!a.correct);
    });
    ex.result = {
      total: ex.questions.length, correct: correctCount,
      score: ex.questions.length ? Math.round(correctCount / ex.questions.length * 100) : 0,
      timeMs: now - ex.startedAt, wrong: wrong
    };
    App.ui.view = "examResult"; App.ui.tab = "exam";
    render();
    window.scrollTo(0, 0);
  }
  function retryExamWrong() {
    const ex = App.ui.exam; if (!ex || !ex.result) return;
    const cards = ex.result.wrong.map(function (w) { return App.cardMap[w.q.cardId]; }).filter(Boolean);
    if (!cards.length) { toast("틀린 단어가 없어요!"); return; }
    startExamFromCards(shuffle(cards), "틀린 단어 재시험");
  }

  /* =====================================================================
   * 9. 깜빡이 (Blinker + TTS)
   * ===================================================================== */
  const BLINK_DURS = {
    slow: { 0: 1500, 1: 1900, 2: 3600 },
    normal: { 0: 950, 1: 1300, 2: 2600 },
    fast: { 0: 550, 1: 850, 2: 1800 }
  };
  function ttsAvailable() {
    return typeof window !== "undefined" && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance !== "undefined";
  }
  function speak(text, lang, rate) {
    if (!ttsAvailable() || !text) return;
    try {
      const synth = window.speechSynthesis;
      try { synth.cancel(); } catch (e) { /* */ }
      const u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = lang || "en-US";
      u.rate = rate || 1;
      synth.speak(u);
    } catch (e) { /* TTS 미지원/차단 → 시각 깜빡이만 */ }
  }
  function stopSpeak() { try { if (ttsAvailable()) window.speechSynthesis.cancel(); } catch (e) { /* */ } }
  function cleanForSpeech(s) {
    return String(s || "").replace(/\[[^\]]*\]/g, "").replace(/[①-⑳]/g, "").replace(/\(↔[^)]*\)/g, "").replace(/\(=[^)]*\)/g, "").trim();
  }
  function speakPhase(card, phase, on) {
    if (!on || !card) return;
    if (phase === 0) speak(card.word, "en-US", 0.95);
    else if (phase === 1) speak(cleanForSpeech(card.core || card.meaning), "ko-KR", 1.02);
    else if (phase === 2) speak(card.example || card.word, "en-US", 0.95);
  }
  function startBlinkerSetup() {
    stopBlinker(); stopExamTimer();
    const cards = selectedCards();
    if (!cards.length) { toast("시험 범위 DAY를 먼저 체크해 주세요."); return; }
    App.ui.session = null; App.ui.exam = null;
    App.ui.blinker = {
      running: false, ids: [], idx: 0, phase: 0, paused: false,
      speed: "normal", repeats: 1, tts: true, round: 1, token: 0, timer: null
    };
    App.ui.view = "blinker"; App.ui.tab = "learn";
    render(); window.scrollTo(0, 0);
  }
  function stopBlinker() {
    const b = App.ui.blinker;
    if (b) { b.running = false; b.token = (b.token || 0) + 1; if (b.timer) { clearTimeout(b.timer); b.timer = null; } }
    stopSpeak();
  }
  function blinkStart() {
    const b = App.ui.blinker; if (!b) return;
    const cards = selectedCards();
    if (!cards.length) { toast("선택된 단어가 없어요."); return; }
    b.ids = shuffle(cards.map(function (c) { return c.id; }));
    b.idx = 0; b.phase = 0; b.round = 1; b.paused = false; b.running = true; b.finished = false;
    b.token = (b.token || 0) + 1;
    render();
    blinkerTick(b.token);
  }
  function blinkerTick(token) {
    const b = App.ui.blinker;
    if (!b || !b.running || b.token !== token) return;
    if (b.paused) return;
    const card = App.cardMap[b.ids[b.idx]];
    if (!card) { stopBlinker(); return; }
    speakPhase(card, b.phase, b.tts);
    const dur = (BLINK_DURS[b.speed] || BLINK_DURS.normal)[b.phase] || 1000;
    b.timer = setTimeout(function () {
      const bb = App.ui.blinker;
      if (!bb || bb.token !== token || !bb.running || bb.paused) return;
      bb.phase++;
      if (bb.phase > 2) {
        bb.phase = 0; bb.idx++;
        if (bb.idx >= bb.ids.length) {
          bb.round++;
          if (bb.repeats !== 0 && bb.round > bb.repeats) { stopBlinker(); bb.running = false; bb.finished = true; render(); return; }
          bb.idx = 0;
        }
      }
      render();
      blinkerTick(token);
    }, dur);
  }
  function blinkTogglePause() {
    const b = App.ui.blinker; if (!b || !b.running) return;
    b.paused = !b.paused;
    if (b.paused) { if (b.timer) { clearTimeout(b.timer); b.timer = null; } stopSpeak(); }
    else { b.token = (b.token || 0) + 1; blinkerTick(b.token); }
    render();
  }
  function blinkStep(dir) {
    const b = App.ui.blinker; if (!b || !b.running) return;
    if (b.timer) { clearTimeout(b.timer); b.timer = null; }
    stopSpeak();
    b.idx = (b.idx + dir + b.ids.length) % b.ids.length;
    b.phase = 0;
    b.token = (b.token || 0) + 1;
    render();
    if (!b.paused) blinkerTick(b.token);
  }

  /* =====================================================================
   * 10. 가져오기 (텍스트/CSV 새 단어장)
   * ===================================================================== */
  function splitCSVLine(line) {
    const out = []; let cur = ""; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function parseImportText(text) {
    const lines = String(text || "").replace(/\r/g, "").split("\n");
    const out = [];
    lines.forEach(function (raw, li) {
      const line = raw.trim();
      if (!line || line.charAt(0) === "#" || line.indexOf("//") === 0) return;
      let cols = splitCSVLine(line);
      if (cols.length < 2) {
        if (line.indexOf("\t") >= 0) cols = line.split("\t");
        else {
          const m = line.match(/^(.+?)\s+[-–—:]\s+(.+)$/);
          if (m) cols = [m[1], m[2]];
        }
      }
      cols = cols.map(function (s) { return String(s || "").trim(); });
      if (cols.length < 2) return;
      const word = cols[0], meaning = cols[1], example = cols[2] || "", exampleKo = cols[3] || "";
      if (li === 0 && /^(word|단어|영어|english)$/i.test(word) && /(뜻|의미|meaning)/i.test(meaning)) return;
      if (!word || !meaning) return;
      out.push({ word: word, meaning: meaning, example: example, exampleKo: exampleKo });
    });
    return out;
  }
  function parseMeaningLite(meaning) {
    const m = String(meaning || "");
    const pos = (m.match(/\[([가-힣]+)\]/) || [])[1] || "";
    const syn = [];
    const ant = [];
    let mm;
    const reSyn = /\(\s*=\s*([^)]+)\)/g;
    while ((mm = reSyn.exec(m))) {
      mm[1].split(/[,;/]/).forEach(function (t) { t = t.trim(); if (t) syn.push(t); });
    }
    const reAnt = /\(\s*↔\s*([^)]+)\)/g;
    while ((mm = reAnt.exec(m))) {
      const seg = mm[1];
      const idx = seg.indexOf(":");
      ant.push({ word: idx >= 0 ? seg.slice(0, idx).trim() : seg.trim(), gloss: idx >= 0 ? seg.slice(idx + 1).trim() : "" });
    }
    let core = m.replace(/\(\s*↔[^)]*\)/g, "").replace(/\(\s*=[^)]*\)/g, "").replace(/\[[가-힣]+\]\s*/g, "").replace(/\s+/g, " ").trim();
    return { pos: pos, core: core, syn: syn, ant: ant };
  }
  function guessTarget(example, word) {
    if (!example) return word;
    const w = String(word || "").trim();
    try {
      const stem = w.replace(/[aeiouy]+$/i, "");
      const re = new RegExp("\\b(" + escapeReg(stem || w) + "[a-z]*)\\b", "i");
      const m = example.match(re);
      if (m) return m[1];
      const re2 = new RegExp("\\b" + escapeReg(w) + "\\b", "i");
      const m2 = example.match(re2);
      if (m2) return m2[0];
    } catch (e) { /* */ }
    return w;
  }
  function doImport() {
    const nameEl = document.getElementById("importName");
    const textEl = document.getElementById("importText");
    const name = (nameEl && nameEl.value || "").trim() || ("가져온 단어장 " + (App.state.customSets.length + 1));
    const parsed = parseImportText(textEl ? textEl.value : "");
    if (!parsed.length) { toast("단어를 한 개 이상 인식하지 못했어요. '단어, 뜻' 형식으로 붙여넣어 주세요."); return; }
    const cid = "custom" + Date.now().toString(36);
    const cards = parsed.map(function (c, i) {
      const pm = parseMeaningLite(c.meaning);
      return {
        id: cid + "-" + (i + 1), word: c.word, meaning: c.meaning, pos: pm.pos, posAll: pm.pos ? [pm.pos] : [],
        core: pm.core, syn: pm.syn, ant: pm.ant, example: c.example, target: guessTarget(c.example, c.word),
        exampleKo: c.exampleKo, setId: cid, setName: name, custom: true
      };
    });
    App.state.customSets.push({ id: cid, name: name, custom: true, cardCount: cards.length, cards: cards });
    App.state.selected.push(cid);
    saveState();
    rebuildIndex();
    App.ui.modal = null;
    render();
    toast("✅ '" + name + "' " + cards.length + "단어를 가져왔어요!");
  }

  /* =====================================================================
   * 11. 뷰 렌더링
   * ===================================================================== */
  function loadingHTML() {
    return '<div class="loading"><div class="spinner" aria-hidden="true"></div><div>함보카 단어장을 불러오는 중…</div></div>';
  }
  function errorHTML() {
    return '<div class="card"><div class="empty">⚠️ 단어장 데이터를 불러오지 못했어요.<br><span class="small">' + esc(App.loadError || "네트워크 오류") + '</span><br><br><button class="btn primary small" data-act="reload">다시 시도</button></div></div>';
  }
  function noSelectionHTML() {
    return '<div class="card"><div class="empty">📚 아직 시험 범위가 없어요.<br>계획 탭에서 <b>DAY 2~3개</b>를 체크하면 학습을 시작할 수 있어요.<br><br><button class="btn primary small" data-act="tab" data-tab="home">계획에서 DAY 고르기</button></div></div>';
  }

  /* '오늘 플랜 시작' 버튼 문구·설명 — 큐 모드(scan/weakfill/plan)와 실제로 여는 카드 수를 그대로 반영한다 */
  function planStartCopy(plan, q) {
    const n = q.ids.length;
    if (q.mode === "scan") {
      const isD1 = plan.focus !== "dday";
      return {
        btn: "▶ 오늘 플랜 시작 — " + (isD1 ? "D-1 약점 스캔 " : "D-Day 최종 스캔 ") + n + "개",
        cap: isD1
          ? "시험일 기준 95% 미만 " + n + "개" + (plan.reviewToday || plan.newToday ? " (" + [plan.reviewToday ? "오늘 복습 대기 " + plan.reviewToday + "개 포함" : "", plan.newToday ? "새 단어 " + plan.newToday + "개" : ""].filter(Boolean).join(" · ") + ")" : "") + "를 플래시카드로 훑어요."
          : "지금 완전암기 아닌 " + n + "개" + (plan.newToday ? " (미학습 " + plan.newToday + "개 포함)" : "") + "를 플래시카드로 최종 점검해요."
      };
    }
    if (q.mode === "weakfill") {
      return {
        btn: "▶ 오늘 플랜 시작 — 약점 보충 " + n + "개",
        cap: "오늘 복습 대기 " + plan.reviewToday + " · 새 단어 " + plan.newToday + "이지만 " + (plan.examRef ? "시험일 기준 " : "지금 기준 ") + "95% 미만 약점 " + n + "개가 있어요 — 약점만 먼저 훑어요."
      };
    }
    return {
      btn: "▶ 오늘 플랜 시작 — 복습 " + plan.reviewToday + " + 새 단어 " + plan.newToday,
      cap: "오늘 복습 대기 " + plan.reviewToday + "개 + 새 단어 " + plan.newToday + "개를 플래시카드로 시작해요."
    };
  }
  function planStartCap(plan, q, copy) {
    if (q.ids.length) return copy.cap;
    if (plan.mastered >= plan.total && plan.total > 0) return "모든 단어가 95%+ 완전암기예요 — 오늘 할 복습·새 단어가 없어요.";
    return "지금은 시작할 단어가 없어요 — 시험일·DAY 선택을 확인해 주세요.";
  }

  function viewHome() {
    const now = Date.now();
    const sel = selectedSets();
    const cards = selectedCards();
    const recs = cards.map(recOf);
    const plan = Plan.computePlan(recs, App.state.examDate, now, App.state.examTime);
    const examStart = parseExamStart(App.state.examDate, App.state.examTime);
    const examTimeVal = validExamTime(App.state.examTime); // "" = 미설정(00:00 기준)
    const effExamTime = examTimeVal || "00:00";

    let ddayText = "시험일 입력", ddayCls = "past";
    let ddayTime = "";
    if (plan.daysLeft != null) {
      if (plan.daysLeft > 3) { ddayText = "D-" + plan.daysLeft; ddayCls = ""; }
      else if (plan.daysLeft > 0) { ddayText = "D-" + plan.daysLeft; ddayCls = "soon"; }
      else if (plan.daysLeft === 0) { ddayText = "D-DAY"; ddayCls = plan.focus === "past" ? "past" : "today"; }
      else { ddayText = "D+" + (-plan.daysLeft); ddayCls = "past"; }
      if (examTimeVal && plan.daysLeft >= 0) ddayTime = examTimeVal;
    }
    let examSub;
    if (examStart != null) {
      examSub = dateStr(examStart) + " (" + weekdayStr(examStart) + ")" + (examTimeVal ? " " + examTimeVal : "") + " 시험 · 남은 " + plan.daysLeft + "일 · 목표 기억률 95% (R=0.95) · FSRS 시험일 역산" +
        (examTimeVal ? "" : " · 시험 시간 미입력(00:00 기준)");
    } else {
      examSub = "시험일을 넣으면 D-N과 목표 기억률 95% 역산 루틴을 자동 계산해요.";
    }

    // D-1 · D-Day — 시뮬레이션(매일 Good 가정) "예상" 수치라 일반·D-1에서는 문구에 '예상'을 명시. D-Day 스캔은 시험 시각 전이면 시험 시각 기준(weakTarget), 시험 시작 후면 지금 기준(weakNow).
    const d1Txt = plan.d1Scan == null ? "—" : String(plan.d1Scan);
    const ddayTxt = plan.ddayScan == null ? "—" : String(plan.ddayScan);
    const d1Note = plan.focus === "dday" ? "D-1은 지났어요" : (plan.focus === "normal" || plan.focus === "d1") ? "루틴 후 시험일 95% 미만 예상" : (plan.focus === "past" ? "새 시험일을 입력하세요" : "시험일 입력 시 계산");
    const ddayNote = plan.focus === "dday" ? (plan.examRef ? "시험 " + effExamTime + " 기준 95% 미만" : "지금 완전암기 아닌") : (plan.focus === "normal" || plan.focus === "d1") ? "마지막 점검 예상" : (plan.focus === "past" ? "새 시험일을 입력하세요" : "시험일 입력 시 계산");

    // 타임라인
    let timeline = "";
    if (plan.timeline && plan.timeline.length) {
      timeline = '<div class="timeline" aria-label="시험일까지 루틴">' + plan.timeline.map(function (t) {
        const cls = t.d === 0 ? "today" : (t.daysLeft === 1 ? "d1" : "");
        const lab = t.daysLeft === 1 ? "D-1" : "D-" + t.daysLeft;
        return '<div class="tl-chip ' + cls + '"><span class="tl-d">' + lab + '</span><span class="tl-n">새' + t.newCount + '·복' + t.reviewCount + '</span></div>';
      }).join("") +
        '<div class="tl-chip dday"><span class="tl-d">D-DAY</span><span class="tl-n">스캔 ' + (plan.ddayScan == null ? "—" : plan.ddayScan) + '</span></div></div>' +
        '<div class="tl-cap">하루 새 단어 ' + plan.newToday + '개 페이스로 매일 Good(알음) 가정 · 칩 숫자 = 새 단어·복습 예상량</div>';
    } else if (plan.daysLeft != null && plan.daysLeft > 120) {
      timeline = '<div class="tl-cap">시험까지 ' + plan.daysLeft + '일 — 타임라인은 120일 이내일 때 표시돼요.</div>';
    }

    const warningsHTML = plan.warnings.map(function (w) { return '<div class="alert ' + w.level + '"><span>' + w.icon + '</span><span>' + esc(w.text) + '</span></div>'; }).join("");

    const q = recs.length ? Plan.queueFor(recs, plan, now) : { ids: [], mode: "plan", due: 0, neu: 0, weak: 0 };
    const startDisabled = q.ids.length ? "" : "disabled";
    const startCopy = planStartCopy(plan, q);
    const startCap = planStartCap(plan, q, startCopy);

    // 기준 안내 — 95%+ 완전암기·평균·D-1 약점·D-Day 스캔·오늘 플랜이 같은 기준임을 명시
    let basisTxt;
    if (plan.examRef) {
      basisTxt = "기준: 시험일(" + dateTimeStr(plan.examRef) + ") 예측 기억률 — 95%+·평균·D-1 약점·스캔 모두 같은 기준 · 지금 기억률 평균 " + Math.round(plan.avgRetention * 100) + "%";
    } else if (plan.focus === "dday") {
      basisTxt = "기준: 지금 기억률 (시험 당일 — 지금 기준으로 스캔) · 지금 기억률 평균 " + Math.round(plan.avgRetention * 100) + "%";
    } else if (plan.focus === "past") {
      basisTxt = "기준: 지금 기억률 (시험 시각이 지났어요 — 새 시험일·시간을 입력하면 시험일 예측으로 계산해요) · 지금 기억률 평균 " + Math.round(plan.avgRetention * 100) + "%";
    } else {
      basisTxt = "기준: 지금 기억률 — 시험일을 넣으면 시험일 예측 기준으로 계산해요";
    }

    // DAY 목록 — 평균은 목표 기준(시험일 예측 / 없으면 지금) 기억률 평균, 95%+ 는 같은 기준 95% 이상 단어 수
    const dayRows = App.sets.map(function (s) {
      const isSel = App.state.selected.indexOf(s.id) >= 0;
      let learned = 0, sumR = 0, sumTarget = 0, mastered = 0;
      (s.cards || []).forEach(function (c) {
        const r = recOf(c);
        if (r.reps) learned++;
        sumR += Plan.rNow(r, now);
        sumTarget += Plan.targetR(r, now, plan.examRef);
        if (Plan.isMastered(r, now, plan.examRef)) mastered++;
      });
      const cnt = (s.cards || []).length;
      const avgNow = cnt ? Math.round(sumR / cnt * 100) : 0;
      const avgTarget = cnt ? Math.round(sumTarget / cnt * 100) : 0;
      const pct = cnt ? Math.round(learned / cnt * 100) : 0;
      const label = s.custom ? esc(s.name) : ("DAY " + pad2(s.day));
      const rateLabel = plan.examRef ? ("시험일 " + avgTarget + "%") : ("현재 " + avgNow + "%");
      const rateCls = "dr" + (plan.examRef ? ((learned > 0 && avgTarget < 95) ? " below" : "") : (avgNow < 50 ? " low" : ""));
      const rateTitle = plan.examRef
        ? ("시험일(" + dateTimeStr(plan.examRef) + ") 예측 기억률 평균 " + avgTarget + "% · 95%+ = 복습 대기 아니고 시험일 예측 95% 이상 " + mastered + "개 · 지금 기억률 평균 " + avgNow + "%")
        : ("지금 기억률 R(now) 평균 " + avgNow + "% · 95%+ = 복습 대기 아니고 지금 95% 이상 " + mastered + "개");
      return '<li><label class="day-row ' + (isSel ? "sel " : "") + (s.custom ? "custom" : "") + '">' +
        '<input type="checkbox" data-act="toggleDay" data-id="' + esc(s.id) + '" ' + (isSel ? "checked" : "") + ' aria-label="' + esc(s.name) + ' 선택">' +
        '<span class="day-main"><span class="day-top"><b>' + label + '</b>' +
        '<span class="dm">' + cnt + '단어 · 학습 ' + learned + '/' + cnt + ' · 95%+ ' + mastered + '</span>' +
        '<span class="' + rateCls + '" title="' + esc(rateTitle) + '">' + rateLabel + '</span></span>' +
        '<span class="bar"><i style="width:' + pct + '%"></i></span></span></label></li>';
    }).join("");

    const selBadgeCls = (sel.length >= 2 && sel.length <= 3) ? "" : "amber";

    return resumeBannerHTML(resumableSession(), true) +
      '<section class="card exam-card">' +
        '<div class="card-head"><h2>📅 시험일</h2><span class="dday ' + ddayCls + (ddayTime ? ' has-time' : '') + '">' + ddayText + (ddayTime ? ' · ' + ddayTime : '') + '</span></div>' +
        '<div class="exam-row">' +
          '<input type="date" id="examDate" data-act="examDate" value="' + esc(App.state.examDate || "") + '" aria-label="시험일">' +
          '<input type="time" id="examTime" data-act="examTime" value="' + esc(effExamTime) + '" step="60" title="시험 시간 (한국 시간 KST)" aria-label="시험 시간(한국 시간 KST)">' +
        '</div>' +
        '<div class="chips" style="margin-top:8px">' +
          '<button class="chip" data-act="examChip" data-days="1">내일</button>' +
          '<button class="chip" data-act="examChip" data-days="3">3일 뒤</button>' +
          '<button class="chip" data-act="examChip" data-days="7">7일 뒤</button>' +
          '<button class="chip" data-act="examChip" data-days="14">14일 뒤</button>' +
        '</div>' +
        '<div class="chips time-chips">' +
          '<span class="time-lab">시험 시간</span>' +
          ['00:00', '09:00', '10:00', '14:00'].map(function (t) {
            const on = effExamTime === t;
            return '<button class="chip' + (on ? ' on' : '') + '" data-act="examTimeChip" data-time="' + t + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + t + '</button>';
          }).join("") +
        '</div>' +
        '<div class="exam-sub">' + esc(examSub) + '</div>' +
      '</section>' +

      '<section class="card plan-card">' +
        '<div class="card-head"><h2>🎯 오늘의 최적 플랜</h2><span class="badge">FSRS · R=0.95</span></div>' +
        '<div class="plan-stats">' +
          '<div class="ps-tile acc"><b>' + plan.newToday + '</b><i>오늘 새 단어</i></div>' +
          '<div class="ps-tile' + (plan.reviewToday ? " amber" : "") + '"><b>' + plan.reviewToday + '</b><i>오늘 복습 대기</i></div>' +
          '<div class="ps-tile"><b>' + plan.mastered + '/' + plan.total + '</b><i>95%+ 완전암기</i></div>' +
        '</div>' +
        '<div class="plan-basis">' + esc(basisTxt) + '</div>' +
        warningsHTML +
        '<div class="d1-row">' +
          '<div class="d1-box d1" title="오늘 루틴(매일 Good 가정)을 마친 뒤 D-1 시점의 시험일 예측 95% 미만 예상 수 · 지금 시험일 기준 95% 미만은 ' + plan.weakTarget + '개"><b>D-1 약점 압축</b><em>' + d1Txt + '</em>개 · ' + esc(d1Note) + '</div>' +
          '<div class="d1-box dday" title="시험 시각 예측(시험 시작 후에는 지금 기준) 95% 미만 예상 수 · 지금 시험일 기준 95% 미만은 ' + plan.weakTarget + '개"><b>D-Day 최종 스캔</b><em>' + ddayTxt + '</em>개 · ' + esc(ddayNote) + '</div>' +
        '</div>' +
        timeline +
        '<button class="btn primary block" style="margin-top:10px" data-act="startPlan" ' + startDisabled + '>' + esc(startCopy.btn) + '</button>' +
        '<div class="tl-cap start-cap">' + esc(startCap) + '</div>' +
      '</section>' +

      '<section class="card scope-card">' +
        '<div class="card-head"><h2>📚 시험 범위 — DAY 선택</h2><span class="badge ' + selBadgeCls + '">' + sel.length + '세트 · ' + cards.length + '단어</span></div>' +
        '<div class="scope-tools">' +
          '<button class="chip" data-act="selectAll">전체 선택</button>' +
          '<button class="chip" data-act="selectNone">전체 해제</button>' +
          '<span class="small muted" style="margin-left:auto">2~3개 DAY 묶음 추천</span>' +
        '</div>' +
        '<ul class="day-list">' + dayRows + '</ul>' +
        '<button class="btn ghost small block" style="margin-top:10px" data-act="openList">📖 암기 리스트로 훑어보기' + (cards.length ? ' — 선택 DAY ' + cards.length + '단어' : ' — 전체 DAY') + '</button>' +
        '<button class="btn ghost small block" style="margin-top:8px" data-act="openImport">＋ 새 단어장 가져오기 (텍스트/CSV)</button>' +
      '</section>' +

      '<div class="footnote">' +
        '함보카 01 · 클래스카드 DAY 01~30 · ' + (App.data ? App.data.stats.cardCount : 0) + '단어 · ' +
        'FSRS R(t,S)=(1+19/81·t/S)<sup>−0.5</sup> · 목표 R=0.95<br>' +
        '<a href="index.html" style="color:var(--acc-ink);font-weight:800">← 영어 허브</a> · ' +
        '<a href="' + STUDY_LAB_URL + '" target="_blank" rel="noopener" style="color:var(--acc-ink);font-weight:800">🃏 study-lab 포카 바인더</a> · ' +
        '<button class="link-btn" data-act="resetProgress">학습 기록 초기화</button>' +
      '</div>';
  }

  /* =====================================================================
   * 11.5 📖 비퀴즈 암기 리스트 — 클래스카드식 세로 스크롤 리스트
   *   · 읽기 전용 훑어보기 화면: 스크롤·행 탭(그 행만 펼치기)·별표만 한다.
   *     noteAnswer/gradeCard 를 부르지 않고, App.ui.view 도 "list" 라서
   *     TimeReward.studying()(session/exam/blinker) 에 포함되지 않는다
   *     → 포카 조각 · 공부 시간 · 시청권(RSA 영수증) 이 오르지 않는다.
   *   · 별표는 localStorage "hamboka.list.stars" 별도 키(omr_vocab_v1 과 분리).
   * ===================================================================== */
  function listUi() {
    if (!App.ui.list) App.ui.list = { mask: "all", filter: "all", scope: null, revealed: {} };
    return App.ui.list;
  }
  function listMeaningHTML(card) {
    let m = String(card.meaning || card.core || "").trim();
    m = m.replace(/^(\[[^\]]+\]\s*)+/, ""); // 맨 앞 품사 태그는 단어 옆 칩으로 따로 표시
    const html = esc(m).replace(/\[([^\]]+)\]/g, ' <span class="lv-pos mini">$1</span>');
    return html || esc(card.core || "");
  }
  function listRowHTML(c, L, stars, mask, ttsOn) {
    const id = esc(c.id);
    const starOn = !!stars[c.id];
    const revealed = mask !== "all" && !!L.revealed[c.id];
    const hideWord = mask === "word" && !revealed;
    const hideMean = mask === "meaning" && !revealed;
    const wordHTML = hideWord
      ? '<span class="lv-word lv-hidden">탭해서 영단어 보기</span>'
      : '<span class="lv-top"><b class="lv-word">' + esc(c.word) + '</b>' + (c.pos ? '<span class="lv-pos">' + esc(c.pos) + '</span>' : '') + '</span>';
    const meanHTML = hideMean
      ? '<span class="lv-mean lv-hidden">탭해서 뜻 보기</span>'
      : '<span class="lv-mean">' + listMeaningHTML(c) + '</span>';
    const tapLabel = esc(c.word) + (hideWord ? " — 탭해서 영단어 펼치기" : hideMean ? " — 탭해서 뜻 펼치기" : " — 탭해서 다시 가리기");
    const tapOpen = mask !== "all"
      ? '<button type="button" class="lv-tap" data-act="listRow" data-id="' + id + '" aria-label="' + tapLabel + '">'
      : '<div class="lv-tap">';
    const tapClose = mask !== "all" ? '</button>' : '</div>';
    const speakBtn = (ttsOn && !hideWord)
      ? '<button type="button" class="lv-speak" data-act="listSpeak" data-id="' + id + '" aria-label="' + esc(c.word) + ' 발음 듣기">🔊</button>'
      : '';
    return '<li class="lv-row' + (revealed ? ' revealed' : '') + (hideWord || hideMean ? ' is-masked' : '') + '">' +
      '<button type="button" class="lv-star' + (starOn ? ' on' : '') + '" data-act="listStar" data-id="' + id + '" aria-pressed="' + (starOn ? 'true' : 'false') + '" aria-label="' + esc(c.word) + ' 별표(모름)">' + (starOn ? '★' : '☆') + '</button>' +
      tapOpen + wordHTML + meanHTML + tapClose +
      speakBtn +
      '</li>';
  }
  function viewList() {
    const L = listUi();
    const now = Date.now();
    const examRef = examRefAt(now);
    const sel = selectedSets();
    const scope = (L.scope === "all" || !sel.length) ? "all" : "selected";
    const scopeSets = scope === "selected" ? sel : App.sets;
    const filter = (L.filter === "star" || L.filter === "unmastered") ? L.filter : "all";
    const mask = (L.mask === "meaning" || L.mask === "word") ? L.mask : "all";
    const stars = ListStore.load();
    const ttsOn = ttsAvailable();

    let totalScope = 0, shown = 0;
    const groups = [];
    scopeSets.forEach(function (s) {
      const all = s.cards || [];
      totalScope += all.length;
      const kept = [];
      all.forEach(function (c) {
        if (filter === "star" && !stars[c.id]) return;
        if (filter === "unmastered" && Plan.status(App.state.cards[c.id] || {}, now, examRef) === "mastered") return;
        kept.push(c);
      });
      shown += kept.length;
      if (kept.length) groups.push({ set: s, cards: kept });
    });

    const countHTML = filter === "all"
      ? '<b>' + shown + '</b>단어'
      : '<b>' + shown + '</b> / ' + totalScope + '단어';

    let hint;
    if (mask === "meaning") hint = "뜻을 가렸어요 — 행을 탭하면 그 단어의 뜻만 펼쳐져요";
    else if (mask === "word") hint = "영단어를 가렸어요 — 행을 탭하면 그 단어의 영단어만 펼쳐져요";
    else hint = "☆ 별표(모름)는 ☁ 기기 간 동기화 — 리스트에서는 포카 조각·FSRS·시청권이 오르지 않아요";

    let body = "";
    if (!shown) {
      let msg;
      if (filter === "star") msg = "☆ 별표(모름)한 단어가 아직 없어요.<br>단어 왼쪽 <b>☆</b>를 누르면 여기에 모여요.";
      else if (filter === "unmastered") msg = "🎉 이 범위는 모두 95%+ 완전암기 상태예요.<br>퀴즈를 다시 틀리면 미암기로 돌아와요.";
      else msg = "표시할 단어가 없어요.";
      body = '<div class="card"><div class="empty">' + msg + '</div></div>';
    } else {
      body = groups.map(function (g) {
        const label = g.set.custom ? esc(g.set.name) : ("DAY " + pad2(g.set.day));
        return '<h3 class="lv-day"><b>' + label + '</b><span class="lv-day-sub">' + esc(g.set.name || "") + '</span><span>' + g.cards.length + '단어</span></h3>' +
          '<ul class="lv-list">' + g.cards.map(function (c) { return listRowHTML(c, L, stars, mask, ttsOn); }).join("") + '</ul>';
      }).join("");
    }

    return '' +
      '<div class="lv-bar" role="region" aria-label="암기 리스트 조작">' +
        '<div class="lv-head">' +
          '<div class="lv-title">📖 암기 리스트 <span class="lv-count">' + countHTML + '</span></div>' +
          '<button type="button" class="btn primary small lv-quiz" data-act="listQuiz">🎯 퀴즈로 확인</button>' +
        '</div>' +
        '<div class="lv-seg" role="group" aria-label="보기·가리기">' +
          '<button type="button" class="' + (mask === "all" ? "on" : "") + '" data-act="listMask" data-mask="all" aria-pressed="' + (mask === "all") + '">모두 보기</button>' +
          '<button type="button" class="' + (mask === "meaning" ? "on" : "") + '" data-act="listMask" data-mask="meaning" aria-pressed="' + (mask === "meaning") + '">뜻 가리기</button>' +
          '<button type="button" class="' + (mask === "word" ? "on" : "") + '" data-act="listMask" data-mask="word" aria-pressed="' + (mask === "word") + '">영단어 가리기</button>' +
        '</div>' +
        '<div class="lv-groups">' +
          '<div class="chips" role="group" aria-label="범위">' +
            '<button type="button" class="chip' + (scope === "selected" ? " on" : "") + '" data-act="listScope" data-scope="selected" ' + (sel.length ? '' : 'disabled ') + 'aria-pressed="' + (scope === "selected") + '">선택 DAY' + (sel.length ? ' (' + sel.length + ')' : '') + '</button>' +
            '<button type="button" class="chip' + (scope === "all" ? " on" : "") + '" data-act="listScope" data-scope="all" aria-pressed="' + (scope === "all") + '">전체 DAY (' + App.sets.length + ')</button>' +
          '</div>' +
          '<div class="chips" role="group" aria-label="필터">' +
            '<button type="button" class="chip' + (filter === "all" ? " on" : "") + '" data-act="listFilter" data-filter="all" aria-pressed="' + (filter === "all") + '">전체</button>' +
            '<button type="button" class="chip' + (filter === "star" ? " on" : "") + '" data-act="listFilter" data-filter="star" aria-pressed="' + (filter === "star") + '">★ 별표</button>' +
            '<button type="button" class="chip' + (filter === "unmastered" ? " on" : "") + '" data-act="listFilter" data-filter="unmastered" aria-pressed="' + (filter === "unmastered") + '">미암기</button>' +
          '</div>' +
        '</div>' +
        '<div class="lv-hint" aria-live="polite">' + hint + '</div>' +
      '</div>' +
      body +
      '<div class="footnote">📖 암기 리스트는 훑어보기 전용(비퀴즈) — 별표·펼치기로는 포카 조각·FSRS·공부 시간·시청권이 오르지 않아요.<br>퀴즈는 <b>🎯 퀴즈로 확인</b> 또는 <b>학습</b> 탭에서 시작해요.</div>';
  }

  function viewLearnMenu() {
    const resumeHTML = resumeBannerHTML(resumableSession(), false);
    const sel = selectedSets();
    const cards = selectedCards();
    if (!cards.length) return resumeHTML + noSelectionHTML();
    const now = Date.now();
    const recs = cards.map(recOf);
    const plan = Plan.computePlan(recs, App.state.examDate, now, App.state.examTime);
    const q = Plan.queueFor(recs, plan, now);
    const startCopy = planStartCopy(plan, q);
    const clozeCount = cards.filter(function (c) { return !!c.example; }).length;

    return resumeHTML +
      '<section class="card">' +
        '<div class="card-head"><h2>🎯 학습 모드 6종</h2><span class="badge">' + sel.length + '세트 · ' + cards.length + '단어</span></div>' +
        '<p class="small muted" style="margin:0 0 10px">선택한 DAY 묶음 기준으로 시작해요. 퀴즈 정답은 포카 조각(20개당 1개)과 FSRS에 반영돼요.</p>' +
        '<button class="btn ghost small block" style="margin-bottom:10px" data-act="openList">📖 암기 리스트로 훑어보기 (비퀴즈 · 보상 없음)</button>' +
        '<div class="mode-grid">' +
          '<button class="mode-card" data-act="startMode" data-mode="flash"><span class="mi">🃏</span><b>플래시카드</b><span>탭·스와이프 · 모름/어려움/알음/쉬움 → FSRS 즉시 반영</span></button>' +
          '<button class="mode-card" data-act="startMode" data-mode="quiz"><span class="mi">🎯</span><b>4지선다</b><span>영↔한 전환 · 예문 힌트 · 오답 즉시 해설</span></button>' +
          '<button class="mode-card" data-act="startMode" data-mode="cloze"><span class="mi">🧩</span><b>예문 빈칸</b><span>실제 예문 굴절형까지 빈칸 · 4지선다/입력</span> ' + '<span>예문 있는 단어 ' + clozeCount + '개</span></button>' +
          '<button class="mode-card" data-act="startMode" data-mode="spell"><span class="mi">⌨️</span><b>받아쓰기</b><span>뜻·해석·빈칸 예문 보고 철자 입력 · 첫 글자 힌트</span></button>' +
          '<button class="mode-card" data-act="startMode" data-mode="blinker"><span class="mi">💡</span><b>깜빡이</b><span>Web Speech TTS 발음 · 자동 순환 · 속도/반복 조절</span></button>' +
          '<button class="mode-card" data-act="startMode" data-mode="exam"><span class="mi">📝</span><b>실전 모의시험</b><span>혼합 10/20/전체 · 타이머 · 틀린 단어 재시험</span></button>' +
        '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head"><h2>▶ 오늘 추천</h2><span class="badge">FSRS 95%</span></div>' +
        '<div class="plan-stats">' +
          '<div class="ps-tile acc"><b>' + plan.newToday + '</b><i>새 단어</i></div>' +
          '<div class="ps-tile' + (plan.reviewToday ? " amber" : "") + '"><b>' + plan.reviewToday + '</b><i>복습 대기</i></div>' +
          '<div class="ps-tile"><b>' + plan.mastered + '/' + plan.total + '</b><i>95%+ 완전암기</i></div>' +
        '</div>' +
        '<p class="small muted" style="margin:8px 0">' + esc(planStartCap(plan, q, startCopy)) + '</p>' +
        '<button class="btn primary block" data-act="startPlan" ' + (q.ids.length ? "" : "disabled") + '>' + esc(startCopy.btn) + '</button>' +
      '</section>' +
      '<button class="btn ghost small block" data-act="tab" data-tab="home">계획에서 범위·시험일 바꾸기</button>';
  }

  function sessionHeader(s, title) {
    const total = s.queue.length;
    const cur = Math.min(s.idx + 1, total);
    const pct = total ? Math.round(s.idx / total * 100) : 0;
    return '<div class="sess-head">' +
      '<button class="icon-btn" data-act="exitSession" aria-label="학습 종료">✕</button>' +
      '<div class="sess-title">' + esc(title || s.title) + ' <span>' + cur + '/' + total + '</span></div>' +
      '<div class="sess-score"><span class="ok">✓ ' + s.correctCount + '</span> <span class="ng">✗ ' + s.wrongCount + '</span></div>' +
      '</div>' +
      '<span class="bar thin session-bar"><i style="width:' + pct + '%"></i></span>';
  }

  function flashHTML(s, card) {
    const rec = App.state.cards[card.id] || null;
    const now = Date.now();
    const examStart = examRefAt(now);
    const showEx = !!App.state.pref.flashShowEx;
    const labels = [["모름", 1, "g1"], ["어려움", 2, "g2"], ["알음", 3, "g3"], ["쉬움", 4, "g4"]];
    const grades = '<div class="grade-row">' + labels.map(function (x) {
      const pv = FSRS.previewInfo(rec, x[1], now, examStart);
      const nat = fmtInterval(pv.naturalDays), eff = fmtInterval(pv.days);
      /* 시험일이 가까워 다음 복습이 시험 전으로 당겨진 경우: '시험 전'만 덮어 버리지 않고
       * 원래 FSRS 간격을 아래 줄에 함께 보여 준다(알음 12시간 < 쉬움 16시간 순서가 그대로 보임). */
      let sub;
      if (pv.clamped) sub = '<span class="g-clamp">시험 전</span><span class="g-nat">(' + esc(nat) + ')</span>';
      else sub = '<span class="g-val">' + esc(eff) + '</span>';
      const tip = x[0] + ' → ' + (pv.clamped ? '시험 전 (' + dateTimeStr(examStart) + ' 전으로 당김) · 원래 간격 ' + nat : eff + ' 후');
      return '<button class="grade ' + x[2] + '" data-act="grade" data-g="' + x[1] + '" title="' + esc(tip) + '"><b>' + x[0] + '</b><small>' + sub + '</small></button>';
    }).join("") + '</div>';

    const tags = meaningTagsHTML(card);
    const peek = (showEx && !s.revealed) ? '<div class="fc-ex-peek">' + esc(maskExample(card)) + '</div>' : "";
    const back = s.revealed
      ? '<div class="fc-back fade-in">' +
          '<div class="fc-meaning">' + esc(card.meaning) + '</div>' +
          (tags ? '<div class="fc-tags">' + tags + '</div>' : "") +
          (card.example ? '<div class="fc-ex">' + highlightExample(card) + '</div>' : "") +
          '<div class="fc-exko">' + esc(card.exampleKo || "") + '</div>' +
        '</div>'
      : "";

    return '<article class="flash-card fade-in" id="flashCard" data-act="flipCard">' +
        '<div class="fc-swipe-badge" id="fcSwipeBadge" aria-hidden="true"></div>' +
        '<div class="fc-pos">' + (card.pos ? '[' + esc(card.pos) + '] ' : "") + esc(card.setName || "") + '</div>' +
        '<div class="fc-word">' + esc(card.word) + '</div>' +
        (s.revealed ? "" : '<div class="fc-tap">탭하면 뜻이 보여요</div>') +
        peek +
        '<button type="button" class="fc-exbtn" data-act="toggleFlashEx">' + (showEx ? "예문 숨기기" : "예문 보기") + '</button>' +
        back +
      '</article>' +
      grades +
      '<div class="swipe-hint">← 모름 · 알음 → (스와이프) · 카드를 탭해 뒤집기</div>';
  }

  function optionButtonHTML(o, i, picked, answered) {
    let cls = "opt";
    if (answered) {
      if (o.correct) cls += " correct";
      else if (picked === i) cls += " wrong";
      else cls += " dim";
    }
    return '<button class="' + cls + '" data-act="pickOpt" data-i="' + i + '" ' + (answered ? "disabled" : "") + '>' +
      '<span class="oi">' + "ABCD"[i] + '</span><span>' + esc(o.text) + '</span></button>';
  }

  function quizHTML(s, card) {
    const dir = s.prompt.dir;
    const isEn2Ko = dir === "en2ko";
    const promptMean = (card.pos ? "[" + card.pos + "] " : "") + (card.core || card.meaning);
    let hint = "";
    if (s.showHint) {
      if (isEn2Ko) hint = '<div class="q-ex">' + esc(maskExample(card)) + '<div class="fc-exko">' + esc(card.exampleKo || "") + '</div></div>';
      else hint = '<div class="q-ex">' + esc(maskExample(card)) + '</div>';
    }
    const opts = (s.options || []).map(function (o, i) { return optionButtonHTML(o, i, s.picked, s.answered); }).join("");
    let fb = "";
    if (s.answered) {
      const correctText = ((s.options || []).filter(function (o) { return o.correct; })[0] || {}).text || "";
      fb = '<div class="feedback ' + (s.correct ? "ok" : "bad") + '">' +
        '<div class="fb-head">' + (s.correct ? "✅ 정답!" : "❌ 오답 — 정답은 " + esc(correctText)) + '</div>' +
        detailHTML(card) +
        '<div class="fb-actions"><button class="btn primary small" data-act="nextQ">' + (s.idx + 1 >= s.queue.length ? "결과 보기 →" : "다음 문제 →") + '</button></div>' +
        '</div>';
    }
    return '<div class="q-card fade-in">' +
      '<div class="q-kicker"><span>Q' + (s.idx + 1) + ' · ' + (isEn2Ko ? "영→한" : "한→영") + ' 4지선다</span><span>' + esc(card.setName || "") + '</span></div>' +
      (isEn2Ko ? '<div class="q-word">' + esc(card.word) + '</div>' : '<div class="q-meaning">' + esc(promptMean) + '</div>') +
      '<div class="q-sub">' + (isEn2Ko ? "뜻을 고르세요" : "영어 단어를 고르세요") + '</div>' +
      '<div class="q-tools">' +
        '<button class="toggle-chip ' + (s.showHint ? "on" : "") + '" data-act="toggleHint">' + (s.showHint ? "예문 힌트 숨기기" : "예문 힌트 보기") + '</button>' +
        (s.answered ? "" : '<button class="toggle-chip" data-act="toggleDir">' + (isEn2Ko ? "한→영으로 전환" : "영→한으로 전환") + '</button>') +
      '</div>' +
      hint +
      '<div class="opt-list">' + opts + '</div>' +
      fb +
      '</div>';
  }

  function clozeHTML(s, card) {
    const isMC = s.clozeInput !== "type";
    const opts = isMC ? '<div class="opt-list">' + (s.options || []).map(function (o, i) { return optionButtonHTML(o, i, s.picked, s.answered); }).join("") + '</div>' : "";
    let typeRow = "";
    if (!isMC) {
      typeRow = '<div class="spell-row">' +
        '<input id="clozeInput" type="text" inputmode="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="빈칸에 들어갈 단어" value="' + esc(s.answerInput) + '" ' + (s.answered ? "disabled" : "") + '>' +
        '<button class="btn primary" data-act="spellSubmit" ' + (s.answered ? "disabled" : "") + '>확인</button>' +
        '</div>' +
        '<div class="spell-opts">' +
          '<button class="toggle-chip" data-act="speakWord">🔊 발음</button>' +
          '<button class="toggle-chip ' + (App.state.pref.caseInsensitive !== false ? "on" : "") + '" data-act="togglePref" data-pref="caseInsensitive">대소문자 무시</button>' +
          '<button class="toggle-chip ' + (App.state.pref.typo ? "on" : "") + '" data-act="togglePref" data-pref="typo">오타 1글자 허용</button>' +
        '</div>';
    }
    let hint = "";
    if (s.showHint) {
      hint = '<div class="q-ex" style="margin-top:8px"><b>' + esc(card.meaning) + '</b><div class="fc-exko">' + esc(card.exampleKo || "") + '</div></div>';
    }
    let fb = "";
    if (s.answered) {
      const extra = s.typedNote ? '<span class="fb-label">참고</span>' + esc(s.typedNote) : "";
      fb = '<div class="feedback ' + (s.correct ? "ok" : "bad") + '">' +
        '<div class="fb-head">' + (s.correct ? "✅ 정답! " + esc(card.target || card.word) : "❌ 오답 — 정답은 " + esc(card.target || card.word)) + '</div>' +
        (extra ? '<div class="fb-row">' + extra + '</div>' : "") +
        detailHTML(card) +
        '<div class="fb-actions"><button class="btn primary small" data-act="nextQ">' + (s.idx + 1 >= s.queue.length ? "결과 보기 →" : "다음 문제 →") + '</button></div>' +
        '</div>';
    }
    return '<div class="q-card fade-in">' +
      '<div class="q-kicker"><span>Q' + (s.idx + 1) + ' · 예문 빈칸</span><span>' + esc(card.setName || "") + '</span></div>' +
      '<div class="q-sub" style="margin-top:10px">' + (isMC ? "빈칸에 들어갈 알맞은 말을 고르세요" : "빈칸에 들어갈 단어를 직접 입력하세요") + '</div>' +
      '<div class="q-ex" style="font-size:14px">' + esc(maskExample(card)) + '</div>' +
      '<div class="q-tools">' +
        '<button class="toggle-chip ' + (isMC ? "on" : "") + '" data-act="clozeMode" data-mode="mc">4지선다</button>' +
        '<button class="toggle-chip ' + (!isMC ? "on" : "") + '" data-act="clozeMode" data-mode="type">직접 입력</button>' +
        '<button class="toggle-chip ' + (s.showHint ? "on" : "") + '" data-act="toggleHint">' + (s.showHint ? "뜻·해석 숨기기" : "뜻·해석 힌트") + '</button>' +
      '</div>' +
      hint +
      opts + typeRow + fb +
      '</div>';
  }

  function spellHTML(s, card) {
    const pref = App.state.pref;
    const hint = s.firstHint ? '<div class="spell-hint">' + esc(card.word.charAt(0)) + (" _".repeat(Math.max(0, card.word.length - 1))) + '</div>' : "";
    let fb = "";
    if (s.answered) {
      const extra = s.typedNote ? '<span class="fb-label">참고</span>' + esc(s.typedNote) : "";
      fb = '<div class="feedback ' + (s.correct ? "ok" : "bad") + '">' +
        '<div class="fb-head">' + (s.correct ? "✅ 정답! " + esc(card.word) : "❌ 오답 — 정답은 " + esc(card.word)) + '</div>' +
        (extra ? '<div class="fb-row">' + extra + '</div>' : "") +
        detailHTML(card) +
        '<div class="fb-actions"><button class="btn primary small" data-act="nextQ">' + (s.idx + 1 >= s.queue.length ? "결과 보기 →" : "다음 문제 →") + '</button></div>' +
        '</div>';
    }
    return '<div class="q-card fade-in">' +
      '<div class="q-kicker"><span>Q' + (s.idx + 1) + ' · 받아쓰기/스펠링</span><span>' + esc(card.setName || "") + '</span></div>' +
      '<div class="q-meaning">' + esc(card.meaning) + '</div>' +
      '<div class="q-ex">' + esc(maskExample(card)) + '</div>' +
      '<div class="q-exko">' + esc(card.exampleKo || "") + '</div>' +
      '<div class="spell-row">' +
        '<input id="spellInput" type="text" inputmode="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="철자를 입력" value="' + esc(s.answerInput) + '" ' + (s.answered ? "disabled" : "") + '>' +
        '<button class="btn primary" data-act="spellSubmit" ' + (s.answered ? "disabled" : "") + '>확인</button>' +
      '</div>' +
      '<div class="spell-opts">' +
        '<button class="toggle-chip" data-act="spellFirst">첫 글자 힌트</button>' +
        '<button class="toggle-chip" data-act="speakWord">🔊 발음</button>' +
        '<button class="toggle-chip ' + (pref.caseInsensitive !== false ? "on" : "") + '" data-act="togglePref" data-pref="caseInsensitive">대소문자 무시</button>' +
        '<button class="toggle-chip ' + (pref.typo ? "on" : "") + '" data-act="togglePref" data-pref="typo">오타 1글자 허용</button>' +
      '</div>' +
      hint +
      fb +
      '</div>';
  }

  function sessionSummaryHTML(s) {
    const total = s.record.length;
    const acc = total ? Math.round(s.correctCount / total * 100) : 0;
    const wrongCards = s.wrongIds.map(function (id) { return App.cardMap[id]; }).filter(Boolean);
    const wrongList = wrongCards.slice(0, 30).map(function (c) {
      return '<li><b>' + esc(c.word) + '</b><span>' + esc(c.core || c.meaning) + '</span></li>';
    }).join("");
    return '<div class="card sum-card fade-in">' +
      '<div class="badge">' + esc(s.title) + ' 완료</div>' +
      '<div class="sum-big">' + acc + '%</div>' +
      '<div class="sum-label">정답 ' + s.correctCount + ' / ' + total + (s.mode === "flash" ? " · 알음·쉬움 기준" : "") + '</div>' +
      '<div class="sum-meta"><span>틀린 단어 ' + wrongCards.length + '개</span><span>FSRS 반영 ✓</span></div>' +
      '<div class="sum-actions">' +
        (wrongCards.length ? '<button class="btn primary" data-act="retryWrong">틀린 단어 ' + wrongCards.length + '개 다시 풀기</button>' : "") +
        '<button class="btn" data-act="goHome">계획으로</button>' +
      '</div>' +
      (wrongCards.length ? '<ul class="wrong-list">' + wrongList + '</ul>' : '<p class="small muted" style="margin-top:10px">틀린 단어가 없어요! 🎉</p>') +
      '</div>';
  }

  function viewSession() {
    const s = App.ui.session;
    if (!s) { App.ui.view = "learnMenu"; return viewLearnMenu(); }
    if (s.finished) return sessionSummaryHTML(s);
    const card = currentCard(s);
    if (!card) { s.finished = true; return sessionSummaryHTML(s); }
    const head = sessionHeader(s);
    if (s.mode === "flash") return head + flashHTML(s, card);
    if (s.mode === "quiz") return head + quizHTML(s, card);
    if (s.mode === "cloze") return head + clozeHTML(s, card);
    if (s.mode === "spell") return head + spellHTML(s, card);
    return head;
  }

  function viewExamSetup() {
    const sel = selectedSets();
    const cards = selectedCards();
    if (!cards.length) return noSelectionHTML();
    const count = App.ui.examSetupCount;
    const n = count === "all" ? cards.length : Math.min(Number(count) || 20, cards.length);
    return '<section class="card">' +
      '<div class="card-head"><h2>📝 실전 모의시험</h2><span class="badge">' + sel.length + '세트 · ' + cards.length + '단어</span></div>' +
      '<p class="small muted" style="margin:0 0 8px">선택한 묶음에서 <b>4지선다(영→한·한→영) + 예문 빈칸 + 받아쓰기</b>를 섞어 출제해요. 타이머가 흐르고, 결과 점수표에서 틀린 단어만 즉시 재시험할 수 있어요.</p>' +
      '<div class="exam-setup-row"><b>문제 수</b><div class="chips">' +
        '<button class="chip ' + (count === "10" ? "on" : "") + '" data-act="examCount" data-n="10">10문제</button>' +
        '<button class="chip ' + (count === "20" ? "on" : "") + '" data-act="examCount" data-n="20">20문제</button>' +
        '<button class="chip ' + (count === "all" ? "on" : "") + '" data-act="examCount" data-n="all">전체(' + cards.length + ')</button>' +
      '</div></div>' +
      '<div class="exam-setup-row"><b>출제 범위</b><span class="small muted">' + sel.map(function (s) { return s.custom ? esc(s.name) : ("DAY " + pad2(s.day)); }).join(", ") + '</span></div>' +
      '<div class="exam-setup-row"><b>출제 구성</b><span class="small muted">객관식 + 예문 빈칸 + 스펠링 혼합</span></div>' +
      '<div class="exam-setup-row"><b>예상 문항</b><span class="small muted">' + n + '문제 · 즉시 채점 없음(결과에서 일괄 채점)</span></div>' +
      '<button class="btn primary block" style="margin-top:12px" data-act="examStart">▶ 모의시험 시작 (' + n + '문제)</button>' +
      '</section>' +
      '<p class="footnote">시험 결과는 FSRS에도 반영돼요(정답=알음, 오답=모름).</p>';
  }

  function viewExam() {
    const ex = App.ui.exam;
    if (!ex) { App.ui.view = "examSetup"; return viewExamSetup(); }
    if (ex.finished) return viewExamResult();
    const q = ex.questions[ex.idx];
    const card = App.cardMap[q.cardId];
    if (!q || !card) { return viewExamResult(); }
    const total = ex.questions.length, cur = ex.idx + 1;
    const typeName = TYPE_NAMES[q.type] || "문제";
    const head = '<div class="exam-top">' +
      '<button class="icon-btn" data-act="examExit" aria-label="시험 종료">✕</button>' +
      '<div class="sess-title">' + esc(ex.title || "실전 모의시험") + ' <span>' + cur + '/' + total + '</span></div>' +
      '<span class="timer" id="examTimer">' + fmtDur(Date.now() - ex.startedAt) + '</span>' +
      '</div>' +
      '<span class="bar thin session-bar"><i style="width:' + Math.round(ex.idx / total * 100) + '%"></i></span>';

    let body = "";
    if (q.type === "en2ko" || q.type === "ko2en") {
      const isEn2Ko = q.type === "en2ko";
      const promptMean = (card.pos ? "[" + card.pos + "] " : "") + (card.core || card.meaning);
      body = '<div class="q-card fade-in">' +
        '<div class="q-kicker"><span>Q' + cur + ' · ' + typeName + '</span><span>' + esc(card.setName || "") + '</span></div>' +
        (isEn2Ko ? '<div class="q-word">' + esc(card.word) + '</div>' : '<div class="q-meaning">' + esc(promptMean) + '</div>') +
        '<div class="q-sub">' + (isEn2Ko ? "뜻을 고르세요" : "영어 단어를 고르세요") + '</div>' +
        '<div class="opt-list">' + q.options.map(function (o, i) {
          return '<button class="opt ' + (ex.picked === i ? "sel" : "") + '" data-act="examPick" data-i="' + i + '"><span class="oi">' + "ABCD"[i] + '</span><span>' + esc(o.text) + '</span></button>';
        }).join("") + '</div>' +
        '</div>';
    } else if (q.type === "cloze") {
      body = '<div class="q-card fade-in">' +
        '<div class="q-kicker"><span>Q' + cur + ' · ' + typeName + '</span><span>' + esc(card.setName || "") + '</span></div>' +
        '<div class="q-sub" style="margin-top:10px">빈칸에 들어갈 알맞은 말을 고르세요</div>' +
        '<div class="q-ex" style="font-size:14px">' + esc(maskExample(card)) + '</div>' +
        '<div class="opt-list">' + q.options.map(function (o, i) {
          return '<button class="opt ' + (ex.picked === i ? "sel" : "") + '" data-act="examPick" data-i="' + i + '"><span class="oi">' + "ABCD"[i] + '</span><span>' + esc(o.text) + '</span></button>';
        }).join("") + '</div>' +
        '</div>';
    } else {
      body = '<div class="q-card fade-in">' +
        '<div class="q-kicker"><span>Q' + cur + ' · ' + typeName + '</span><span>' + esc(card.setName || "") + '</span></div>' +
        '<div class="q-meaning">' + esc(card.meaning) + '</div>' +
        '<div class="q-ex">' + esc(maskExample(card)) + '</div>' +
        '<div class="q-exko">' + esc(card.exampleKo || "") + '</div>' +
        '<div class="spell-row">' +
          '<input id="examSpellInput" type="text" inputmode="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="철자를 입력" value="' + esc(ex.input || "") + '">' +
          '<button class="btn ghost" data-act="examSpeak" aria-label="발음 듣기">🔊</button>' +
        '</div>' +
        '</div>';
    }
    const canNext = (q.type === "spell") || (ex.picked != null);
    const nextBtn = '<button class="btn primary block" style="margin-top:10px" data-act="examNext" ' + (canNext ? "" : "disabled") + '>' + (cur >= total ? "채점하고 결과 보기 →" : "다음 문제 →") + '</button>';
    return head + body + nextBtn + '<p class="footnote">실전처럼 풀어요 · 답과 해설은 결과 화면에서 한 번에 확인해요.</p>';
  }

  function viewExamResult() {
    const ex = App.ui.exam;
    if (!ex || !ex.result) return viewExamSetup();
    const r = ex.result;
    const rows = ex.questions.map(function (q, i) {
      const card = App.cardMap[q.cardId];
      const a = ex.answers[i] || { your: "(미응답)", correct: false };
      const word = card ? card.word : q.cardId;
      let detail;
      if (a.correct) {
        detail = '<div class="res-line">' + esc(q.correctAnswer || a.your || "") + '</div>';
      } else {
        detail = '<div class="res-line res-mine">내 답 <s>' + esc(a.your || "(빈칸)") + '</s></div>' +
          '<div class="res-line">정답 <strong>' + esc(q.correctAnswer || "") + '</strong></div>';
      }
      return '<li class="res-item ' + (a.correct ? "ok" : "ng") + '">' +
        '<span class="res-mark" aria-label="' + (a.correct ? "정답" : "오답") + '">' + (a.correct ? "✓" : "✗") + '</span>' +
        '<div class="res-main"><div class="res-top"><b>' + esc(word) + '</b><em>' + typeNameShort(q.type) + '</em></div>' + detail + '</div>' +
        '</li>';
    }).join("");
    const wrongCards = r.wrong.map(function (w) { return App.cardMap[w.q.cardId]; }).filter(Boolean);
    const wrongList = wrongCards.slice(0, 30).map(function (c) {
      return '<li><b>' + esc(c.word) + '</b><span>' + esc(c.core || c.meaning) + '</span></li>';
    }).join("");
    return '<div class="card sum-card fade-in">' +
      '<div class="badge ' + (r.score >= 95 ? "" : "amber") + '">' + esc(ex.title || "실전 모의시험") + ' 결과</div>' +
      '<div class="sum-big">' + r.score + '%</div>' +
      '<div class="sum-label">정답 ' + r.correct + ' / ' + r.total + ' · ' + (r.score >= 95 ? "🎉 목표 95% 달성!" : "목표 95%까지 " + (95 - r.score) + "%p") + '</div>' +
      '<div class="sum-meta"><span>⏱ ' + fmtDur(r.timeMs) + '</span><span>틀린 단어 ' + r.wrong.length + '개</span><span>FSRS 반영 ✓</span></div>' +
      '<div class="sum-actions">' +
        (r.wrong.length ? '<button class="btn primary" data-act="examRetryWrong">틀린 단어만 즉시 재시험</button>' : "") +
        '<button class="btn" data-act="examAgain">새 시험 보기</button>' +
      '</div>' +
      (wrongCards.length ? '<ul class="wrong-list">' + wrongList + '</ul>' : "") +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>📋 점수표</h2><span class="badge muted">' + ex.questions.length + '문항</span></div>' +
        '<ul class="res-list">' + rows + '</ul>' +
      '</div>' +
      '<button class="btn ghost block" data-act="goHome">계획으로 돌아가기</button>';
  }
  function typeNameShort(t) { return ({ en2ko: "영→한", ko2en: "한→영", cloze: "빈칸", spell: "스펠" })[t] || t; }

  function viewBlinker() {
    const b = App.ui.blinker;
    if (!b) { startBlinkerSetup(); return viewLearnMenu(); }
    const cards = selectedCards();
    if (!b.running && !b.finished) {
      const ok = ttsAvailable();
      return '<section class="card blink-setup">' +
        '<div class="card-head"><h2>💡 깜빡이 + TTS 발음</h2><span class="badge">' + cards.length + '단어</span></div>' +
        '<p class="small muted" style="margin:0 0 6px">단어 → 뜻 → 예문 순서로 화면이 자동으로 깜빡이고, Web Speech API로 영어(단어·예문)와 한국어(뜻)를 읽어 줘요.</p>' +
        '<div class="row"><span class="row" style="flex:0 0 auto">' +
          '<button class="icon-btn" data-act="blinkExit" aria-label="깜빡이 닫기">✕</button>' +
        '</span><span class="small muted">선택한 DAY ' + selectedSets().length + '세트 · ' + cards.length + '단어를 섞어서 반복해요.</span></div>' +
        '<div class="row" style="margin-top:10px">' +
          '<div style="flex:1"><span class="small muted" style="font-weight:800">표시 속도</span><div class="chips" style="margin-top:4px">' +
            '<button class="chip ' + (b.speed === "slow" ? "on" : "") + '" data-act="blinkOpt" data-key="speed" data-val="slow">느리게</button>' +
            '<button class="chip ' + (b.speed === "normal" ? "on" : "") + '" data-act="blinkOpt" data-key="speed" data-val="normal">보통</button>' +
            '<button class="chip ' + (b.speed === "fast" ? "on" : "") + '" data-act="blinkOpt" data-key="speed" data-val="fast">빠르게</button>' +
          '</div></div>' +
        '</div>' +
        '<div class="row" style="margin-top:10px">' +
          '<div style="flex:1"><span class="small muted" style="font-weight:800">반복 횟수</span><div class="chips" style="margin-top:4px">' +
            '<button class="chip ' + (b.repeats === 1 ? "on" : "") + '" data-act="blinkOpt" data-key="repeats" data-val="1">1회</button>' +
            '<button class="chip ' + (b.repeats === 2 ? "on" : "") + '" data-act="blinkOpt" data-key="repeats" data-val="2">2회</button>' +
            '<button class="chip ' + (b.repeats === 3 ? "on" : "") + '" data-act="blinkOpt" data-key="repeats" data-val="3">3회</button>' +
            '<button class="chip ' + (b.repeats === 0 ? "on" : "") + '" data-act="blinkOpt" data-key="repeats" data-val="0">무한</button>' +
          '</div></div>' +
        '</div>' +
        '<div class="row" style="margin-top:10px">' +
          '<div style="flex:1"><span class="small muted" style="font-weight:800">TTS 발음</span><div class="chips" style="margin-top:4px">' +
            '<button class="chip ' + (b.tts ? "on" : "") + '" data-act="blinkOpt" data-key="tts" data-val="1">🔊 켜기</button>' +
            '<button class="chip ' + (!b.tts ? "on" : "") + '" data-act="blinkOpt" data-key="tts" data-val="0">🔇 끄기</button>' +
          '</div></div>' +
        '</div>' +
        (ok ? "" : '<div class="tts-note">이 브라우저/기기에서는 TTS(speechSynthesis)를 지원하지 않아요. 시각 깜빡이는 그대로 동작해요.</div>') +
        '<button class="btn primary block" style="margin-top:12px" data-act="blinkStart" ' + (cards.length ? "" : "disabled") + '>▶ 깜빡이 시작</button>' +
        '</section>';
    }
    if (b.finished) {
      return '<div class="card sum-card fade-in"><div class="badge">깜빡이 완료</div><div class="sum-big">' + (b.ids ? b.ids.length : 0) + '</div>' +
        '<div class="sum-label">단어 · ' + Math.max(1, b.round - 1) + '회 반복 완료</div>' +
        '<div class="sum-actions"><button class="btn primary" data-act="blinkStart">한 번 더</button><button class="btn" data-act="blinkExit">학습 메뉴로</button></div></div>';
    }
    const card = App.cardMap[b.ids[b.idx]];
    if (!card) { stopBlinker(); return viewLearnMenu(); }
    const phaseLabel = ["단어", "단어 + 뜻", "단어 + 뜻 + 예문"][b.phase] || "";
    return '<div class="sess-head">' +
        '<button class="icon-btn" data-act="blinkExit" aria-label="깜빡이 종료">✕</button>' +
        '<div class="sess-title">💡 깜빡이 <span>' + (b.idx + 1) + '/' + b.ids.length + ' · ' + b.round + (b.repeats === 0 ? "회차(∞)" : "/" + b.repeats + "회차") + '</span></div>' +
        '<div class="sess-score">' + (b.tts ? (ttsAvailable() ? "🔊" : "🔇") : "🔇") + '</div>' +
      '</div>' +
      '<div class="blink-stage" data-act="blinkPause">' +
        '<div class="blink-counter">' + esc(card.setName || "") + ' · ' + phaseLabel + (b.paused ? " · ⏸ 일시정지" : "") + '</div>' +
        '<div class="blink-word' + (b.paused ? " hide" : "") + '">' + esc(card.word) + '</div>' +
        (b.phase >= 1 ? '<div class="blink-meaning fade-in">' + esc(card.meaning) + '</div>' : "") +
        (b.phase >= 2 ? '<div class="blink-ex fade-in">' + highlightExample(card) + '<div class="blink-exko">' + esc(card.exampleKo || "") + '</div></div>' : "") +
      '</div>' +
      '<div class="blink-ctrl">' +
        '<button class="icon-btn" data-act="blinkPrev" aria-label="이전 단어">⏮</button>' +
        '<button class="icon-btn" data-act="blinkPause" aria-label="일시정지/재생">' + (b.paused ? "▶" : "⏸") + '</button>' +
        '<button class="icon-btn" data-act="blinkNext" aria-label="다음 단어">⏭</button>' +
      '</div>' +
      '<p class="footnote">화면을 탭해도 일시정지/재생 · ' + (ttsAvailable() ? "TTS로 단어(en-US) → 뜻(ko-KR) → 예문(en-US)" : "이 기기는 TTS 미지원 — 시각 깜빡이만 동작") + '</p>';
  }

  function renderNav() {
    const el = document.getElementById("nav");
    if (!el) return;
    const tab = App.ui.tab;
    /* 상단 세그먼트 바(B+안) — 스크롤로 숨은 상태(navCollapsed)는 재렌더해도 유지 */
    el.className = "nav" + (navCollapsed ? " nav-hidden" : "");
    el.setAttribute("aria-hidden", navCollapsed ? "true" : "false");
    el.innerHTML = '<div class="nav-in">' +
      '<button class="' + (tab === "home" ? "on" : "") + '" data-act="tab" data-tab="home" aria-label="계획"' + (navCollapsed ? ' tabindex="-1"' : '') + '><span class="ni">🗓️</span>계획</button>' +
      '<button class="' + (tab === "list" ? "on" : "") + '" data-act="tab" data-tab="list" aria-label="암기 리스트"' + (navCollapsed ? ' tabindex="-1"' : '') + '><span class="ni">📖</span>암기</button>' +
      '<button class="' + (tab === "learn" ? "on" : "") + '" data-act="tab" data-tab="learn" aria-label="학습"' + (navCollapsed ? ' tabindex="-1"' : '') + '><span class="ni">🎯</span>학습</button>' +
      '<button class="' + (tab === "exam" ? "on" : "") + '" data-act="tab" data-tab="exam" aria-label="모의시험"' + (navCollapsed ? ' tabindex="-1"' : '') + '><span class="ni">📝</span>모의시험</button>' +
      '</div>';
  }

  function importModalHTML() {
    return '<div class="modal-ov" data-act="closeModalBg">' +
      '<div class="modal" role="dialog" aria-modal="true" aria-label="새 단어장 가져오기">' +
      '<h3>＋ 새 단어장 가져오기</h3>' +
      '<p>한 줄에 <b>단어, 뜻, 예문, 해석</b> 순서로 붙여넣으세요. 쉼표(CSV)·탭·<code>단어 - 뜻</code> 모두 지원하고, 예문·해석은 비워도 돼요.</p>' +
      '<label class="field-label" for="importName">세트 이름</label>' +
      '<input type="text" id="importName" value="" placeholder="예: 함보카 02 DAY 01">' +
      '<label class="field-label" for="importText">단어 목록 (최소: 단어, 뜻)</label>' +
      '<textarea id="importText" placeholder="ensure,[동] ~을 보장하다,The insurance company ensures that you will get help when you are in trouble.,보험회사는 당신이 어려움에 처했을 때 도움을 받을 수 있도록 보장한다.&#10;aboard,[부] 배에 승선하여"></textarea>' +
      '<div class="m-actions">' +
      '<button class="btn ghost small" data-act="closeModal">취소</button>' +
      '<button class="btn primary small" data-act="doImport">가져오기</button>' +
      '</div></div></div>';
  }

  function renderModals() {
    const el = document.getElementById("modalRoot");
    if (!el) return;
    if (App.ui.award) el.innerHTML = awardModalHTML(App.ui.award);
    else if (App.ui.modal === "import") el.innerHTML = importModalHTML();
    else el.innerHTML = "";
  }

  /* 같은 카드가 화면에 그대로 남는 재렌더(보기 선택→채점 표시, 힌트 토글, 채점 버튼 등)에서는
   * .fade-in 이 불필요하게 다시 재생되지 않게 하는 키. 카드/문제가 바뀔 때만 키가 달라진다.
   * (플래시카드는 뒤집기 = 뜻 펼침이 UX라 revealed 도 키에 넣어 기존 페이드인을 유지한다) */
  function viewFadeKey() {
    if (App.ui.view === "session") {
      const s = App.ui.session;
      if (!s || s.finished) return "session:summary";
      const card = currentCard(s);
      if (!card) return "session:summary";
      if (s.mode === "flash") return "session:" + s.idx + ":" + card.id + ":r" + (s.revealed ? 1 : 0);
      return "session:" + s.idx + ":" + card.id;
    }
    if (App.ui.view === "exam") {
      const ex = App.ui.exam;
      if (!ex || ex.finished) return "exam:result";
      const q = ex.questions[ex.idx];
      return "exam:" + ex.idx + ":" + (q ? q.cardId : "");
    }
    return App.ui.view;
  }

  function render() {
    if (!App.state) return;
    renderPocaStrip();
    renderNav();
    const v = document.getElementById("view");
    if (!v) return;
    if (!App.data && !App.loadError) { v.innerHTML = loadingHTML(); return; }
    if (App.loadError) { v.innerHTML = errorHTML(); renderModals(); return; }
    let html = "";
    switch (App.ui.view) {
      case "home": html = viewHome(); break;
      case "list": html = viewList(); break;
      case "learnMenu": html = viewLearnMenu(); break;
      case "session": html = viewSession(); break;
      case "examSetup": html = viewExamSetup(); break;
      case "exam": html = viewExam(); break;
      case "examResult": html = viewExamResult(); break;
      case "blinker": html = viewBlinker(); break;
      default: html = viewHome();
    }
    /* 풀이 화면(학습·모의시험)에서 같은 카드/문제가 그대로면 #view 에 no-fade 를 걸어
     * 새로 들어온 카드 조각의 페이드인(.fade-in) 재생을 막는다. 카드가 바뀌면 다시 재생. */
    const fadeKey = viewFadeKey();
    const skipFade = fadeKey === App.ui._lastFadeKey && (App.ui.view === "session" || App.ui.view === "exam");
    App.ui._lastFadeKey = fadeKey;
    v.className = skipFade ? "no-fade" : "";
    v.innerHTML = html;
    renderModals();
    afterRender();
  }

  function afterRender() {
    const view = App.ui.view;
    const changed = App.ui._lastView !== view;
    App.ui._lastView = view;
    if (changed) { try { window.scrollTo(0, 0); } catch (e) { /* */ } revealNav(); }
    const s = App.ui.session;
    if (view === "session" && s && !s.answered && (s.mode === "spell" || (s.mode === "cloze" && s.clozeInput === "type"))) {
      const inp = document.getElementById(s.mode === "spell" ? "spellInput" : "clozeInput");
      if (inp && document.activeElement !== inp) {
        try { inp.focus({ preventScroll: true }); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) { /* */ }
      }
    }
    if (view === "exam" && App.ui.exam && !App.ui.exam.finished) {
      const q = App.ui.exam.questions[App.ui.exam.idx];
      if (q && q.type === "spell") {
        const inp = document.getElementById("examSpellInput");
        if (inp && document.activeElement !== inp) { try { inp.focus({ preventScroll: true }); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) { /* */ } }
      }
    }
  }

  /* =====================================================================
   * 12. 액션 · 이벤트
   * ===================================================================== */
  function goTab(tab) {
    stopBlinker(); stopExamTimer();
    App.ui.award = null; App.ui.awardQueue = [];
    App.ui.tab = tab;
    if (tab === "home") { App.ui.view = "home"; App.ui.session = null; App.ui.exam = null; }
    else if (tab === "list") { App.ui.view = "list"; App.ui.session = null; App.ui.exam = null; App.ui.blinker = null; }
    else if (tab === "learn") {
      App.ui.exam = null; App.ui.blinker = null;
      /* ▶ 이어하기가 기본 — 저장된 미완료 세션이 있으면 학습 탭을 누르는 순간 그 카드/점수로 바로 복귀한다.
       * 세션 스냅샷은 탭 전환으로 지우지 않는다(일시정지). */
      const saved = resumableSession();
      App.ui.session = null;
      if (saved) { restoreSession(saved); revealNav(); return; }
      App.ui.view = "learnMenu";
    }
    else { App.ui.view = "examSetup"; App.ui.exam = null; App.ui.session = null; App.ui.blinker = null; }
    render();
    revealNav(); /* 탭 전환 때는 항상 맨 위 세그먼트 바를 보이게 초기화 */
  }
  function exitSession() {
    /* × — 진행 위치는 그대로 저장해 두고 학습 메뉴로 나온다. 메뉴의 ▶ 이어하기 로 계속하거나 [× 버리기]로 버린다. */
    const s = App.ui.session;
    const saved = s && !s.finished ? saveActiveSessionFromUi(s) : false;
    App.ui.session = null; App.ui.view = "learnMenu"; App.ui.tab = "learn";
    render();
    if (saved) toast("진행 위치 저장됨 · ▶ 이어하기로 계속하거나 × 버리기로 버려요");
  }
  function exitExam() {
    stopExamTimer();
    App.ui.exam = null; App.ui.view = "examSetup"; App.ui.tab = "exam";
    render();
  }
  function setExamFromDays(days) {
    const now = Date.now();
    const ms = startOfDay(now) + days * DAY;
    App.state.examDate = dateStr(ms);
    saveState();
    render();
  }
  function setExamTime(t) {
    App.state.examTime = validExamTime(t); // 빈 값·잘못된 값 → ""(미설정 · 00:00 기준)
    saveState();
    render();
  }
  function toggleDay(id, checked) {
    const i = App.state.selected.indexOf(id);
    if (checked && i < 0) App.state.selected.push(id);
    if (!checked && i >= 0) App.state.selected.splice(i, 1);
    if (checked && App.state.selected.length > 3) toast("2~3개 DAY 묶음이 95% 달성에 가장 효율적이에요!");
    saveState();
    render();
  }
  function togglePref(key) {
    App.state.pref[key] = !App.state.pref[key];
    saveState();
    render();
  }
  function resetProgress() {
    let ok = false;
    try { ok = window.confirm("이 브라우저의 함보카 학습 기록(진도·FSRS·시험일·가져온 단어장·포카 진행·암기 리스트 별표)을 모두 지울까요? 포카 바인더(study_lab_poca_v1)는 그대로 남아요."); } catch (e) { ok = false; }
    if (!ok) return;
    const now = Date.now();
    App.state = defaultState();
    // 무덤(tombstone)을 저장한다 — removeItem 하면 sync.js 가 원격의 옛 카드를 '이 기기에 없는 카드'로 보고 되살림
    App.state.resetAt = now;
    App.state.updatedAt = now;
    App.state.activeSession = { updatedAt: now, data: null }; // 진행 중 세션도 resetAt tombstone 으로 비움
    saveState();
    ListStore.reset(now); // 별표도 resetAt tombstone 으로 비워 다른 기기에서 부활하지 않게
    App.ui.session = null; App.ui.exam = null; App.ui.blinker = null;
    App.ui.list = null;
    App.ui.view = "home"; App.ui.tab = "home";
    rebuildIndex();
    render();
    toast("학습 기록을 초기화했어요.");
  }

  function handleAct(act, el, e) {
    const ds = el.dataset || {};
    switch (act) {
      case "tab": goTab(ds.tab); return;
      case "reload": App.loadError = null; initData(); return;
      case "examDate": return; // change 이벤트에서 처리
      case "examTime": return; // change 이벤트에서 처리
      case "examChip": setExamFromDays(Number(ds.days) || 7); return;
      case "examTimeChip": setExamTime(ds.time); return;
      case "selectAll": App.state.selected = App.sets.map(function (s) { return s.id; }); saveState(); render(); toast("전체 " + App.sets.length + "세트(" + App.allCards.length + "단어)를 선택했어요."); return;
      case "selectNone": App.state.selected = []; saveState(); render(); return;
      case "startPlan": startPlan(); return;
      case "startMode": startMode(ds.mode); return;
      case "openList": goTab("list"); return;
      case "listMask": {
        const L = listUi();
        const m = (ds.mask === "meaning" || ds.mask === "word") ? ds.mask : "all";
        if (L.mask !== m) { L.mask = m; L.revealed = {}; }
        render(); return;
      }
      case "listFilter": {
        const L = listUi();
        L.filter = (ds.filter === "star" || ds.filter === "unmastered") ? ds.filter : "all";
        if (App.ui.view !== "list") goTab("list"); else render();
        return;
      }
      case "listScope": {
        const L = listUi();
        L.scope = ds.scope === "all" ? "all" : "selected";
        render(); return;
      }
      case "listRow": {
        const L = listUi();
        if (L.mask !== "meaning" && L.mask !== "word") return;
        if (L.revealed[ds.id]) delete L.revealed[ds.id]; else L.revealed[ds.id] = 1;
        render(); return;
      }
      case "listStar": {
        if (!ds.id) return;
        const on = ListStore.toggle(ds.id);
        toast(on ? "★ 별표(모름)로 표시했어요" : "☆ 별표를 뺐어요");
        render(); return;
      }
      case "listSpeak": {
        const c = App.cardMap[ds.id] || null;
        if (c) { try { speak(c.word, "en-US", 0.9); } catch (e) { /* TTS 미지원/차단 → 조용히 무시 */ } }
        return;
      }
      case "listQuiz": {
        if (!selectedCards().length) { toast("계획 탭에서 DAY를 먼저 체크하면 그 DAY로 퀴즈를 시작해요."); return; }
        startMode("quiz"); return;
      }
      case "exitSession": exitSession(); return;
      case "resumeSession": resumeSession(); return;
      case "discardSession": discardSession(); return;
      case "flipCard": toggleFlashReveal(); return;
      case "toggleFlashEx": App.state.pref.flashShowEx = !App.state.pref.flashShowEx; saveState(); render(); return;
      case "grade": flashGrade(Number(ds.g) || 3); return;
      case "toggleHint": { const s = App.ui.session; if (s) { s.showHint = !s.showHint; saveActiveSessionFromUi(s); render(); } return; }
      case "toggleDir": {
        const s = App.ui.session; if (s && s.mode === "quiz" && !s.answered) {
          App.state.pref.quizDir = (App.state.pref.quizDir === "ko2en") ? "en2ko" : "ko2en";
          saveState(); buildQuestion(s); saveActiveSessionFromUi(s); render();
        }
        return;
      }
      case "pickOpt": pickOption(Number(ds.i)); return;
      case "nextQ": sessionNext(); return;
      case "clozeMode": {
        const s = App.ui.session; if (s && s.mode === "cloze") {
          s.clozeInput = ds.mode === "type" ? "type" : "mc";
          App.state.pref.clozeInput = s.clozeInput; saveState();
          buildQuestion(s); saveActiveSessionFromUi(s); render();
        }
        return;
      }
      case "spellSubmit": submitTyped(); return;
      case "spellFirst": { const s = App.ui.session; if (s) { s.firstHint = true; saveActiveSessionFromUi(s); render(); } return; }
      case "speakWord": { const s = App.ui.session; const c = currentCard(s); if (c) speak(c.word, "en-US", 0.9); return; }
      case "togglePref": togglePref(ds.pref); return;
      case "retryWrong": {
        const s = App.ui.session; if (s && s.wrongIds.length) startSession(s.mode, s.wrongIds.slice(), { title: s.title + " · 오답 재시험", source: "wrong" });
        return;
      }
      case "startBlinker": return; // blinkStart 는 blinkStart 액션
      case "blinkStart": blinkStart(); return;
      case "blinkPause": blinkTogglePause(); return;
      case "blinkPrev": blinkStep(-1); return;
      case "blinkNext": blinkStep(1); return;
      case "blinkExit": stopBlinker(); App.ui.blinker = null; App.ui.view = "learnMenu"; App.ui.tab = "learn"; render(); return;
      case "blinkOpt": {
        const b = App.ui.blinker; if (!b) return;
        if (ds.key === "speed") b.speed = ds.val;
        else if (ds.key === "repeats") b.repeats = Number(ds.val);
        else if (ds.key === "tts") b.tts = ds.val === "1";
        render(); return;
      }
      case "examCount": App.ui.examSetupCount = ds.n; render(); return;
      case "examStart": startExamFromSetup(); return;
      case "examPick": examPick(Number(ds.i)); return;
      case "examNext": examNext(); return;
      case "examSpeak": { const ex = App.ui.exam; if (ex && ex.questions[ex.idx]) { const c = App.cardMap[ex.questions[ex.idx].cardId]; if (c) speak(c.word, "en-US", 0.9); } return; }
      case "examExit": {
        let ok = false; try { ok = window.confirm("모의시험을 중단할까요? 지금까지 푼 답은 저장되지 않아요."); } catch (er) { ok = false; }
        if (ok) exitExam(); return;
      }
      case "examRetryWrong": retryExamWrong(); return;
      case "examAgain": App.ui.exam = null; App.ui.view = "examSetup"; App.ui.tab = "exam"; render(); return;
      case "goHome": goTab("home"); return;
      case "openImport": App.ui.modal = "import"; renderModals(); return;
      case "closeModal": App.ui.modal = null; renderModals(); return;
      case "closeModalBg": if (e && e.target && e.target.classList && e.target.classList.contains("modal-ov")) { App.ui.modal = null; renderModals(); } return;
      case "doImport": doImport(); return;
      case "closeAward": closeAward(); return;
      case "awardBg": if (e && e.target && e.target.classList && e.target.classList.contains("modal-ov")) closeAward(); return;
      case "resetProgress": resetProgress(); return;
      default: return;
    }
  }

  function onDocClick(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    const el = t.closest("[data-act]");
    if (el) {
      const act = el.getAttribute("data-act");
      if (act === "toggleDay" || act === "examDate" || act === "examTime") return; // change 이벤트 전용
      handleAct(act, el, e);
      return;
    }
    const fc = t.closest("#flashCard");
    if (fc && App.ui.view === "session" && App.ui.session && App.ui.session.mode === "flash") {
      toggleFlashReveal();
    }
  }
  function onDocChange(e) {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const act = t.getAttribute("data-act");
    if (act === "toggleDay") { toggleDay(t.getAttribute("data-id"), !!t.checked); return; }
    if (act === "examDate") {
      const v = t.value || "";
      App.state.examDate = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
      saveState();
      render();
      return;
    }
    if (act === "examTime") {
      const v = t.value || "";
      App.state.examTime = validExamTime(v); // 빈 값 → ""(미설정) · 다시 00:00 기준
      saveState();
      render();
      return;
    }
  }
  function onDocInput(e) {
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === "spellInput" || t.id === "clozeInput") {
      const s = App.ui.session; if (s) s.answerInput = t.value;
    } else if (t.id === "examSpellInput") {
      const ex = App.ui.exam; if (ex) ex.input = t.value;
    }
  }
  function onDocKey(e) {
    if (e.key !== "Enter") return;
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === "spellInput" || t.id === "clozeInput") { e.preventDefault(); submitTyped(); }
    else if (t.id === "examSpellInput") { e.preventDefault(); examNext(); }
  }

  /* 플래시카드 스와이프: 오른쪽 = 알음(3), 왼쪽 = 모름(1)
   * · Pointer Events 하나로 터치·마우스·펜을 처리한다(터치/마우스 중복 발화 없음).
   * · 카드가 손가락을 따라 translate3d(dx) + 미세 rotate 로 움직이고,
   *   |dx| >= 20 이면 .will-again / .will-good, |dx| >= 48 이면 카드 안 배지(← 모름 / 알음 →)를 띄운다.
   * · 손을 뗄 때 ① |dx| >= 48(느린 드래그) 또는 ② 짧은 빠른 플릭(|dx| >= 28 · 최근 속도 >= 0.35 px/ms)
   *   이면서 가로가 세로보다 우세(|dx| >= |dy|)하면 등급 적용, 아니면·pointercancel 이면 제자리로 스냅백.
   * · 수평 의도는 |dx| >= 10 && |dx| >= |dy| 에서 잡는다. 초반이 세로로 기울어도 제스처를 버리지 않고
   *   계속 지켜보다가 가로가 우세해지면 활성화(진짜 세로 스크롤이면 브라우저가 pointercancel 로 정리).
   * · 카드를 좌우로 밀 때 문서 가로 overflow 가 생기지 않도록 .wrap 이 가로를 clip 한다(vocab.css) —
   *   안 그러면 모바일 브라우저가 레이아웃 뷰포트를 넓히며 scrollY 를 0 으로 리셋해 #nav 가 튀어나온다.
   * · 스와이프로 드래그한 뒤 뒤따르는 click 은 캡처 단계에서 막아 새 카드가 실수로 뒤집히지 않는다.
   *   (카드 안 .fc-exbtn(예문 보기)에서 시작해도 수평으로 끌면 스와이프로 인정, 가만히 탭하면 버튼 클릭) */
  const SWIPE_SLOP = 12;        // 탭(뒤집기)으로 인정하는 최대 이동
  const SWIPE_INTENT = 10;      // 수평 의도 판정 시작(|dx| >= 10 && |dx| >= |dy|)
  const SWIPE_ON = 20;          // 방향 하이라이트(.will-*) 시작
  const SWIPE_TRIGGER = 48;     // 등급 확정 거리 임계값(느린 드래그)
  const SWIPE_FLICK_DIST = 28;  // 빠른 플릭으로 인정하는 최소 거리
  const SWIPE_FLICK_V = 0.35;   // 빠른 플릭 최소 속도(px/ms)
  const SWIPE_AXIS = 1.0;       // 가로 우세 비율(가로 >= 세로)
  const SWIPE_MAX_SHIFT = 180;  // 카드가 따라오는 최대 px
  const SWIPE_BLOCK_MS = 350;   // 스와이프 뒤 유령 click 차단 시간
  const SWIPE_VEL_WINDOW = 120; // 플릭 속도 계산 최근 구간(ms)
  let swipe = null;
  let swipeBlockClickUntil = 0;
  function swipeNow() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
  /* 손을 뗄 때의 최근 속도(px/ms) — 최근 120ms 안에 움직인 폭으로 계산한다(멈칫한 뒤 놓으면 느리게 나와 플릭 불인정).
   * 짧은 제스처(전체가 120ms 이내)는 down 지점부터 전체 이동으로 계산 — Chrome 이 pointermove 를
   * 프레임 단위로 합쳐서(마지막 좌표 하나만 전달) 샘플이 1개뿐이어도 빠른 플릭을 놓치지 않는다. */
  function swipeSpeedAtUp(st, x, t) {
    if (t - st.t0 <= SWIPE_VEL_WINDOW) return Math.abs(x - st.x) / Math.max(8, t - st.t0);
    const h = st.hist || [];
    let ref = null;
    for (let i = 0; i < h.length; i++) {
      if (t - h[i].t <= SWIPE_VEL_WINDOW) { ref = h[i]; break; }
    }
    if (!ref) ref = h.length ? h[h.length - 1] : { t: st.t0, x: st.x };
    return Math.abs(x - ref.x) / Math.max(8, t - ref.t);
  }

  function swipeFc() {
    if (!App.ui || App.ui.view !== "session") return null;
    const s = App.ui.session;
    if (!s || s.mode !== "flash") return null;
    return document.getElementById("flashCard");
  }
  function swipeBadge(fc) { return fc && fc.querySelector ? fc.querySelector(".fc-swipe-badge") : null; }
  /* 카드 시각 상태 초기화 — snap=true 면 transition 으로 translate3d(0,0,0) 복귀 */
  function swipeClearVisual(fc, snap) {
    if (!fc) return;
    fc.classList.remove("dragging", "will-again", "will-good", "swipe-armed");
    const badge = swipeBadge(fc);
    if (badge) { badge.classList.remove("again", "good"); badge.textContent = ""; }
    if (!snap) { fc.style.transform = ""; return; }
    fc.classList.add("snapping");
    fc.style.transform = "translate3d(0, 0, 0) rotate(0deg)";
    let done = false;
    const onEnd = function (ev) {
      /* border-color transitionend(.12s)에 끊기지 않게 transform 종료만 기다린다 */
      if (ev && ev.propertyName && ev.propertyName !== "transform") return;
      finish();
    };
    const finish = function () {
      if (done) return; done = true;
      try { fc.removeEventListener("transitionend", onEnd); } catch (e) { /* */ }
      fc.classList.remove("snapping");
      if (!fc.classList.contains("dragging")) fc.style.transform = "";
    };
    try { fc.addEventListener("transitionend", onEnd); } catch (e) { /* */ }
    setTimeout(finish, 300);
  }
  function swipeSetOffset(fc, dx) {
    const shift = Math.max(-SWIPE_MAX_SHIFT, Math.min(SWIPE_MAX_SHIFT, dx));
    const rot = Math.max(-8, Math.min(8, dx * 0.04)); // 미세 기울기(최대 ±8도)
    fc.style.transform = "translate3d(" + shift.toFixed(1) + "px, 0, 0) rotate(" + rot.toFixed(2) + "deg)";
    fc.classList.toggle("will-again", dx < -SWIPE_ON);
    fc.classList.toggle("will-good", dx > SWIPE_ON);
    fc.classList.toggle("swipe-armed", Math.abs(dx) >= SWIPE_TRIGGER);
    const badge = swipeBadge(fc);
    if (badge) {
      if (dx < 0) { badge.classList.add("again"); badge.classList.remove("good"); badge.textContent = "← 모름"; }
      else if (dx > 0) { badge.classList.add("good"); badge.classList.remove("again"); badge.textContent = "알음 →"; }
    }
  }
  function onSwipeDown(e) {
    if (e.pointerType === "mouse" && typeof e.button === "number" && e.button !== 0) return;
    if (swipe) {
      /* 멀티터치 두 번째 손가락은 무시. 새 주 포인터가 내려왔는데 이전 swipe 가 남아 있으면
       * (up/cancel 유실) 낡은 상태를 버리고 새 제스처를 받는다 — 한 번 걸리면 이후 스와이프가
       * 전부 죽는 일을 막는다. */
      if (e.isPrimary === false || e.pointerId === swipe.id) return;
      swipe = null;
    }
    swipeBlockClickUntil = 0; // 새 터치 시작 — 이전 스와이프의 click 차단 플래그는 해제
    const t = e.target;
    if (!t || !t.closest) return;
    const fc = t.closest("#flashCard");
    if (!fc || fc !== swipeFc()) return;
    /* 예문 보기 버튼(.fc-exbtn)도 스와이프 시작을 막지 않는다 — 버튼이 카드 한가운데에 있어
     * 거기서 시작한 스와이프가 통째로 씹히던 문제. 가만히 탭하면(수평 의도 미달) 기존처럼 버튼 클릭. */
    swipe = {
      id: e.pointerId, x: e.clientX, y: e.clientY, fc: fc,
      active: false, captured: false, t0: swipeNow(), hist: []
    };
  }
  function onSwipeMove(e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    const fc = swipe.fc;
    if (!fc || !document.body.contains(fc)) { swipe = null; return; }
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    /* 속도(플릭) 판정용 샘플 — 최근 8개만 보관 */
    swipe.hist.push({ t: swipeNow(), x: e.clientX });
    if (swipe.hist.length > 8) swipe.hist.shift();
    if (!swipe.active) {
      if (adx >= SWIPE_INTENT && adx >= ady * SWIPE_AXIS) {
        /* 수평 의도 확정 — 이제부터 카드가 따라오고 기본 동작(선택 등)을 막는다 */
        swipe.active = true;
        fc.classList.add("dragging");
        /* 터치·펜은 브라우저가 원래 대상에 암묵적 포인터 캡처를 걸어 두므로 마우스만 명시적으로 캡처한다
         * (암묵 캡처 중 setPointerCapture 로 대상을 바꾸면 이전 대상에 lostpointercapture 가 오므로 피한다) */
        if (!swipe.captured && e.pointerType === "mouse") {
          swipe.captured = true;
          try { fc.setPointerCapture(e.pointerId); } catch (er) { /* */ }
        }
      } else {
        /* 아직 판정 전. 예전엔 여기서 |dy| 가 크면 swipe=null 로 제스처를 버렸는데, 스와이프 초반 몇 px 이
         * 세로로 기울었다고 통째로 씹혔다. 이제 버리지 않고 계속 지켜본다 — 진짜 세로 스크롤이면
         * 브라우저가 스크롤을 시작하며 pointercancel 로 정리하고, 가로가 우세해지면 위 조건으로 활성화. */
        return;
      }
    }
    if (e.cancelable) { try { e.preventDefault(); } catch (er) { /* */ } }
    swipeSetOffset(fc, dx);
  }
  function onSwipeUp(e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    const st = swipe; swipe = null;
    const fc = st.fc;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    const horiz = adx >= ady * SWIPE_AXIS;
    /* pointermove 가 한 번도 안 왔어도 최종 이동이 수평 의도 이상이면 스와이프로 판정(아주 빠른 플릭) */
    if (!st.active && !(adx >= SWIPE_INTENT && horiz)) {
      /* 탭(|dx|,|dy| < 12)은 그대로 click → 뒤집기. 살짝이라도 끌었으면 뒤집히지 않게 click 만 막는다 */
      if (adx >= SWIPE_SLOP || ady >= SWIPE_SLOP) swipeBlockClickUntil = Date.now() + SWIPE_BLOCK_MS;
      return;
    }
    swipeBlockClickUntil = Date.now() + SWIPE_BLOCK_MS; // 스와이프 뒤 뒤따르는 click 차단(새 카드 뒤집힘 방지)
    if (fc && document.body.contains(fc)) swipeClearVisual(fc, true);
    const speed = swipeSpeedAtUp(st, e.clientX, swipeNow()); // px/ms
    const dragPass = adx >= SWIPE_TRIGGER;
    const flickPass = adx >= SWIPE_FLICK_DIST && speed >= SWIPE_FLICK_V;
    if (horiz && (dragPass || flickPass)) {
      const s = App.ui.session;
      if (s && s.mode === "flash" && App.ui.view === "session") {
        if (e.cancelable) { try { e.preventDefault(); } catch (er) { /* */ } }
        flashGrade(dx < 0 ? 1 : 3);
      }
    }
  }
  function onSwipeCancel(e) {
    if (!swipe) return;
    if (e && e.pointerId !== undefined && e.pointerId !== swipe.id) return;
    const st = swipe; swipe = null;
    if (st.active) swipeBlockClickUntil = Date.now() + SWIPE_BLOCK_MS;
    if (st.fc && document.body.contains(st.fc)) swipeClearVisual(st.fc, true);
  }
  function onSwipeClickCapture(e) {
    if (Date.now() < swipeBlockClickUntil) {
      swipeBlockClickUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function bindEvents() {
    document.addEventListener("click", onSwipeClickCapture, true); // 스와이프 뒤 유령 click 차단
    document.addEventListener("click", onDocClick);
    document.addEventListener("change", onDocChange);
    document.addEventListener("input", onDocInput);
    document.addEventListener("keydown", onDocKey);
    if (window.PointerEvent) {
      document.addEventListener("pointerdown", onSwipeDown);
      document.addEventListener("pointermove", onSwipeMove);
      document.addEventListener("pointerup", onSwipeUp);
      document.addEventListener("pointercancel", onSwipeCancel);
    } else {
      /* Pointer Events 가 없는 아주 오래된 웹뷰만을 위한 터치 폴백(터치 전용 · 중복 없음) */
      document.addEventListener("touchstart", function (e) {
        const tp = e.changedTouches && e.changedTouches[0]; if (!tp) return;
        const t = e.target; if (t && t.closest && t.closest(".fc-exbtn")) return;
        onSwipeDown({ target: t, pointerId: tp.identifier, pointerType: "touch", clientX: tp.clientX, clientY: tp.clientY, button: 0 });
      }, { passive: true });
      document.addEventListener("touchmove", function (e) {
        const tp = e.changedTouches && e.changedTouches[0]; if (!tp) return;
        onSwipeMove({ pointerId: tp.identifier, clientX: tp.clientX, clientY: tp.clientY, cancelable: e.cancelable, preventDefault: function () { e.preventDefault(); } });
      }, { passive: false });
      document.addEventListener("touchend", function (e) {
        const tp = e.changedTouches && e.changedTouches[0]; if (!tp) return;
        onSwipeUp({ pointerId: tp.identifier, clientX: tp.clientX, clientY: tp.clientY, cancelable: e.cancelable, preventDefault: function () { e.preventDefault(); } });
      }, { passive: false });
      document.addEventListener("touchcancel", function (e) {
        const tp = e.changedTouches && e.changedTouches[0]; if (!tp) return;
        onSwipeCancel({ pointerId: tp.identifier });
      }, { passive: true });
    }
    window.addEventListener("resize", measureTopbar);
    window.addEventListener("scroll", onWindowScroll, { passive: true });
  }
  /* 상단 고정 바(.topbar) 높이를 CSS 변수로 —
   *  --topbar-in-h : 상단 세그먼트 내비(.nav)가 sticky 로 붙는 높이(헤더 높이)
   *  --topbar-h    : 암기 리스트의 sticky 컨트롤 바(.lv-bar)가 붙는 높이 — 헤더 + 보이는 내비 높이 */
  function measureTopbar() {
    try {
      const tb = document.querySelector(".topbar");
      if (!tb) return;
      const th = Math.round(tb.getBoundingClientRect().height);
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty("--topbar-in-h", th + "px");
      const navEl = document.getElementById("nav");
      const nh = (navEl && !navCollapsed) ? Math.round(navEl.getBoundingClientRect().height) : 0;
      rootStyle.setProperty("--topbar-h", (th + nh) + "px");
    } catch (e) { /* */ }
  }

  /* ── 상단 세그먼트 내비 자동 숨김 (B+안) ──
   * 맨 위(scrollY <= 40)에서는 항상 보이고, 아래로 스크롤(delta > 8)하면 헤더 뒤로 슬라이드해 숨고,
   * 위로 스크롤(delta < -8)하면 다시 나타난다. transform/opacity 만 바꿔 layout·scroll anchoring 충격이 없다.
   * 탭 전환·뷰 전환(afterRender / goTab)에서는 항상 보이게 초기화하고,
   * 토글 직후 잠깐(240ms)은 스크롤 이벤트를 무시해 당김 새로고침·작은 레이아웃 변화로 깜박이지 않게 한다. */
  let navCollapsed = false, navLastY = 0, navRaf = 0, navGuardUntil = 0, navLastDocH = 0;
  const NAV_TOP_SHOW = 40, NAV_DELTA = 8, NAV_GUARD_MS = 240, NAV_GRADE_GUARD_MS = 320, NAV_FLIP_GUARD_MS = 160;
  function navNow() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
  function setNavCollapsed(h) {
    const navEl = document.getElementById("nav");
    if (!navEl || navCollapsed === h) return;
    navCollapsed = !!h;
    navEl.classList.toggle("nav-hidden", navCollapsed);
    navEl.setAttribute("aria-hidden", navCollapsed ? "true" : "false");
    Array.prototype.forEach.call(navEl.querySelectorAll("button"), function (btn) { btn.tabIndex = navCollapsed ? -1 : 0; });
    measureTopbar();
  }
  function navResetBaseline(ms) {
    navLastY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    navLastDocH = document.documentElement.scrollHeight;
    navGuardUntil = navNow() + (ms || NAV_GUARD_MS);
  }
  function revealNav() {
    setNavCollapsed(false);
    navResetBaseline();
    measureTopbar();
  }
  function onWindowScroll() {
    if (navRaf) return;
    navRaf = requestAnimationFrame(function () {
      navRaf = 0;
      const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
      const docH = document.documentElement.scrollHeight;
      if (navNow() < navGuardUntil) { navLastY = y; navLastDocH = docH; return; }
      const dy = y - navLastY;
      /* 카드 채점·뒤집기·예문/힌트 접기 등으로 문서 높이가 줄어 스크롤이 위로 당겨진(clamp) 프레임은
       * 사용자가 위로 스크롤한 게 아니다 — 줄어든 높이만큼 당겨진 경우로 한정해 무시하고 기준선만 옮긴다. */
      const shrunk = navLastDocH - docH;
      const atBottom = y >= Math.max(0, docH - window.innerHeight) - 2;
      if (dy < 0 && shrunk > 0 && atBottom && -dy <= shrunk + 2) { navLastY = y; navLastDocH = docH; return; }
      if (y <= NAV_TOP_SHOW) setNavCollapsed(false);
      else if (dy > NAV_DELTA) setNavCollapsed(true);
      else if (dy < -NAV_DELTA) setNavCollapsed(false);
      navLastY = y; navLastDocH = docH;
    });
  }

  /* =====================================================================
   * 13. 초기화
   * ===================================================================== */
  function initData() {
    if (!App.state) App.state = loadState();
    render();
    fetch("data/hamboka.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (json) {
        App.data = json;
        App.loadError = null;
        rebuildIndex();
        App.state.selected = App.state.selected.filter(function (id) { return App.sets.some(function (s) { return s.id === id; }); });
        (App.state.customSets || []).forEach(function (cs) {
          if (!Array.isArray(cs.cards)) cs.cards = [];
        });
        saveState();
        render();
      })
      .catch(function (err) {
        App.loadError = String((err && err.message) || err || "네트워크 오류");
        render();
      });
  }
  function init() {
    App.state = loadState();
    bindEvents();
    measureTopbar();
    render();
    initData();
  }
  /* ☁ GitHub 진척도 동기화 반영 (sync.js → progresssync:applied)
   * 항상 상태·인덱스·포카 바는 갱신하되, 풀이 중(session·exam·blinker 진행)에는 render() 로
   * #view 를 통째로 갈아 끼우지 않는다 — 카드(.flash-card/.q-card.fade-in)가 지워졌다
   * 다시 생기며 하얀 카드가 깜빡이던 원인. 홈·계획·암기 리스트·결과 화면은 기존처럼 render(). */
  function isQuizInProgress() {
    const v = App.ui.view;
    if (v === "session") { const s = App.ui.session; return !!(s && !s.finished); }
    if (v === "exam") { const ex = App.ui.exam; return !!(ex && !ex.finished); }
    if (v === "blinker") { const b = App.ui.blinker; return !!(b && b.running && !b.finished); }
    return false;
  }
  window.addEventListener("progresssync:applied", function () {
    App.state = loadState();
    try { TimeReward.reload(); } catch (e) { /* */ }
    if (App.data) rebuildIndex();
    renderPocaStrip();
    if (isQuizInProgress()) return; /* 풀이 중: 카드 DOM 유지 · 상태·포카 바만 조용히 갱신 */
    render();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

})(typeof window !== "undefined" ? window : globalThis);
