/*! HYP ENGLISH 100점 확인하기 → 🎰 룰렛 STOP 뽑기 (함보카 · study-lab 공용)
 *
 *  흐름
 *   1) `🎉 HYP 100점 확인하기` 클릭 → 오라클 `GET /study/reward/hyp/check`
 *      → HYP 성적에서 아직 안 받은 100점 시험 목록(미수령)을 받는다. (지급 없음)
 *   2) 100점 발견 → 풀스크린 "축하합니다! 100점입니다!" + 폭죽(confetti) + 시험 정보
 *   3) `🎰 포카 뽑기 시작` → 룰렛이 빠르게 회전 → `⏹ STOP` 클릭
 *      → 오라클 `POST /study/reward/hyp/claim` (claim_id 로 멱등)
 *        · 오라클 서버가 poca.js 확률(범규40·태현25·수빈20·연준10·휴닝카이5,
 *          한쪽 시즌만 미완성이면 그 시즌 70% · 아니면 50/50)로 1조각을 추첨하고
 *          RSA-2048(RS256 · prev_hash 체인) 영수증으로 결과를 확정한다.
 *      → 클라이언트 룰렛은 서버가 확정한 칸(result.card)으로 정확히 감속 정지한다.
 *        · 단일 rAF + performance.now() 상태머신: idle → spinning → waiting_claim(등속 유지)
 *          → decelerating(C¹ 연속 3차 Hermite 감속 · 시작 각속도 ω₀ 를 그대로 이어받아 0°/s 로 정지)
 *          → landed. 바퀴는 한 번만 그려 CSS transform(GPU 합성)으로 회전하고, 칸 경계를 지날 때마다
 *          포인터가 스프링으로 살짝 튕겼다 돌아온다.
 *      → `Poca` 저장소(study_lab_poca_v1 v2)에 서버 확정 카드를 반영(같은 poca_code 는 1회만).
 *   4) 100점 시험당 4조각(포카 1장) → 1/4, 2/4, 3/4, 4/4 네 번 룰렛 STOP. 4/4 가 끝나면 부모님
 *      /study/admin 감사 로그 문구 "HYP 영어 100점 보상 - {시험명} ({영역}) · 포카 4조각".
 *
 *  의존: 없음 (바닐라 JS · localStorage · fetch · canvas). poca.js/vocab.js 와 같은
 *  `study_lab_poca_v1` (v2) 스키마를 직접 읽고 쓴다(둘 다 normalize 후 렌더하므로 호환).
 *  sync.js 가 localStorage 변경을 감지해 sync-data `data/progress.json` 으로 자동 동기화한다.
 */
(function (root) {
  "use strict";

  var STORE_KEY = "study_lab_poca_v1";
  var RECEIPT_KEY = "study_lab_reward_receipt_v1";
  var PER_CARD = 4;
  var PIECES_PER_EXAM = 4;       // 100점 시험 1건당 지급 조각 수 = 포카 1장(4조각)
  var HISTORY_MAX = 120;
  var DEFAULT_API = "http://151.145.74.100:5000/study/reward/hyp";
  var WHEEL_SEG = 360 / 10;
  var SPIN_SPEED = 780;          // °/s (룰렛 기본 회전 속도)
  var DECEL_TURNS = 4;           // STOP 후 추가 회전 수(최소)
  var DECEL_MS = 3200;           // 감속 정지 시간(ms)
  var REDUCED_DECEL_MS = 650;    // prefers-reduced-motion 감속 시간(ms)
  var POINTER_KICK = 500;        // 칸 경계 통과 1회당 포인터 임펄스(°/s) — 스프링이 반주기 안에 되돌아오는 크기
  var POINTER_WN = 65;           // 포인터 스프링 고유진동수(rad/s) — 경계 간격(≈46ms)과 반주기가 비슷해 한 번씩 튕겨 돌아온다
  var POINTER_ZETA = 0.3;        // 포인터 스프링 감쇠비(가볍게 한 번 오버슈트 후 정지)
  var POINTER_MAX = 9;           // 포인터 최대 꺾임(°)

  var MEMBERS = [
    { id: "beomgyu", name: "범규", grade: "N", cls: "n", prob: 40, c1: "#7cc4a0", c2: "#2f8f6a" },
    { id: "taehyun", name: "태현", grade: "N+", cls: "np", prob: 25, c1: "#7fb6ff", c2: "#3f6fd8" },
    { id: "soobin", name: "수빈", grade: "R", cls: "r", prob: 20, c1: "#b79cff", c2: "#6a4bd5" },
    { id: "yeonjun", name: "연준", grade: "SR", cls: "sr", prob: 10, c1: "#ffd36e", c2: "#d68f1e" },
    { id: "hueningkai", name: "휴닝카이", grade: "SSR", cls: "ssr", prob: 5, c1: "#ff9ac2", c2: "#d94b92" }
  ];
  var SEASONS = [
    { id: "s1", tag: "S1", label: "시즌 1", title: "Perfect Storm", prefix: "" },
    { id: "s2", tag: "S2", label: "시즌 2", title: "7TH YEAR", prefix: "s2_" }
  ];
  var MEMBER_BY_ID = {};
  MEMBERS.forEach(function (m) { MEMBER_BY_ID[m.id] = m; });
  var SEASON_BY_ID = {};
  SEASONS.forEach(function (s) { SEASON_BY_ID[s.id] = s; });
  var CARDS = [];
  var CARD_BY_ID = {};
  SEASONS.forEach(function (s) {
    MEMBERS.forEach(function (m) {
      var c = {
        id: s.prefix + m.id, member: m.id, name: m.name, grade: m.grade, cls: m.cls, prob: m.prob,
        season: s.id, seasonTag: s.tag, seasonLabel: s.label, seasonTitle: s.title, c1: m.c1, c2: m.c2
      };
      CARDS.push(c);
      CARD_BY_ID[c.id] = c;
    });
  });

  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function mod360(x) { return ((x % 360) + 360) % 360; }
  function newClaimId() {
    var s = "";
    try {
      var a = new Uint8Array(8);
      (root.crypto || root.msCrypto).getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += ("0" + a[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < 4; j++) s += Math.floor(Math.random() * 0xffffffff).toString(16);
    }
    return "hypc_" + Date.now().toString(36) + "_" + s;
  }
  function prefersReducedMotion() {
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  /**
   * 학습지원 앱 WebView 는 https 페이지에서 http 오라클로 보내는 fetch(active mixed content)를
   * v1.5.4 부터 허용한다. 그보다 오래된 앱이면 실패 원인이 "잠시 뒤 재시도"가 아니므로 안내를 붙인다.
   */
  function oldAppHint() {
    try {
      var m = /StudySupport\/(\d+)\.(\d+)\.(\d+)/.exec((root.navigator && root.navigator.userAgent) || "");
      if (!m) return "";
      var a = [+m[1], +m[2], +m[3]];
      var ok = (a[0] > 1) || (a[0] === 1 && (a[1] > 5 || (a[1] === 5 && a[2] >= 4)));
      return ok ? "" : " 학습지원 앱을 v1.5.4 이상으로 업데이트해 주세요.";
    } catch (e) { return ""; }
  }

  /* ────────────────────────────────────────────── 포카 저장소 (poca.js v2 와 동일 스키마) ── */
  function normalizePoca(raw) {
    var st = { v: 2, rev: num(raw && raw.rev, 0), pieces: {}, dup: {}, dupSeq: {}, special: {}, awardedQuestions: {}, completedCount: 0, history: [] };
    st.rev = Math.max(0, Math.floor(st.rev));
    if (!raw || typeof raw !== "object") {
      CARDS.forEach(function (c) { st.pieces[c.id] = 0; st.dup[c.id] = 0; st.dupSeq[c.id] = 0; });
      return st;
    }
    var sp = (raw.pieces && typeof raw.pieces === "object") ? raw.pieces : {};
    var sd = (raw.dup && typeof raw.dup === "object") ? raw.dup : {};
    var sq = (raw.dupSeq && typeof raw.dupSeq === "object") ? raw.dupSeq : {};
    CARDS.forEach(function (c) {
      var n = Math.max(0, Math.floor(num(sp[c.id], 0)));
      var d = Math.max(0, Math.floor(num(sd[c.id], 0)));
      if (n > PER_CARD) { d += n - PER_CARD; n = PER_CARD; }
      st.pieces[c.id] = n; st.dup[c.id] = d;
      st.dupSeq[c.id] = Math.max(0, Math.floor(num(sq[c.id], 0)));
    });
    if (Array.isArray(raw.special)) {
      raw.special.forEach(function (k) { if (CARD_BY_ID[k] && st.pieces[k] >= PER_CARD) st.special[k] = true; });
    } else if (raw.special && typeof raw.special === "object") {
      Object.keys(raw.special).forEach(function (k) { if (raw.special[k] && CARD_BY_ID[k] && st.pieces[k] >= PER_CARD) st.special[k] = true; });
    }
    if (Array.isArray(raw.awardedQuestions)) {
      raw.awardedQuestions.forEach(function (k) { var c = String(k || "").trim().toUpperCase(); if (c) st.awardedQuestions[c] = {}; });
    } else if (raw.awardedQuestions && typeof raw.awardedQuestions === "object") {
      Object.keys(raw.awardedQuestions).forEach(function (k) {
        var c = String(k || "").trim().toUpperCase();
        if (c) st.awardedQuestions[c] = raw.awardedQuestions[k] === true ? {} : raw.awardedQuestions[k];
      });
    }
    if (Array.isArray(raw.history)) st.history = raw.history.slice(0, HISTORY_MAX);
    st.completedCount = countCompleted(st);
    return st;
  }
  function countCompleted(st) {
    var n = 0;
    CARDS.forEach(function (c) { if (st.pieces[c.id] >= PER_CARD) n++; });
    return n;
  }
  function readPoca() {
    var raw = null;
    try { raw = JSON.parse(root.localStorage.getItem(STORE_KEY) || "null"); } catch (e) { raw = null; }
    return normalizePoca(raw);
  }
  function writePoca(st) {
    st.v = 2;
    st.completedCount = countCompleted(st);
    try { root.localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (e) { /* 저장소 차단 */ }
  }
  function getPocaPieces() {
    var raw = readPoca();
    return raw.pieces;
  }
  function notifyPocaChanged() {
    try { if (root.Poca && typeof root.Poca.reload === "function") root.Poca.reload(); } catch (e) { /* */ }
    try { root.dispatchEvent(new CustomEvent("hyp:poca-applied")); } catch (e) { /* */ }
  }

  /**
   * 서버가 확정한 카드 1장을 로컬 포카 저장소에 반영한다(같은 poca_code 는 1회만).
   * 반환: { already, card, member, name, grade, cls, season, seasonTag, seasonTitle,
   *         pieces, progress, completed, duplicate, dupCount, special, completedCount, code }
   */
  function applyCardToPoca(cardId, code, meta) {
    meta = meta || {};
    var card = CARD_BY_ID[cardId];
    if (!card) throw new Error("알 수 없는 포카 카드: " + cardId);
    var st = readPoca();
    var key = String(code || "").trim().toUpperCase();
    if (key && hasOwn(st.awardedQuestions, key)) {
      return {
        already: true, card: card.id, member: card.member, name: card.name, grade: card.grade, cls: card.cls,
        season: card.season, seasonTag: card.seasonTag, seasonTitle: card.seasonTitle, code: key,
        pieces: st.pieces[card.id], progress: st.pieces[card.id], completed: false, duplicate: false,
        dupCount: st.dup[card.id], special: !!st.special[card.id], completedCount: st.completedCount
      };
    }
    var before = st.pieces[card.id];
    var completed = false, duplicate = false;
    if (before >= PER_CARD) {
      st.dup[card.id] = num(st.dup[card.id], 0) + 1;
      /* dup 변경 번호(카드별) — sync.js mergePoca 가 차감(−4)과 적립(+1)을 순서대로 반영하는 기준 */
      st.dupSeq[card.id] = Math.max(0, Math.floor(Number(st.dupSeq[card.id]) || 0)) + 1;
      duplicate = true;
    } else {
      st.pieces[card.id] = before + 1;
      completed = st.pieces[card.id] >= PER_CARD;
    }
    var at = Date.now();
    if (key) {
      st.awardedQuestions[key] = {
        member: card.member, card: card.id, season: card.season, at: at,
        source: "hyp100", slot: meta.slot || null, exam_key: meta.event_id || null
      };
    }
    st.history.unshift({
      code: "HYP", member: card.member, card: card.id, season: card.season, grade: card.grade,
      total: st.pieces[card.id], progress: st.pieces[card.id], completed: completed, duplicate: duplicate,
      dup: st.dup[card.id], special: !!st.special[card.id], at: at, source: "hyp100",
      exam_key: meta.event_id || null, slot: meta.slot || null
    });
    if (st.history.length > HISTORY_MAX) st.history.length = HISTORY_MAX;
    writePoca(st);
    notifyPocaChanged();
    return {
      already: false, card: card.id, member: card.member, name: card.name, grade: card.grade, cls: card.cls,
      season: card.season, seasonTag: card.seasonTag, seasonTitle: card.seasonTitle, code: key,
      pieces: st.pieces[card.id], progress: st.pieces[card.id], completed: completed, duplicate: duplicate,
      dupCount: st.dup[card.id], special: !!st.special[card.id], completedCount: st.completedCount
    };
  }

  /* ────────────────────────────────────────────── RSA 영수증 미러 (WebCrypto · 실패 시 생략) ── */
  function canonicalJson(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
    var keys = Object.keys(v).sort();
    return "{" + keys.map(function (k) { return JSON.stringify(k) + ":" + canonicalJson(v[k]); }).join(",") + "}";
  }
  function b64ToBytes(b64) {
    var s = String(b64 || "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function utf8Bytes(str) {
    if (root.TextEncoder) return new root.TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function verifyAndStoreReceipt(receipt, keyUrl) {
    return new Promise(function (resolve) {
      try {
        if (!receipt || !receipt.payload || !receipt.signature) { resolve(false); return; }
        if (!(root.crypto && root.crypto.subtle) || !keyUrl) { resolve(false); return; }
        fetch(keyUrl + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
          if (!r.ok) throw new Error("no_key");
          return r.json();
        }).then(function (keyJson) {
          var pem = String((keyJson || {}).pem || "");
          var der = b64ToBytes(pem.replace(/-----[^-]+-----/g, ""));
          return root.crypto.subtle.importKey("spki", der.buffer, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]).then(function (key) {
            var data = utf8Bytes(canonicalJson(receipt.payload));
            var sig = b64ToBytes(receipt.signature);
            return root.crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, data).then(function (ok) {
              if (!ok) { resolve(false); return; }
              var mirror = {
                v: 1, seq: num(receipt.payload.seq, 0),
                receipt: { payload: receipt.payload, signature: receipt.signature },
                verified: true, verified_at: Date.now(),
                fingerprint: String((keyJson || {}).fingerprint_sha256 || ""), error: ""
              };
              try { root.localStorage.setItem(RECEIPT_KEY, JSON.stringify(mirror)); } catch (e) { /* */ }
              resolve(true);
            });
          });
        }).catch(function () { resolve(false); });
      } catch (e) { resolve(false); }
    });
  }

  /* ────────────────────────────────────────────── HTTP API ── */
  function httpError(message, status, data) {
    var e = new Error(message || ("HTTP " + status));
    e.status = status || 0; e.data = data || null;
    return e;
  }
  function requestJson(url, init) {
    return new Promise(function (resolve, reject) {
      var timer = null;
      try {
        var opts = Object.assign({}, init || {});
        if (!opts.cache) opts.cache = "no-store";
        var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
        if (ctrl) { opts.signal = ctrl.signal; timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* */ } }, 15000); }
        fetch(url, opts).then(function (res) {
          return res.text().then(function (txt) {
            var data = null;
            try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
            if (timer) clearTimeout(timer);
            if (!res.ok) { reject(httpError((data && data.error) || ("요청 실패 (" + res.status + ")"), res.status, data)); return; }
            resolve(data || {});
          });
        }).catch(function (err) {
          if (timer) clearTimeout(timer);
          reject(httpError("네트워크 오류 — 잠시 뒤 다시 시도해 주세요.", 0, null));
        });
      } catch (err) { if (timer) clearTimeout(timer); reject(httpError("요청을 보내지 못했어요.")); }
    });
  }
  function httpApi(apiBase) {
    var base = String(apiBase || DEFAULT_API).replace(/\/+$/, "");
    return {
      check: function (refresh) {
        return requestJson(base + "/check" + (refresh ? "?refresh=1" : ""), { method: "GET" });
      },
      claim: function (payload) {
        return requestJson(base + "/claim", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
        });
      }
    };
  }

  /* ────────────────────────────────────────────── 룰렛 수학 ── */
  function cardIndex(cardId) {
    for (var i = 0; i < CARDS.length; i++) if (CARDS[i].id === cardId) return i;
    return -1;
  }
  /**
   * STOP 시점 회전각 currentRot 에서 targetCardId 칸 중앙이 꼭대기 포인터에 오도록
   * 추가 회전각(양수)과 목표 회전각을 계산한다.
   */
  function targetRotation(currentRot, targetCardId) {
    var idx = cardIndex(targetCardId);
    if (idx < 0) idx = 0;
    var center = idx * WHEEL_SEG + WHEEL_SEG / 2;       // 12시 기준 시계방향 각도
    var desiredMod = mod360(-center);                     // 회전 후 이 칸 중앙이 0°(위)에 오는 rot mod 360
    var curMod = mod360(currentRot);
    var delta = mod360(desiredMod - curMod);
    var dist = DECEL_TURNS * 360 + delta;
    return { index: idx, dist: dist, target: currentRot + dist, targetMod: desiredMod };
  }
  function easeOutQuad(p) { return 1 - (1 - p) * (1 - p); }   // (이전 감속 곡선 · 호환용)
  /**
   * C¹ 연속 감속 곡선 (정규화 시간 s∈[0,1])
   *   p(s) = (c-2)s³ + (3-2c)s² + c·s      [p(0)=0, p(1)=1, p'(0)=c, p'(1)=0]
   *   c = ω₀·T / D  (감속 시작 각속도 ω₀ 를 그대로 이어받는 초기 기울기)
   *   0 ≤ c ≤ 3 이면 p'(s) = (1-s)(c - 3(c-2)s) ≥ 0 → 단조 증가(역주행 0)
   * c=2 면 easeOutQuad, c=3 이면 easeOutCubic 와 같아진다.
   */
  function hermitePos(s, c) {
    if (s <= 0) return 0;
    if (s >= 1) return 1;
    return ((c - 2) * s + (3 - 2 * c)) * s * s + c * s;
  }
  function hermiteVel(s, c) {   // p'(s) · c 로 정규화된 각속도 비
    if (s <= 0) return c;
    if (s >= 1) return 0;
    return (1 - s) * (c - 3 * (c - 2) * s);
  }
  /**
   * 감속 계획: 현재 각도 theta0(°), 각속도 omega0(°/s) 에서 출발해 targetCardId 칸 중앙에
   * 정확히 0°/s 로 멎는다. c = ω₀T/D 는 [1.55, 2.85] 로 맞춘다.
   *   · c > 2.85(너무 빠름/짧음): 바퀴 수를 늘려 c↓ (단조 조건 c≤3 여유)
   *   · c < 1.55(너무 느림/김): 바퀴 수를 줄여 c↑ (기본 4→3바퀴 유지, reduced-motion 이면 1바퀴까지)
   *   · c ∈ [1.55, 3) 이면 가속도 p''(s) = 6(c-2)s + 2(3-2c) < 0 ∀s — 감속 초반 속도가 붙는 구간 없이
   *     처음부터 끝까지 각속도가 단조 감소하고 마지막에 0°/s 로 “탁” 멎는다.
   */
  function planDecel(theta0, omega0, targetCardId, durMs, minTurns) {
    var idx = cardIndex(targetCardId);
    if (idx < 0) idx = 0;
    var center = idx * WHEEL_SEG + WHEEL_SEG / 2;
    var desiredMod = mod360(-center);
    var delta = mod360(desiredMod - mod360(theta0));
    var dur = Math.max(1, num(durMs, DECEL_MS));
    var w0 = Math.max(0, num(omega0, SPIN_SPEED));
    var loTurns = Math.max(1, Math.floor(num(minTurns, 3)));
    var C_MIN = 1.55, C_MAX = 2.85;
    var turns = Math.max(DECEL_TURNS, loTurns);
    var dist = turns * 360 + delta;
    var c = w0 * (dur / 1000) / dist;
    while (c > C_MAX && turns < 64) {
      turns++;
      dist = turns * 360 + delta;
      c = w0 * (dur / 1000) / dist;
    }
    while (c < C_MIN && turns > loTurns) {
      turns--;
      dist = turns * 360 + delta;
      c = w0 * (dur / 1000) / dist;
    }
    if (w0 > 0 && c < C_MIN) { dur = C_MIN * dist / w0 * 1000; c = C_MIN; }
    if (c > 3) { c = 3; dur = 3 * dist / Math.max(w0, 1e-9) * 1000; }
    var target = theta0 + dist;
    return {
      index: idx, turns: turns, delta: delta, dist: dist, target: target, targetMod: desiredMod,
      dur: dur, omega0: w0, c: c, theta0: theta0
    };
  }

  /* ────────────────────────────────────────────── 폭죽 (canvas confetti) ── */
  function startConfetti(canvas, opts) {
    opts = opts || {};
    if (!canvas || !canvas.getContext) return function () {};
    var ctx = canvas.getContext("2d");
    var W = 0, H = 0, dpr = Math.min(2, root.devicePixelRatio || 1);
    var parts = [];
    var colors = opts.colors || ["#ff5f8f", "#ffd24a", "#6d4be0", "#4fd1c5", "#ff8f3f", "#c24bd6", "#7fb6ff", "#7cc4a0"];
    var emitUntil = Date.now() + (opts.emitMs != null ? opts.emitMs : 2600);
    var last = 0, raf = 0, stopped = false;
    function resize() {
      W = canvas.clientWidth || root.innerWidth || 360;
      H = canvas.clientHeight || root.innerHeight || 640;
      canvas.width = Math.max(1, Math.floor(W * dpr));
      canvas.height = Math.max(1, Math.floor(H * dpr));
    }
    function spawn(x, y, n, power) {
      for (var i = 0; i < n; i++) {
        var ang = (-Math.PI / 2) + (Math.random() - 0.5) * Math.PI * 1.15;
        var sp = (0.35 + Math.random() * 0.9) * power;
        parts.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp + (Math.random() - 0.5) * 3.2,
          vy: Math.sin(ang) * sp + (Math.random() - 0.5) * 1.5,
          w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
          rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 0, maxLife: 70 + Math.random() * 50,
          shape: Math.random() < 0.25 ? "circle" : "rect"
        });
      }
    }
    resize();
    spawn(W * 0.5, H * 0.42, 70, 12);
    spawn(W * 0.16, H * 0.55, 40, 10);
    spawn(W * 0.84, H * 0.55, 40, 10);
    var nextSide = 0;
    function frame(ts) {
      if (stopped) return;
      var dt = last ? Math.min(34, ts - last) : 16.7;
      last = ts;
      if (Date.now() < emitUntil && parts.length < 220) {
        nextSide -= dt;
        if (nextSide <= 0) {
          nextSide = 260 + Math.random() * 220;
          if (Math.random() < 0.5) spawn(W * (0.1 + Math.random() * 0.15), H * 0.9, 14, 9);
          else spawn(W * (0.75 + Math.random() * 0.15), H * 0.9, 14, 9);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.life += dt;
        var s = dt / 16.7;
        p.vy += 0.24 * s;
        p.vx *= Math.pow(0.985, s);
        p.vy *= Math.pow(0.992, s);
        p.x += p.vx * s; p.y += p.vy * s;
        p.rot += p.vr * s;
        if (p.life > p.maxLife || p.y > H + 30) { parts.splice(i, 1); continue; }
        var alpha = Math.max(0, Math.min(1, (p.maxLife - p.life) / 24));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === "circle") { ctx.beginPath(); ctx.arc(0, 0, p.w * 0.42, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (0.55 + 0.45 * Math.abs(Math.cos(p.life / 90)))); }
        ctx.restore();
      }
      if (parts.length === 0 && Date.now() >= emitUntil) { stopped = true; ctx.clearRect(0, 0, W, H); return; }
      raf = root.requestAnimationFrame(frame);
    }
    raf = root.requestAnimationFrame(frame);
    return function stop() {
      stopped = true;
      if (raf) root.cancelAnimationFrame(raf);
      try { resize(); ctx.clearRect(0, 0, W, H); } catch (e) { /* */ }
    };
  }

  /* ────────────────────────────────────────────── 룰렛 캔버스 그리기 ── */
  function drawWheel(canvas, rotDeg) {
    if (!canvas || !canvas.getContext) return;
    var dpr = Math.min(3, root.devicePixelRatio || 1);
    var cssSize = canvas.clientWidth || canvas.parentNode && canvas.parentNode.clientWidth || 300;
    var px = Math.max(1, Math.floor(cssSize * dpr));
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    var ctx = canvas.getContext("2d");
    var size = cssSize;
    var cx = size / 2, cy = size / 2, R = size / 2 - 5;
    var seg = (Math.PI * 2) / CARDS.length;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(cx, cy);
    // 바깥 링
    ctx.beginPath(); ctx.arc(0, 0, R + 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fill();
    ctx.rotate(rotDeg * Math.PI / 180);
    for (var i = 0; i < CARDS.length; i++) {
      var c = CARDS[i];
      var a0 = -Math.PI / 2 + i * seg;
      var a1 = a0 + seg;
      var grad = ctx.createRadialGradient(0, 0, R * 0.18, 0, 0, R);
      grad.addColorStop(0, c.c1);
      grad.addColorStop(1, c.season === "s2" ? c.c2 : c.c1);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a0, a1); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
      if (c.season === "s2") {
        ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = "#fff"; ctx.fill(); ctx.restore();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.82)"; ctx.lineWidth = 1.6; ctx.stroke();
      // 라벨 (바깥쪽이 위를 향하도록 회전)
      var mid = a0 + seg / 2;
      ctx.save();
      ctx.rotate(mid + Math.PI / 2);
      ctx.translate(0, -R * 0.66);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.font = "900 " + (c.name.length >= 4 ? 11.5 : 13) + "px 'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic',sans-serif";
      ctx.fillText(c.name, 0, 1.4);
      ctx.fillStyle = "#fff";
      ctx.fillText(c.name, 0, 0);
      ctx.font = "800 9px 'Noto Sans KR',system-ui,sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(c.seasonTag, 0, 13.5);
      ctx.restore();
    }
    ctx.restore();
    // 가운데 구멍 테두리(허브는 HTML)
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = "#fff"; ctx.fill();
  }

  /* ────────────────────────────────────────────── UI 공통 ── */
  function resultProgressText(a) {
    if (a.duplicate) return "여분 중복 +1 · 총 " + a.dupCount + "개";
    if (a.completed) return "4/4 완성! 🎊";
    return a.progress + "/4 조각";
  }
  function piecesLabel(total) {
    return "포카 " + total + "조각" + (num(total, 0) === PER_CARD ? " (1장)" : "");
  }
  function buildResultDots(progress, duplicate) {
    var lit = duplicate ? 4 : progress;
    var dots = "";
    for (var i = 0; i < 4; i++) dots += '<i class="' + (i < lit ? "on" : "") + '"></i>';
    return '<div class="hyp-dots" aria-hidden="true">' + dots + "</div>";
  }
  function examMetaText(item) {
    var parts = [];
    if (item.category) parts.push("영역 " + item.category);
    if (item.result) parts.push(item.result);
    if (item.score != null) parts.push(item.score + "점");
    return parts.join(" · ");
  }
  function classAvgText(item) {
    if (item.classAvg == null || item.classAvg === "") return "";
    var v = Number(item.classAvg);
    if (!isFinite(v)) return "";
    var rounded = Math.round(v);
    return "반 평균 " + rounded + "점" + (Math.abs(v - rounded) >= 0.05 ? " (" + v + ")" : "");
  }

  /* ────────────────────────────────────────────── mount / 인스턴스 ── */
  function mount(options) {
    var opts = Object.assign({
      container: null,
      apiBase: DEFAULT_API,
      api: null,
      autoCheck: true,
      keyUrl: "reward-key.json",
      receiptMirror: true,
      reducedMotion: null
    }, options || {});
    if (opts.reducedMotion == null) opts.reducedMotion = prefersReducedMotion();
    var rootEl = (typeof opts.container === "string") ? document.querySelector(opts.container) : opts.container;
    if (!rootEl) throw new Error("HypRoulette.mount: container 를 찾지 못했어요.");
    var api = opts.api || httpApi(opts.apiBase);

    var inst = {
      opts: opts, api: api, root: rootEl, pending: [], student: null,
      overlay: null, stopConfetti: null, raf: 0, session: null, busy: false
    };

    rootEl.innerHTML =
      '<div class="hyp-entry">' +
        '<button type="button" class="hyp-check-btn" data-hyp="check" aria-label="HYP 영어 100점 확인하기">' +
          '<span aria-hidden="true">🎉</span><span>HYP 100점 확인하기</span>' +
          '<span class="hyp-check-badge" data-hyp="badge" hidden></span>' +
        "</button>" +
        '<div class="hyp-check-note" data-hyp="note" aria-live="polite"></div>' +
      "</div>";
    var btn = rootEl.querySelector('[data-hyp="check"]');
    var badge = rootEl.querySelector('[data-hyp="badge"]');
    var note = rootEl.querySelector('[data-hyp="note"]');

    function setNote(text, cls) {
      note.textContent = text || "";
      note.className = "hyp-check-note" + (cls ? " " + cls : "");
    }
    function updateBadge() {
      var n = inst.pending.length;
      if (n > 0) {
        badge.hidden = false;
        badge.textContent = "미수령 " + n + "건";
        btn.classList.add("has-pending");
      } else {
        badge.hidden = true;
        badge.textContent = "";
        btn.classList.remove("has-pending");
      }
    }

    inst.check = function (force) {
      if (inst.busy) return Promise.resolve(null);
      inst.busy = true;
      btn.disabled = true;
      setNote("HYP 성적을 확인하는 중...", "");
      return api.check(!!force).then(function (data) {
        inst.busy = false; btn.disabled = false;
        inst.pending = (data && Array.isArray(data.pending)) ? data.pending.slice() : [];
        inst.student = (data && data.student) || inst.student;
        updateBadge();
        if (force) {
          if (inst.pending.length) {
            setNote("100점 시험을 찾았어요! 🎉", "ok");
            openCelebrate(inst.pending[0]);
          } else {
            setNote("지금은 미수령 100점 시험이 없어요.", "");
          }
        } else if (inst.pending.length) {
          setNote("미수령 100점 시험 " + inst.pending.length + "건 — 버튼을 눌러 확인해요", "");
        } else {
          setNote("", "");
        }
        return data;
      }).catch(function (err) {
        inst.busy = false; btn.disabled = false;
        var msg = (err && err.message) || "HYP 확인 서버에 연결하지 못했어요.";
        if (err && !err.status) msg += oldAppHint();
        setNote(msg, "err");
        throw err;
      });
    };

    btn.addEventListener("click", function () {
      inst.check(true).catch(function () { /* note 에 표시됨 */ });
    });

    function closeOverlay() {
      if (inst.raf) { root.cancelAnimationFrame(inst.raf); inst.raf = 0; }
      if (inst.stopConfetti) { try { inst.stopConfetti(); } catch (e) { /* */ } inst.stopConfetti = null; }
      if (inst.overlay && inst.overlay.parentNode) inst.overlay.parentNode.removeChild(inst.overlay);
      inst.overlay = null; inst.session = null;
      try { document.documentElement.classList.remove("hyp-overlay-open"); } catch (e) { /* */ }
    }
    inst.close = closeOverlay;

    function makeOverlay(html) {
      closeOverlay();
      var wrap = document.createElement("div");
      wrap.className = "hyp-overlay";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.innerHTML = html;
      document.body.appendChild(wrap);
      try { document.documentElement.classList.add("hyp-overlay-open"); } catch (e) { /* */ }
      inst.overlay = wrap;
      return wrap;
    }
    function bindClose(wrap, selector, enabledFn) {
      var els = wrap.querySelectorAll(selector);
      for (var i = 0; i < els.length; i++) {
        els[i].addEventListener("click", function () {
          if (enabledFn && !enabledFn()) return;
          closeOverlay();
        });
      }
    }

    /* ── 1) 축하 모달 + 폭죽 ── */
    function openCelebrate(item) {
      // 서버에 이미 기록된 조각이 로컬 poca 에 빠졌으면 먼저 복구한다(중도 이탈 복구).
      (item.claimed_slots || []).forEach(function (s) {
        try { if (s && s.card) applyCardToPoca(s.card, s.poca_code, { slot: s.slot, event_id: item.event_id }); } catch (e) { /* */ }
      });
      var claimed = num(item.claimed, 0), total = num(item.pieces_total, PIECES_PER_EXAM);
      var avg = classAvgText(item);
      var wrap = makeOverlay(
        '<canvas class="hyp-confetti-canvas" aria-hidden="true"></canvas>' +
        '<div class="hyp-panel hyp-celebrate-panel">' +
          '<button type="button" class="hyp-x" data-hyp="close" aria-label="닫기">✕</button>' +
          '<span class="hyp-kicker">HYP ENGLISH 100점 달성</span>' +
          '<div class="hyp-title-100">100점입니다!</div>' +
          '<p class="hyp-congrats">🎉 축하합니다, 100점입니다! 🎉</p>' +
          '<div class="hyp-exam">' +
            '<div>' +
              (item.category ? '<span class="hyp-exam-cat">' + esc(item.category) + "</span>" : "") +
              (item.result ? '<span class="hyp-exam-pass">' + esc(item.result) + "</span>" : "") +
            "</div>" +
            '<div class="hyp-exam-title">' + esc(item.title || "") + "</div>" +
            '<div class="hyp-exam-stats">' +
              '<span class="hyp-exam-score">' + esc(String(item.score != null ? item.score : 100)) + "점</span>" +
              (avg ? '<span>' + esc(avg) + "</span>" : "") +
              '<span>' + esc(item.date || "") + "</span>" +
            "</div>" +
          "</div>" +
          '<p class="hyp-reward-line">🃏 100점 보상 <b>' + esc(piecesLabel(total)) + "</b> · 룰렛 STOP " + total + "번!</p>" +
          '<button type="button" class="hyp-btn primary" data-hyp="start">' +
            (claimed > 0 ? ("🎰 이어서 뽑기 (" + (claimed + 1) + "/" + total + ")") : "🎰 포카 뽑기 시작") +
          "</button>" +
          '<button type="button" class="hyp-btn ghost" data-hyp="later">나중에 하기</button>' +
        "</div>");
      var canvas = wrap.querySelector(".hyp-confetti-canvas");
      if (!opts.reducedMotion) inst.stopConfetti = startConfetti(canvas, { emitMs: 2800 });
      bindClose(wrap, '[data-hyp="close"], [data-hyp="later"]');
      var startBtn = wrap.querySelector('[data-hyp="start"]');
      startBtn.addEventListener("click", function () { openRoulette(item); });
      setTimeout(function () { try { startBtn.focus(); } catch (e) { /* */ } }, 60);
    }

    /* ── 2) 룰렛 회전 → STOP → 서버 확정 칸으로 감속 정지 ── */
    function openRoulette(item) {
      var claimed0 = num(item.claimed, 0), total = num(item.pieces_total, PIECES_PER_EXAM);
      var slotNow = claimed0 + 1;
      var wrap = makeOverlay(
        '<div class="hyp-panel hyp-roulette-panel">' +
          '<button type="button" class="hyp-x" data-hyp="close" aria-label="닫기">✕</button>' +
          '<div class="hyp-roulette-head">🎰 룰렛을 돌려 ⏹ STOP!</div>' +
          '<div class="hyp-roulette-sub">' + esc(item.title || "") + " · " + esc(item.category || "") + " 100점 · " +
            '<b data-hyp="slotnum">' + slotNow + "/" + total + "</b></div>" +
          '<div class="hyp-wheel-stage">' +
            '<div class="hyp-pointer" data-hyp="pointer" aria-hidden="true"></div>' +
            '<canvas class="hyp-wheel-canvas" data-hyp="wheel" role="img" aria-label="포카 룰렛"></canvas>' +
            '<div class="hyp-wheel-hub" aria-hidden="true">🎴</div>' +
          "</div>" +
          '<p class="hyp-roulette-hint" data-hyp="hint" aria-live="polite">룰렛이 돌고 있어요 — 원하는 순간 ⏹ STOP 을 눌러요!</p>' +
          '<button type="button" class="hyp-btn stop" data-hyp="stop">⏹ STOP</button>' +
        "</div>");
      var canvas = wrap.querySelector('[data-hyp="wheel"]');
      var stopBtn = wrap.querySelector('[data-hyp="stop"]');
      var hint = wrap.querySelector('[data-hyp="hint"]');
      var pointer = wrap.querySelector('[data-hyp="pointer"]');
      var closeBtn = wrap.querySelector('[data-hyp="close"]');
      var sess = {
        item: item, total: total, slot: slotNow, claimId: newClaimId(), claimRes: null,
        // 단일 상태머신: idle → spinning → waiting_claim → decelerating → landed
        state: "idle", rot: Math.random() * 360, speed: SPIN_SPEED, speedNow: 0,
        spinFrom: 0, spinStart: 0, waitRes: null, decel: null, wheelReady: false,
        pointer: { angle: 0, vel: 0, lastBoundary: 0, ready: false, css: "" },
        lastTs: 0, wrap: wrap
      };
      inst.session = sess;
      function setHint(text, isErr) {
        hint.textContent = text || "";
        hint.className = "hyp-roulette-hint" + (isErr ? " err" : "");
      }
      function setCloseEnabled(on) {
        if (!closeBtn) return;
        closeBtn.disabled = !on;
      }
      // 바퀴는 한 번만 고해상도로 그려 두고(정지 바퀴 베이크), 회전은 CSS transform(GPU 합성)으로만.
      function bakeWheel() {
        if (!canvas) return;
        drawWheel(canvas, 0);
        sess.wheelReady = true;
      }
      function applyWheel(rot) {
        if (!canvas) return;
        canvas.style.transform = "translate3d(0,0,0) rotate(" + rot.toFixed(3) + "deg)";
      }
      function kickPointer(speed) {
        var p = sess.pointer;
        var ratio = Math.max(0, Math.min(1.25, Math.abs(speed) / SPIN_SPEED));
        p.vel += POINTER_KICK * Math.pow(Math.min(1.25, Math.max(0.5, ratio)), 0.6);
      }
      function updatePointer(dt) {
        if (!pointer) return;
        var p = sess.pointer;
        var boundary = Math.floor(sess.rot / WHEEL_SEG);
        if (!p.ready) { p.ready = true; p.lastBoundary = boundary; }
        else if (boundary !== p.lastBoundary) {
          var crossed = Math.min(4, Math.abs(boundary - p.lastBoundary));
          var curW = (sess.state === "decelerating" && sess.decel) ? sess.speedNow : sess.speed;
          for (var k = 0; k < crossed; k++) kickPointer(curW);
          p.lastBoundary = boundary;
        }
        if (dt > 0 && (p.angle !== 0 || p.vel !== 0)) {
          var sub = Math.max(1, Math.ceil(dt / 0.008));
          var h = dt / sub;
          for (var j = 0; j < sub; j++) {
            var acc = -POINTER_WN * POINTER_WN * p.angle - 2 * POINTER_ZETA * POINTER_WN * p.vel;
            p.vel += acc * h;
            p.angle += p.vel * h;
          }
          if (p.angle > POINTER_MAX) { p.angle = POINTER_MAX; if (p.vel > 0) p.vel = 0; }
          if (p.angle < -POINTER_MAX) { p.angle = -POINTER_MAX; if (p.vel < 0) p.vel = 0; }
          if (Math.abs(p.angle) < 0.02 && Math.abs(p.vel) < 0.5) { p.angle = 0; p.vel = 0; }
        }
        // 바퀴 위쪽 표면은 시계방향 회전 시 오른쪽으로 지나간다 → 포인터 끝이 오른쪽으로 밀리도록 -angle
        var css = "rotate(" + (-p.angle).toFixed(2) + "deg)";
        if (css !== p.css) { p.css = css; pointer.style.transform = css; }
      }
      function frame(ts) {
        if (inst.session !== sess) return;
        inst.raf = 0;
        if (!sess.lastTs) sess.lastTs = ts;
        var dt = Math.max(0, Math.min(0.05, (ts - sess.lastTs) / 1000));
        sess.lastTs = ts;

        if (sess.state === "idle") {
          if (!sess.wheelReady) bakeWheel();     // 레이아웃 후 첫 프레임: 정지 바퀴 1회 렌더
          sess.state = "spinning";
          sess.spinFrom = sess.rot;
          sess.spinStart = ts;
        }

        if (sess.state === "spinning" || sess.state === "waiting_claim") {
          // 절대 시간 등속 법칙 — 프레임이 늦어도(dropped frame) 각속도가 바뀌지 않는다.
          sess.rot = sess.spinFrom + sess.speed * ((ts - sess.spinStart) / 1000);
          sess.speedNow = sess.speed;
          if (sess.state === "waiting_claim" && sess.waitRes) {
            // 응답이 도착한 '이 프레임'의 θ₀ · ω₀ 를 그대로 이어받아 감속 시작(각도 점프 0)
            var res = sess.waitRes; sess.waitRes = null;
            var pl = planDecel(sess.rot, sess.speed, res.result.card,
              opts.reducedMotion ? REDUCED_DECEL_MS : DECEL_MS, opts.reducedMotion ? 1 : 3);
            sess.decel = {
              from: sess.rot, dist: pl.dist, target: pl.target, start: ts, dur: pl.dur,
              c: pl.c, omega0: pl.omega0, turns: pl.turns, index: pl.index
            };
            sess.state = "decelerating";
          }
        } else if (sess.state === "decelerating") {
          var d = sess.decel;
          var s = (ts - d.start) / d.dur;
          if (s >= 1) {
            sess.rot = d.target;
            sess.speedNow = 0;
          } else if (s <= 0) {
            sess.rot = d.from;
            sess.speedNow = d.omega0;
          } else {
            sess.rot = d.from + d.dist * hermitePos(s, d.c);
            sess.speedNow = (d.dist / (d.dur / 1000)) * hermiteVel(s, d.c);
          }
        }

        applyWheel(sess.rot);
        updatePointer(dt);

        if (sess.state === "decelerating" && (ts - sess.decel.start) >= sess.decel.dur) {
          sess.state = "landed";
          onLanded(sess, sess.claimRes);
          return;
        }
        inst.raf = root.requestAnimationFrame(frame);
      }
      // 첫 프레임 예약(레이아웃 후 크기 측정 → bakeWheel → 등속 회전)
      inst.raf = root.requestAnimationFrame(frame);
      root.addEventListener("resize", function onResize() {
        if (inst.session !== sess) { root.removeEventListener("resize", onResize); return; }
        sess.wheelReady = false;
        bakeWheel();
        applyWheel(sess.rot);
      });

      bindClose(wrap, '[data-hyp="close"]', function () {
        return sess.state === "idle" || sess.state === "spinning";
      });
      stopBtn.addEventListener("click", function () {
        if (sess.state !== "spinning") return;
        sess.state = "waiting_claim";
        stopBtn.disabled = true;
        stopBtn.textContent = "⏳ 결과 확인 중...";
        setHint("서버가 오라클 RSA-2048 서명으로 결과를 확정하는 중...", false);
        setCloseEnabled(false);
        var payload = {
          event_id: item.event_id,
          claim_id: sess.claimId,
          poca_pieces: getPocaPieces()
        };
        api.claim(payload).then(function (res) {
          if (inst.session !== sess || sess.state !== "waiting_claim") return;
          if (!res || !res.ok || !res.result || !res.result.card) {
            // 결과 없음 → 등속 회전 그대로 이어감(같은 등속 법칙 · 각도 점프 없음)
            sess.state = "spinning";
            stopBtn.disabled = false; stopBtn.textContent = "⏹ 다시 STOP";
            setHint("결과를 받지 못했어요. 다시 STOP 을 눌러 주세요.", true);
            setCloseEnabled(true);
            return;
          }
          sess.claimRes = res;
          sess.waitRes = res;          // 다음 rAF 프레임에서 그 프레임 시각 기준으로 감속 시작
          stopBtn.textContent = "⏹ STOP!";
          setHint("STOP! 🎴 서버가 확정한 칸으로 감속 중...", false);
        }).catch(function (err) {
          if (inst.session !== sess || sess.state !== "waiting_claim") return;
          sess.state = "spinning";
          if (err && err.status === 409 && err.data && err.data.complete) {
            setHint("이미 네 조각(포카 1장)을 모두 받았어요. 🎉", false);
            stopBtn.disabled = true;
            stopBtn.textContent = "이미 완료됨";
            setCloseEnabled(true);
            return;
          }
          // 같은 claimId 로 재시도하면 서버가 같은 결과를 돌려주므로 중복 추첨이 없다.
          stopBtn.disabled = false;
          stopBtn.textContent = "⏹ 다시 STOP";
          setHint((err && err.message) || "서버 연결이 잠깐 끊겼어요. 다시 STOP 을 눌러 주세요.", true);
          setCloseEnabled(true);
        });
      });
    }

    function onLanded(sess, res) {
      var r = res.result || {};
      var code = res.poca_code || ((res.event_id || sess.item.event_id) + "_P" + res.slot);
      var applied;
      try {
        applied = applyCardToPoca(r.card, code, { slot: res.slot, event_id: res.event_id || sess.item.event_id });
      } catch (e) {
        applied = null;
      }
      if (opts.receiptMirror && res.receipt) {
        verifyAndStoreReceipt(res.receipt, opts.keyUrl).then(function (ok) {
          try { root.dispatchEvent(new CustomEvent("hyp:receipt-verified", { detail: { ok: !!ok, seq: res.receipt_seq } })); } catch (e) { /* */ }
        });
      }
      // 진행 중 목록 갱신
      var item = sess.item;
      item.claimed = num(res.claimed, (num(item.claimed, 0) + 1));
      if (!Array.isArray(item.claimed_slots)) item.claimed_slots = [];
      item.claimed_slots.push({ slot: res.slot, card: r.card, member: r.member, season: r.season, poca_code: code });
      if (res.complete) {
        inst.pending = inst.pending.filter(function (p) { return p.event_id !== item.event_id; });
        updateBadge();
      }
      var card = CARD_BY_ID[r.card] || CARD_BY_ID[(applied && applied.card)] || null;
      var complete = !!res.complete || item.claimed >= num(item.pieces_total, PIECES_PER_EXAM);
      var progressText, dotsHtml;
      if (applied) {
        progressText = resultProgressText(applied);
        dotsHtml = buildResultDots(applied.progress, applied.duplicate);
      } else {
        progressText = (r.name || "") + " 조각 획득!";
        dotsHtml = "";
      }
      var badgeHtml = applied && applied.completed ? '<div class="hyp-result-badge">🎊 포카 1장 완성! 도감 등록</div>'
        : (applied && applied.duplicate ? '<div class="hyp-result-badge">✨ 여분 중복 조각 +1</div>' : "");
      var c1 = card ? card.c1 : "#7fb6ff", c2 = card ? card.c2 : "#3f6fd8";
      var seasonText = card ? (card.seasonLabel + " · " + card.seasonTitle) : (r.season === "s2" ? "시즌 2 · 7TH YEAR" : "시즌 1 · Perfect Storm");
      var wrap = inst.overlay;
      if (!wrap) return;
      var panelHtml =
        '<canvas class="hyp-confetti-canvas" aria-hidden="true"></canvas>' +
        '<div class="hyp-panel hyp-result-panel">' +
          '<button type="button" class="hyp-x" data-hyp="result-close" aria-label="닫기">✕</button>' +
          '<span class="hyp-result-kicker">' + (complete ? "🃏 HYP 100점 보상 완료 · " : "🃏 포카 조각 획득 · ") + res.slot + "/" + res.pieces_total + "</span>" +
          '<div class="hyp-result-card' + (applied && (applied.completed || applied.duplicate) ? " complete" : "") + '" style="--c1:' + c1 + ";--c2:" + c2 + '">' +
            '<div class="hyp-result-season">' + esc((card ? card.seasonTag : (r.season === "s2" ? "S2" : "S1"))) + " · " + esc(seasonText) + "</div>" +
            '<div class="hyp-result-name">' + esc(r.name || (card && card.name) || "") + '<span class="hyp-result-grade">' + esc(r.grade || (card && card.grade) || "") + "</span></div>" +
            '<div class="hyp-result-prog">' + esc(progressText) + "</div>" +
            dotsHtml + badgeHtml +
          "</div>" +
          '<div class="hyp-receipt">🔐 오라클 RSA-2048 서명 영수증 #' + esc(String(res.receipt_seq != null ? res.receipt_seq : "-")) +
            (res.receipt_id ? " · " + esc(res.receipt_id) : "") + " · 결과는 서버가 추첨·확정했어요</div>" +
          (complete && res.audit_text ? '<div class="hyp-audit">📜 부모님 감사 로그: “' + esc(res.audit_text) + "”</div>" : "") +
          (complete
            ? '<button type="button" class="hyp-btn primary" data-hyp="done">🎉 완료! 바인더에 담기</button>'
            : '<button type="button" class="hyp-btn primary" data-hyp="again">🎰 한 번 더 뽑기 (' + (res.slot + 1) + "/" + res.pieces_total + ")</button>" +
              '<button type="button" class="hyp-btn ghost" data-hyp="later">나중에 마저 뽑기</button>') +
        "</div>";
      wrap.innerHTML = panelHtml;
      wrap.querySelector(".hyp-overlay") // no-op
      var pcanvas = wrap.querySelector(".hyp-confetti-canvas");
      if (pcanvas && !opts.reducedMotion) {
        if (inst.stopConfetti) { try { inst.stopConfetti(); } catch (e) { /* */ } }
        inst.stopConfetti = startConfetti(pcanvas, { emitMs: complete ? 1600 : 700 });
      }
      var xBtn = wrap.querySelector('[data-hyp="result-close"]');
      if (xBtn) xBtn.addEventListener("click", function () { closeOverlay(); });
      var again = wrap.querySelector('[data-hyp="again"]');
      if (again) again.addEventListener("click", function () {
        openRoulette(item);
      });
      var later = wrap.querySelector('[data-hyp="later"]');
      if (later) later.addEventListener("click", function () {
        closeOverlay();
        setNote("남은 조각은 🎉 HYP 100점 확인하기에서 이어서 뽑을 수 있어요.", "");
      });
      var done = wrap.querySelector('[data-hyp="done"]');
      if (done) done.addEventListener("click", function () {
        closeOverlay();
        if (inst.pending.length) {
          setNote("또 다른 100점 시험이 있어요!", "ok");
          setTimeout(function () { if (inst.pending.length) openCelebrate(inst.pending[0]); }, 220);
        } else {
          setNote(piecesLabel(num(res.pieces_total, PIECES_PER_EXAM)) + " 획득 완료! 부모님 감사 로그에 기록됐어요. 🎉", "ok");
        }
      });
      try { if (done) done.focus(); else if (again) again.focus(); } catch (e) { /* */ }
      if (opts.onApplied) { try { opts.onApplied({ result: res, applied: applied }); } catch (e) { /* */ } }
    }

    document.addEventListener("keydown", function (ev) {
      if (!inst.overlay) return;
      if (ev.key === "Escape" || ev.key === "Esc") {
        var sess = inst.session;
        if (sess && (sess.state === "waiting_claim" || sess.state === "decelerating")) return;
        closeOverlay();
      }
    });

    if (opts.autoCheck) {
      // 화면을 열 때 서버 캐시(60초)로 미수령 배지만 조용히 갱신 — 실패해도 조용히 넘어간다.
      inst.check(false).catch(function () { setNote("", ""); });
    }
    return inst;
  }

  root.HypRoulette = {
    version: "2026.12.22.1",
    mount: mount,
    applyCardToPoca: applyCardToPoca,
    targetRotation: targetRotation,
    drawWheel: drawWheel,
    DEFAULT_API: DEFAULT_API,
    STORE_KEY: STORE_KEY,
    CARDS: CARDS,
    MEMBERS: MEMBERS,
    SEASONS: SEASONS,
    WHEEL_SEG: WHEEL_SEG,
    _test: {
      mod360: mod360, easeOutQuad: easeOutQuad, cardIndex: cardIndex,
      hermitePos: hermitePos, hermiteVel: hermiteVel, planDecel: planDecel,
      normalizePoca: normalizePoca, getPocaPieces: getPocaPieces
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
