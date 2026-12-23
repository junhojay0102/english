/*! progress sync helper (sync.js) — study-lab · english(함보카) 공용
 *  - 데이터 브랜치: sync-data — Pages 배포 브랜치(gh-pages)와 분리해 진행 데이터 커밋이 Pages 빌드를 취소/재시작하지 않는다
 *  - 공개 읽기: GitHub Contents API GET /repos/junhojay0102/study-lab/contents/data/progress.json?ref=sync-data
 *      (api.github.com — 학습지원.apk RESOURCE_HOSTS 허용 · raw.githubusercontent.com 은 차단이라 쓰지 않는다 · cache: no-store)
 *      토큰 없으면 무인증(시간당 60회), 토큰 있으면 Authorization 헤더(시간당 5000회) · 토큰이 401/403 이면 무인증으로 폴백
 *  - 인증 쓰기: GitHub Contents API PUT /repos/junhojay0102/study-lab/contents/data/progress.json (branch: sync-data)
 *      토큰은 localStorage 'omr.v1.pat' (OMR 체크판과 같은 키 — 같은 오리진에서 한 번만 넣으면 세 앱 공통)
 *  - 병합 규칙(진행도 유실 없음):
 *      poca      : 카드 조각 최댓값 · special OR · awardedQuestions·history 합집합
 *                  여분 중복(dup)은 카드별 변경 번호 dupSeq 가 높은 쪽 채택(같으면 최댓값) — 교환·업그레이드 차감(−4)이
 *                  다른 기기의 옛 dup 최댓값으로 부활하던 버그(2026-12-21 '여분 부족' 깜빡임) 방지 · dupSeq 없는 옛 데이터는 0
 *      time      : total_seconds 최댓값 · reset_seq/spent_seq 최댓값 · bucket_seconds 는 reset_seq 높은 쪽 우선
 *      study_lab : 문항별 타임스탬프(at) LWW — 답안·힌트·해설·서술형·채점·지문 핵심 표시·메모 각각 값이 없어도(다시 풀기/취소 tombstone)
 *                  시각이 더 새 쪽이 이긴다 · 타임스탬프 없는 옛 데이터(at=0)끼리는 합집합 · 충돌 시 updatedAt 최신인 쪽 · 힌트/해설은 OR
 *      vocab     : FSRS 카드는 last(최근 복습)가 최신인 쪽 · 나머지는 updatedAt 최신 쪽 + 합집합
 *                  examDate·examTime(시험일·시험 시간 "HH:MM" KST)은 updatedAt 최신 쪽 · 한쪽만 있으면 있는 쪽(빈 값으로 덮어쓰지 않음)
 *                  resetAt(학습 기록 초기화 시각)보다 오래된 카드(last <= resetAt)와 리셋 이전 상태는 되살리지 않는다
 *      stars     : 📖 암기 리스트 별표(hamboka.list.stars) 단어별 {v:1|0, t:ms} 최신 우선 (해제는 tombstone)
 *                  resetAt(학습 기록 초기화 시각) 이하의 별표·해제는 되살리지 않는다 · FSRS/포카/시간/시청권과 분리
 *      hanja     : 🀄 漢 독해 한자(study_lab_hanja_v1) 항목별 { k:{v,t}, s:{v,t} } — 알겠음(k)·별표(s) 각각 타임스탬프 LWW
 *                  해제(v:0)도 tombstone · 같은 시각이면 켬(1) 우선 · FSRS/포카/시간/시청권과 분리
 *      geom      : 📐 도형 개념 봤어요(study_lab_geom_viewed_v1) 카드별 { v:0|1, t:ms } — 타임스탬프 LWW
 *                  해제(v:0)도 tombstone · 같은 시각이면 켬(1) 우선 · FSRS/포카/시간/시청권과 분리
 *      vocab.activeSession : ▶ 이어하기 진행 중인 학습 세션 스냅샷 — updatedAt LWW · 완료/버리기는 data:null tombstone(updatedAt)
 *                  resetAt 이하의 세션은 되살리지 않는다 · 카드 FSRS·별표와 분리된 필드
 *  - 변경 감지: 1초 폴링 + storage 이벤트 → 1.5초 디바운스 후 자동 PUT (토큰 있을 때만)
 *      · K.time 의 공부 시간 틱(total_seconds·bucket_seconds·last_active·updated_at)만 바뀐 경우는
 *        배지(⏳ 저장 중)를 띄우지 않고 45초 주기 플래시(timeFlushMs)로 묶어 조용히 올린다
 *        (reset_seq/spent_seq 가 바뀌면 중요 변경 → 즉시 1.5초 디바운스 푸시)
 *      · hidden/pagehide 시 S.dirty || S.timeDirty 면 즉시 pushNow() 시도 (실패해도 데이터는 localStorage 에 남음)
 *  - 네트워크 시간 제한: 모든 GitHub 요청(GET·PUT·토큰 확인)에 AbortController 타임아웃(requestTimeoutMs = 15초).
 *      Wi-Fi 가 끊기거나 연결이 멈춰 fetch 가 영원히 pending 이면 S.pushing 이 풀리지 않아
 *      ⏳ 저장 중 에서 영구 고정되던 버그(2026-12-20) 수정 — 시간 초과 시 명확한 오류로 끝낸다.
 *      시간 초과·네트워크 오류로 실패하면 5초 → 10초 간격 자동 재시도(오류 배지 유지, 성공하면 ☁ 복구)
 *  - 409 Conflict: 원격을 다시 읽고 재병합 후 1회 재시도
 *  - 토큰은 절대 파일/로그/화면에 노출하지 않는다 (모달에는 '저장됨/없음'만 표시)
 */
(function (root, factory) {
  "use strict";

  var Core = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = Core;
  root.ProgressSyncCore = Core;

  if (typeof document === "undefined" || typeof window === "undefined") return;

  /* =====================================================================
   * 런타임 — 브라우저 전용
   * ===================================================================== */
  var CFG = Core.CFG;
  var K = CFG.keys;
  var STATUS_TEXT = {
    readonly: "👀 읽기 전용",
    syncing: "☁ 확인 중",
    saving: "⏳ 저장 중",
    synced: "☁ 동기화됨",
    error: "⚠️ 동기화 오류"
  };

  var S = {
    status: "readonly",
    meta: { science: 0, korean: 0, vocab: 0 },
    snapshots: {},
    dirty: false,
    timeDirty: false,
    pushTimer: null,
    timeFlushTimer: null,
    retryTimer: null,
    retryCount: 0,
    pushing: false,
    pulling: false,
    lastSyncedAt: 0,
    lastError: "",
    chip: null,
    modal: null
  };

  function readRaw(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function writeRaw(k, raw) {
    try { localStorage.setItem(k, raw); return true; } catch (e) { return false; }
  }
  function removeRaw(k) {
    try { localStorage.removeItem(k); } catch (e) { /* */ }
  }
  function readJson(k) {
    var raw = readRaw(k);
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function readToken() {
    var t = readRaw(CFG.patKey);
    return t && String(t).trim() ? String(t).trim() : null;
  }
  function loadMeta() {
    var m = readJson(CFG.metaKey);
    S.meta = {
      science: Core.num(m && m.science),
      korean: Core.num(m && m.korean),
      vocab: Core.num(m && m.vocab)
    };
  }
  function saveMeta() {
    writeRaw(CFG.metaKey, JSON.stringify(S.meta));
  }
  function hasAnyKeys(o) {
    if (!Core.isObj(o)) return false;
    for (var i = 0; i < arguments.length; i++) {
      var m = arguments[i];
      if (Core.isObj(m) && Object.keys(m).length) return true;
    }
    return false;
  }
  function localIsEmpty(k, val) {
    if (k === K.poca) {
      var st = Core.normalizePoca(val);
      return Object.keys(st.awardedQuestions).length === 0 && st.history.length === 0 &&
        Object.keys(st.pieces).every(function (id) { return !st.pieces[id] && !st.dup[id]; });
    }
    if (k === K.time) {
      var t = Core.normalizeTime(val);
      return !t.total_seconds && !t.reset_seq && !t.spent_seq && !t.bucket_seconds &&
        !(t.proof.sci_actions || t.proof.kor_actions || t.proof.vocab_actions ||
          t.proof.discarded_seconds || t.proof.discarded_events || t.proof.last_action_at);
    }
    if (k === K.sci) {
      var s = Core.normalizeSci(val);
      return !hasAnyKeys(s.answers, s.hints, s.explains, s.answerAt, s.hintAt, s.explainAt);
    }
    if (k === K.kor) {
      var ko = Core.normalizeKor(val);
      return !hasAnyKeys(ko.choice, ko.hints, ko.explains, ko.essays, ko.grades, ko.memos, ko.highlights,
        ko.choiceAt, ko.hintAt, ko.explainAt, ko.essayAt, ko.gradeAt, ko.memoAt, ko.highlightAt);
    }
    if (k === K.vocab) {
      var v = Core.normalizeVocab(val);
      return !Object.keys(v.cards).length && !v.selected.length && !v.customSets.length && !v.examDate && !v.examTime &&
        !v.poca.streak && !v.stats.answered && !v.stats.correct && !(v.activeSession && v.activeSession.data) && !v.resetAt;
    }
    if (k === K.reward) {
      return !Core.normalizeReward(val);
    }
    if (k === K.stars) {
      var st = Core.normalizeStars(val);
      return Object.keys(Core.starsActiveIds(st)).length === 0 && !st.resetAt;
    }
    if (k === K.hanja) {
      return Core.hanjaIsEmpty(val);
    }
    if (k === K.geom) {
      return Core.geomIsEmpty(val);
    }
    return false;
  }

  function readLocal() {
    return {
      poca: readJson(K.poca),
      time: readJson(K.time),
      sci: readJson(K.sci),
      kor: readJson(K.kor),
      vocab: readJson(K.vocab),
      reward: readJson(K.reward),
      stars: readJson(K.stars),
      hanja: readJson(K.hanja),
      geom: readJson(K.geom),
      ts: { science: S.meta.science, korean: S.meta.korean, vocab: S.meta.vocab }
    };
  }

  function takeSnapshots() {
    S.snapshots = {};
    [K.poca, K.time, K.sci, K.kor, K.vocab, K.reward, K.stars, K.hanja, K.geom].forEach(function (k) {
      var r = readRaw(k);
      S.snapshots[k] = r == null ? null : r;
    });
  }

  function dispatchApplied(keys) {
    try {
      window.dispatchEvent(new CustomEvent("progresssync:applied", { detail: { keys: keys } }));
    } catch (e) { /* */ }
  }

  /* 병합 결과를 localStorage에 반영. 바뀐 키 배열 반환 */
  function applyMerged(doc) {
    var desired = {};
    desired[K.poca] = doc.poca;
    desired[K.time] = doc.time;
    desired[K.sci] = doc.study_lab.science;
    desired[K.kor] = doc.study_lab.korean;
    desired[K.vocab] = Core.vocabForStorage(doc.vocab);
    desired[K.reward] = doc.reward || null;
    desired[K.stars] = Core.starsForStorage(doc.listStars);
    desired[K.hanja] = Core.hanjaForStorage(doc.hanja);
    desired[K.geom] = Core.geomForStorage(doc.geom);

    var changed = [];
    Object.keys(desired).forEach(function (k) {
      var val = desired[k];
      var curRaw = readRaw(k);
      if (val == null) {
        if (k === K.reward && curRaw != null) {
          removeRaw(k);
          S.snapshots[k] = null;
          changed.push(k);
        }
        return;
      }
      if (curRaw == null) {
        if (localIsEmpty(k, val)) return;
      } else {
        var cur = null;
        try { cur = JSON.parse(curRaw); } catch (e) { cur = undefined; }
        if (cur !== undefined && Core.stableStringify(cur) === Core.stableStringify(val)) return;
      }
      var raw = JSON.stringify(val);
      if (writeRaw(k, raw)) {
        S.snapshots[k] = raw;
        changed.push(k);
      }
    });

    var ts = doc.study_lab.updated_at || {};
    var nextMeta = {
      science: Core.num(ts.science),
      korean: Core.num(ts.korean),
      vocab: Core.num(doc.vocab && doc.vocab.updatedAt)
    };
    if (nextMeta.science !== S.meta.science || nextMeta.korean !== S.meta.korean || nextMeta.vocab !== S.meta.vocab) {
      S.meta = nextMeta;
      saveMeta();
    }
    if (changed.length) dispatchApplied(changed);
    return changed;
  }

  /* ── 상태 칩 ── */
  function setStatus(st, errText) {
    S.status = st;
    if (errText !== undefined) S.lastError = errText;
    updateChip();
    updateModalInfo();
  }
  function updateChip() {
    var el = S.chip;
    if (!el) return;
    var st = S.status;
    el.textContent = STATUS_TEXT[st] || STATUS_TEXT.readonly;
    el.className = "psync-chip " + st;
    if (st === "error" && S.lastError) el.title = "동기화 오류: " + S.lastError + " — 눌러서 설정 확인";
    else if (!readToken()) el.title = "이 기기는 읽기 전용 · 눌러서 GitHub 토큰 넣기 (OMR·study-lab·english 공통)";
    else el.title = "GitHub study-lab(sync-data)/data/progress.json 과 동기화";
  }
  function updateModalInfo() {
    if (!S.modal) return;
    var has = !!readToken();
    var stEl = S.modal.querySelector("#psyncTokenState");
    var lineEl = S.modal.querySelector("#psyncStatusLine");
    var delBtn = S.modal.querySelector("#psyncDel");
    var input = S.modal.querySelector("#psyncTokenInput");
    if (stEl) stEl.textContent = has ? "저장됨" : "없음";
    if (lineEl) lineEl.textContent = (STATUS_TEXT[S.status] || STATUS_TEXT.readonly) + ((S.status === "error" && S.lastError) ? " — " + S.lastError : "");
    if (delBtn) delBtn.hidden = !has;
    if (input) input.placeholder = has ? "새 토큰으로 바꾸려면 여기에 붙여넣기" : "github_pat_…";
  }
  function setMsg(text, kind) {
    if (!S.modal) return;
    var el = S.modal.querySelector("#psyncMsg");
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = text;
    el.className = "psync-msg " + (kind || "info");
  }

  /* ── 토큰 모달 ── */
  function openModal() {
    if (!S.modal) return;
    setMsg("");
    var input = S.modal.querySelector("#psyncTokenInput");
    if (input) input.value = "";
    updateModalInfo();
    S.modal.classList.add("open");
    if (!readToken()) setTimeout(function () { try { input && input.focus(); } catch (e) { /* */ } }, 30);
  }
  function closeModal() {
    if (!S.modal) return;
    S.modal.classList.remove("open");
    var input = S.modal.querySelector("#psyncTokenInput");
    if (input) input.value = "";
    setMsg("");
  }

  function authHeaders(token) {
    return {
      "Authorization": "Bearer " + token,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
  }
  function httpError(status, message) {
    var e = new Error(message || ("HTTP " + status));
    e.status = status;
    return e;
  }
  function b64Encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function b64Decode(b64) {
    var bin = atob(String(b64 || "").replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function friendlyError(e) {
    var st = e && e.status;
    if (st === 401) return "토큰이 유효하지 않아요 (401)";
    if (st === 403) return readToken() ? "토큰 권한/요청 한도 오류 (403)" : "공개 읽기 요청 한도 초과 (403) — 잠시 후 다시 시도해요";
    if (st === 404) return "저장소 파일에 접근할 수 없어요 (404) — 토큰의 junhojay0102/study-lab 저장소 권한(Contents Read and write)을 확인해 주세요";
    return (e && e.message) || String(e);
  }

  /* ── 네트워크 요청 시간 제한 ──
     연결이 멈춘 채 fetch() 가 영원히 pending 이면 S.pushing 이 풀리지 않고, 1초 폴링이 배지·디바운스를
     계속 '⏳ 저장 중' 으로 되돌려 영구 고정됐다(2026-12-20). 모든 GitHub 요청에 AbortController 시간 제한을
     두고(기본 15초) 응답 본문이 멈춘 경우까지 같은 타이머로 끊는다. */
  function timeoutError(ms) {
    var e = new Error("네트워크 응답 시간 초과 (" + Math.round(ms / 1000) + "초) — 잠시 후 다시 시도해요");
    e.timeout = true;
    return e;
  }
  function isTransientError(e) {
    if (!e) return false;
    if (e.timeout || e.network) return true;
    return e.status >= 500 || e.status === 429;
  }
  async function fetchWithTimeout(url, options, timeoutMs) {
    var ms = timeoutMs == null ? CFG.requestTimeoutMs : timeoutMs;
    var opts = Object.assign({}, options || {});
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timedOut = false;
    var timer = null;
    if (ctrl) {
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { timedOut = true; try { ctrl.abort(); } catch (e) { /* */ } }, ms);
    }
    try {
      var res = await fetch(url, opts);
      var text = await res.text();          /* 본문 스트림이 멈춰도 같은 타이머의 abort 로 끊긴다 */
      return {
        ok: !!res.ok,
        status: res.status,
        text: text,
        json: function () {
          if (!text) return Promise.resolve(null);
          try { return Promise.resolve(JSON.parse(text)); } catch (e) { return Promise.reject(e); }
        }
      };
    } catch (e) {
      if (timedOut || (e && e.name === "AbortError")) throw timeoutError(ms);
      if (!ctrl) throw e;
      var ne = new Error("네트워크 연결 오류 — 인터넷 연결을 확인해 주세요");
      ne.network = true;
      throw ne;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /* ── 조용한 자동 재시도 — 시간 초과/네트워크 오류로 실패하면 5초 → 10초 간격 ──
     오류 배지(⚠️)는 유지한 채 백그라운드에서 다시 시도하고, 성공하면 ☁ 동기화됨 으로 복구한다.
     밀린 변경(S.dirty / S.timeDirty)이 있으면 pushNow, 없으면 pull 로 원격과 다시 맞춘다. */
  function clearRetry() {
    if (S.retryTimer) { clearTimeout(S.retryTimer); S.retryTimer = null; }
  }
  function scheduleRetry() {
    if (S.retryTimer) return;
    var delay = Math.min(CFG.retryMaxMs, CFG.retryBaseMs * Math.pow(2, Math.min(S.retryCount, 4)));
    S.retryCount = Math.min(S.retryCount + 1, 4);
    S.retryTimer = setTimeout(function () {
      S.retryTimer = null;
      if (S.pushing || S.pulling) { scheduleRetry(); return; }
      if ((S.dirty || S.timeDirty) && readToken()) pushNow({ silent: !S.dirty, background: true });
      else pull();
    }, delay);
  }

  /* ── GitHub Contents API ── */
  function publicHeaders() {
    return {
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
  }
  /* token 이 있으면 Authorization 헤더(5000회/시간), 없으면 무인증(60회/시간)으로 sync-data 브랜치의 파일을 조회한다 */
  async function apiGet(token) {
    var res = await fetchWithTimeout(CFG.apiUrl + "?ref=" + encodeURIComponent(CFG.branch) + "&t=" + Date.now(), {
      method: "GET",
      headers: token ? authHeaders(token) : publicHeaders(),
      cache: "no-store"
    });
    if (res.status === 404) return null;   // 파일 없음(또는 저장소 접근 불가 — PUT 단계에서 판별)
    if (!res.ok) throw httpError(res.status, "원격 파일 조회 실패 (HTTP " + res.status + ")");
    var json = await res.json();
    var doc = null;
    try { doc = JSON.parse(b64Decode(json.content)); } catch (e) { doc = null; }
    if (!doc) throw httpError(502, "progress.json 응답을 해석하지 못했어요");
    return { sha: json.sha, doc: Core.normalizeDoc(doc) };
  }
  /* 공개 읽기 — 토큰이 있으면 인증으로 읽고, 401/403/404 면 토큰 없이 다시 읽는다(만료된 토큰이어도 읽기는 계속) */
  async function readRemote() {
    var token = readToken();
    if (token) {
      try {
        var authed = await apiGet(token);
        if (authed) return authed;
      } catch (e) {
        if (!(e && (e.status === 401 || e.status === 403))) throw e;
      }
    }
    return await apiGet(null);
  }
  async function apiPut(token, doc, sha) {
    var body = {
      message: "sync: progress " + new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
      content: b64Encode(JSON.stringify(doc, null, 2) + "\n"),
      branch: CFG.branch
    };
    if (sha) body.sha = sha;
    var res = await fetchWithTimeout(CFG.apiUrl, {
      method: "PUT",
      headers: Object.assign({}, authHeaders(token), { "Content-Type": "application/json" }),
      body: JSON.stringify(body)
    });
    if (res.status === 409) return { ok: false, conflict: true, status: 409 };
    if (!res.ok) {
      var msg = "";
      try { var j = await res.json(); msg = j && j.message ? j.message : ""; } catch (e) { /* */ }
      return { ok: false, status: res.status, message: msg };
    }
    var json = await res.json().catch(function () { return null; });
    return { ok: true, sha: json && json.content ? json.content.sha : null };
  }

  /* ── 공부 시간 틱 vs 중요 변경 구분 ──
     K.time 에서 total_seconds·bucket_seconds·last_active·updated_at 만 다른 경우 = 타이머 틱(조용히 45초 주기).
     reset_seq·spent_seq(시청권 사용·저금통 리셋)나 다른 키 변경 = 중요 변경(즉시 ⏳ 저장 중 + 1.5초 디바운스). */
  function proofSame(a, b) {
    if (!a || !b) return false;
    return a.sci_actions === b.sci_actions && a.kor_actions === b.kor_actions && a.vocab_actions === b.vocab_actions &&
      a.discarded_seconds === b.discarded_seconds && a.discarded_events === b.discarded_events && a.last_action_at === b.last_action_at;
  }
  function timeTickOnly(prevRaw, nextRaw) {
    if (prevRaw == null || nextRaw == null) return false;
    var a = null, b = null;
    try { a = JSON.parse(prevRaw); } catch (e) { return false; }
    try { b = JSON.parse(nextRaw); } catch (e) { return false; }
    if (!Core.isObj(a) || !Core.isObj(b)) return false;
    var A = Core.normalizeTime(a), B = Core.normalizeTime(b);
    /* 🔒 엄격 검증(2026-12-21): 풀이 액션·방치 차단 카운터(proof)가 바뀐 경우는 중요 변경(즉시 1.5초 디바운스).
       total_seconds·bucket_seconds만 늘어난 경우(액션 커밋 직후의 연쇄 저장 포함)는 조용한 틱 플러시. */
    return A.reset_seq === B.reset_seq && A.spent_seq === B.spent_seq && proofSame(A.proof, B.proof);
  }
  /* pull() 비교용 — K.time 은 reset_seq·spent_seq·proof 만 남기고 타이머 틱은 무시 */
  function dataNoTimeTicks(doc) {
    var d = Core.dataOfDoc(doc);
    d.time = { reset_seq: d.time.reset_seq, spent_seq: d.time.spent_seq, proof: d.time.proof };
    return d;
  }
  function rawSnapshot() {
    var out = {};
    [K.poca, K.time, K.sci, K.kor, K.vocab, K.reward, K.stars, K.hanja, K.geom].forEach(function (k) { out[k] = readRaw(k); });
    return out;
  }

  /* ── 공개 읽기(sync-data) → 병합 ── */
  async function pull() {
    if (S.pulling || S.pushing) return;
    S.pulling = true;
    if (S.status === "readonly" || S.status === "synced") { /* keep */ }
    try {
      var hit = await readRemote();                       // null = sync-data 에 아직 파일 없음(404)
      S.retryCount = 0; clearRetry();                     // 원격 응답 성공 — 재시도 백오프 초기화
      var remote = hit ? hit.doc : Core.emptyDoc();
      var merged = Core.mergeDocs(readLocal(), remote, new Date().toISOString());
      applyMerged(merged);
      if (!readToken()) { setStatus("readonly", ""); return; }
      if (S.dirty) { schedulePush(); return; }
      var needsPush = Core.stableStringify(Core.dataOfDoc(merged)) !== Core.stableStringify(Core.dataOfDoc(remote));
      if (!needsPush) { setStatus("synced", ""); return; }
      var needsNow = Core.stableStringify(dataNoTimeTicks(merged)) !== Core.stableStringify(dataNoTimeTicks(remote));
      if (needsNow) { schedulePush(); return; }           // 원격이 비어 있으면(이관 직후 404) 로컬 데이터로 채운다
      /* K.time 타이머 틱 차이뿐(reset_seq·spent_seq 동일) → 배지는 ☁ 동기화됨 유지, 45초 주기 플러시로 */
      scheduleTimeFlush();
      setStatus("synced", "");
    } catch (e) {
      S.lastError = friendlyError(e);
      setStatus(readToken() ? "error" : "readonly");
      if (isTransientError(e)) scheduleRetry();           // 시간 초과/네트워크 오류만 조용히 재시도
    } finally { S.pulling = false; }
  }

  /* ── 디바운스 자동 쓰기 (중요 변경) ── */
  function schedulePush(delay) {
    if (!readToken()) { S.dirty = true; setStatus("readonly"); return; }
    S.dirty = true;
    setStatus("saving");
    clearTimeout(S.pushTimer);
    S.pushTimer = setTimeout(function () {
      S.pushTimer = null;
      pushNow();
    }, delay == null ? CFG.debounceMs : delay);
  }

  /* ── 타이머 틱 전용 플러시 (45초 주기) ──
     배지(☁ 동기화됨 유지)와 1.5초 디바운스 타이머는 건드리지 않고, 이미 도는 타이머는 리셋하지 않는다. */
  function scheduleTimeFlush() {
    if (!readToken()) { S.timeDirty = true; return; }
    S.timeDirty = true;
    if (S.timeFlushTimer) return;
    S.timeFlushTimer = setTimeout(function () {
      S.timeFlushTimer = null;
      if (!S.timeDirty) return;
      if (S.pushing) { scheduleTimeFlush(); return; }
      pushNow({ silent: !S.dirty });
    }, CFG.timeFlushMs);
  }

  /* pushNow PUT 대기 중 로컬에 새로 생긴 변경 분류 — 중요 변경만 재예약, 타이머 틱은 45초 플러시 */
  function detectLateChanges(sentRaw) {
    var important = false, time = false;
    [K.sci, K.kor, K.vocab, K.poca, K.reward, K.stars, K.hanja, K.geom].forEach(function (k) {
      var raw = readRaw(k);
      if ((sentRaw[k] == null ? null : sentRaw[k]) !== (raw == null ? null : raw)) important = true;
    });
    var tRaw = readRaw(K.time);
    if ((sentRaw[K.time] == null ? null : sentRaw[K.time]) !== (tRaw == null ? null : tRaw)) {
      if (timeTickOnly(sentRaw[K.time], tRaw)) time = true; else important = true;
    }
    takeSnapshots();
    return { important: important, time: time };
  }

  async function pushNow(opts) {
    var silent = !!(opts && opts.silent) && !S.dirty;
    var background = !!(opts && opts.background);        // 자동 재시도: 오류 배지를 유지한 채 조용히 다시 보낸다
    if (S.pushing) {
      if (silent) { scheduleTimeFlush(); }
      else { S.dirty = true; schedulePush(CFG.debounceMs); }
      return;
    }
    var token = readToken();
    if (!token) { setStatus("readonly"); return; }
    S.pushing = true;
    S.dirty = false;
    clearRetry();
    if (S.pushTimer) { clearTimeout(S.pushTimer); S.pushTimer = null; }
    if (S.timeFlushTimer) { clearTimeout(S.timeFlushTimer); S.timeFlushTimer = null; }
    if (!silent && !background) setStatus("saving");
    try {
      var remote = await apiGet(token);
      var merged = Core.mergeDocs(readLocal(), remote ? remote.doc : Core.emptyDoc(), new Date().toISOString());
      applyMerged(merged);
      var sentRaw = rawSnapshot();                       // 이번 PUT 에 담긴 로컬 상태
      var put = await apiPut(token, merged, remote ? remote.sha : null);
      if (put.conflict) {
        var fresh = await apiGet(token);
        merged = Core.mergeDocs(readLocal(), fresh ? fresh.doc : Core.emptyDoc(), new Date().toISOString());
        applyMerged(merged);
        sentRaw = rawSnapshot();
        put = await apiPut(token, merged, fresh ? fresh.sha : null);
      }
      if (!put.ok) throw httpError(put.status, put.message || friendlyError({ status: put.status }));
      S.lastSyncedAt = Date.now();
      S.lastError = "";
      S.dirty = false;
      S.timeDirty = false;
      S.retryCount = 0;
      clearRetry();
      var late = detectLateChanges(sentRaw);
      if (late.important) {
        schedulePush();                                  // PUT 중 새로 생긴 '중요 변경'만 재예약 (⏳ 저장 중)
      } else {
        if (late.time) scheduleTimeFlush();
        setStatus("synced", "");
      }
    } catch (e) {
      S.lastError = friendlyError(e);
      var transient = isTransientError(e);
      if (silent) {
        S.timeDirty = true;
        setStatus("error");
        if (transient) scheduleRetry(); else scheduleTimeFlush();
      } else {
        S.dirty = true;
        setStatus("error");                             // 시간 초과여도 finally 로 S.pushing 해제 → ⏳ 저장 중 탈출
        if (transient) scheduleRetry();
      }
    } finally { S.pushing = false; }
  }

  /* ── 로컬 변경 감지 (1초 폴링) ── */
  function pollOnce() {
    if (S.pushing) return;
    var now = Date.now();
    var important = false;
    var timeTick = false;
    [[K.sci, "science"], [K.kor, "korean"], [K.vocab, "vocab"]].forEach(function (pair) {
      var k = pair[0], field = pair[1];
      var raw = readRaw(k);
      if ((S.snapshots[k] == null ? null : S.snapshots[k]) !== (raw == null ? null : raw)) {
        S.snapshots[k] = raw == null ? null : raw;
        if (raw != null) S.meta[field] = Math.max(S.meta[field] || 0, now);
        important = true;
      }
    });
    [K.poca, K.reward, K.stars, K.hanja, K.geom].forEach(function (k) {
      var raw = readRaw(k);
      if ((S.snapshots[k] == null ? null : S.snapshots[k]) !== (raw == null ? null : raw)) {
        S.snapshots[k] = raw == null ? null : raw;
        important = true;
      }
    });
    var tRaw = readRaw(K.time);
    if ((S.snapshots[K.time] == null ? null : S.snapshots[K.time]) !== (tRaw == null ? null : tRaw)) {
      var prevT = S.snapshots[K.time];
      S.snapshots[K.time] = tRaw == null ? null : tRaw;
      if (timeTickOnly(prevT, tRaw)) timeTick = true; else important = true;
    }
    if (important) {
      saveMeta();
      schedulePush();                                    // 중요 변경: ⏳ 저장 중 + 1.5초 디바운스
    } else if (timeTick) {
      saveMeta();
      scheduleTimeFlush();                               // 공부 시간 틱만: 배지 유지, 45초 주기 플러시
    }
  }

  /* ── 다른 탭/창의 localStorage 변경 ── */
  function onStorage(e) {
    if (!e || !e.key) return;
    if (e.key === CFG.patKey) {
      updateChip();
      updateModalInfo();
      if (readToken()) schedulePush(0); else setStatus("readonly");
      return;
    }
    var tracked = [K.poca, K.time, K.sci, K.kor, K.vocab, K.reward, K.stars, K.hanja, K.geom];
    if (tracked.indexOf(e.key) === -1) return;
    S.snapshots[e.key] = e.newValue;
    dispatchApplied([e.key]);
  }

  /* ── 토큰 저장/삭제 ── */
  async function saveToken() {
    if (!S.modal) return;
    var input = S.modal.querySelector("#psyncTokenInput");
    var btn = S.modal.querySelector("#psyncSave");
    var raw = String((input && input.value) || "").trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "");
    if (!raw) { setMsg("토큰을 붙여넣어 줘.", "err"); if (input) input.focus(); return; }
    if (/\s/.test(raw)) { setMsg("토큰에 공백이 들어 있어. 복사한 값을 다시 확인해 줘.", "err"); return; }
    btn.disabled = true;
    var prev = btn.textContent;
    btn.textContent = "확인 중...";
    setMsg("GitHub에 토큰을 확인하는 중...", "info");
    try {
      var res = await fetchWithTimeout(CFG.repoApiUrl + "?t=" + Date.now(), { method: "GET", headers: authHeaders(raw), cache: "no-store" });
      if (res.status === 401) { setMsg("토큰이 유효하지 않아 (401). 복사한 값이 맞는지 확인해 줘.", "err"); return; }
      if (res.status === 404) { setMsg("이 토큰으로 junhojay0102/study-lab 저장소에 접근할 수 없어 (404). Fine-grained 토큰이면 Repository access에 study-lab을 추가해 줘.", "err"); return; }
      if (res.status === 403) { setMsg("권한 오류(403)야. 잠시 후 다시 시도하거나 토큰 권한을 확인해 줘.", "err"); return; }
      if (!res.ok) { setMsg("토큰 확인 실패 (HTTP " + res.status + ").", "err"); return; }
      var info = await res.json();
      if (info && info.permissions && info.permissions.push === false) {
        setMsg("토큰에 쓰기 권한이 없어. Repository permissions → Contents를 Read and write로 바꿔 줘.", "err");
        return;
      }
      writeRaw(CFG.patKey, raw);
      if (input) input.value = "";
      S.retryCount = 0; clearRetry();
      setMsg("토큰 저장 완료! 첫 동기화를 시작할게.", "ok");
      updateModalInfo();
      setTimeout(function () { closeModal(); schedulePush(0); }, 450);
    } catch (err) {
      setMsg((err && err.timeout) ? "토큰 확인 시간 초과 (15초) — 연결을 확인하고 다시 시도해 줘." : "네트워크 오류로 토큰을 확인하지 못했어. 연결을 확인해 줘.", "err");
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  }
  function deleteToken() {
    removeRaw(CFG.patKey);
    clearRetry(); S.retryCount = 0;
    setStatus("readonly");
    setMsg("저장된 토큰을 삭제했어. 이제 이 기기는 읽기 전용(로컬 저장만)이야.", "info");
    updateModalInfo();
  }

  /* ── UI 생성 ── */
  function buildUI() {
    if (!document.getElementById("psyncStyle")) {
      var st = document.createElement("style");
      st.id = "psyncStyle";
      /* 동기화 상태 칩 — 화면 오른쪽 아래 모서리, 탭 바 바로 위에 작게 둔다.
         일반 모바일 브라우저는 10px + safe-area.
         학습지원 앱(WebView)은 UA 에 StudySupport/ 가 붙고(html.psync-in-app) 하단 5탭 바가 웹뷰 바닥을 덮으므로
         앱별 --psync-in-app-bottom 만큼 띄운다 — study-lab 기본 36px · english(vocab.css html.in-app) 82px.
         sync.js 를 study-lab·english 에서 바이트 동일하게 유지하려고 값은 CSS 변수로 둔다(2026-12-21). */
      st.textContent =
        '.psync-chip{position:fixed;right:8px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:46;display:inline-flex;align-items:center;gap:3px;margin:0;padding:3px 8px;border-radius:999px;border:1px solid rgba(120,130,150,.35);background:rgba(255,253,248,.92);color:#3b4252;font:800 10px/1.2 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;box-shadow:0 1px 5px rgba(15,20,30,.16);cursor:pointer;-webkit-tap-highlight-color:transparent;opacity:.86}' +
        'html.psync-in-app .psync-chip{bottom:calc(var(--psync-in-app-bottom,36px) + env(safe-area-inset-bottom))}' +
        '.psync-chip.saving{opacity:.7}' +
        '.psync-chip.error{border-color:#d97706;color:#b45309}' +
        '@media (prefers-color-scheme:dark){.psync-chip{background:rgba(27,30,38,.92);color:#e6e9f0;border-color:rgba(150,160,180,.3)}.psync-chip.error{color:#fbbf24}}' +
        '.psync-modal{position:fixed;inset:0;z-index:200;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(12,15,22,.55)}' +
        '.psync-modal.open{display:flex}' +
        '.psync-card{width:100%;max-width:360px;background:#fffdf8;color:#1e2430;border-radius:20px;padding:16px 16px 14px;box-shadow:0 12px 40px rgba(0,0,0,.28);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all}' +
        '@media (prefers-color-scheme:dark){.psync-card{background:#1b1e26;color:#eef1f7}}' +
        '.psync-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:16px;font-weight:900}' +
        '.psync-head button{border:0;background:none;color:inherit;font-size:16px;font-weight:900;padding:4px 8px;cursor:pointer;opacity:.7}' +
        '.psync-desc{margin:0 0 10px;font-size:12.5px;opacity:.8}' +
        '.psync-state{font-size:12px;opacity:.85;margin-bottom:10px}' +
        '.psync-label{display:block;font-size:12px;font-weight:800;margin-bottom:4px}' +
        '.psync-card input{width:100%;box-sizing:border-box;border:1.5px solid rgba(120,130,150,.4);border-radius:12px;padding:10px 12px;font-size:14px;background:transparent;color:inherit}' +
        '.psync-msg{margin-top:8px;font-size:12px;font-weight:700;padding:8px 10px;border-radius:10px;background:rgba(120,130,150,.12)}' +
        '.psync-msg.err{color:#b91c1c;background:rgba(185,28,28,.1)}' +
        '.psync-msg.ok{color:#047857;background:rgba(4,120,87,.1)}' +
        '@media (prefers-color-scheme:dark){.psync-msg.err{color:#fca5a5}.psync-msg.ok{color:#6ee7b7}}' +
        '.psync-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}' +
        '.psync-actions button{border:1.5px solid rgba(120,130,150,.4);background:transparent;color:inherit;border-radius:12px;padding:8px 12px;font-size:13px;font-weight:800;cursor:pointer}' +
        '.psync-actions button.primary{background:#1e2430;color:#fff;border-color:#1e2430}' +
        '@media (prefers-color-scheme:dark){.psync-actions button.primary{background:#eef1f7;color:#1b1e26;border-color:#eef1f7}}';
      document.head.appendChild(st);
    }

    if (!S.chip) {
      try {
        if (/StudySupport\//.test(navigator.userAgent || "")) document.documentElement.classList.add("psync-in-app");
      } catch (e) { /* */ }
      var chip = document.createElement("button");
      chip.type = "button";
      chip.id = "progressSyncChip";
      chip.className = "psync-chip readonly";
      chip.setAttribute("aria-label", "진척도 동기화 상태 — 눌러서 GitHub 토큰 설정");
      chip.addEventListener("click", openModal);
      document.body.appendChild(chip);
      S.chip = chip;
    }

    if (!S.modal) {
      var m = document.createElement("div");
      m.id = "progressSyncModal";
      m.className = "psync-modal";
      m.innerHTML =
        '<div class="psync-card" role="dialog" aria-modal="true" aria-label="진척도 동기화 설정">' +
          '<div class="psync-head"><b>☁ 진척도 동기화</b><button type="button" data-psync="close" aria-label="닫기">✕</button></div>' +
          '<p class="psync-desc">포카 조각·공부 시간·국어/과학 학습·함보카 FSRS를 <b>study-lab</b> 저장소 <code>sync-data</code> 브랜치 <code>data/progress.json</code>에 합쳐요. GitHub 토큰을 한 번 넣으면 OMR·study-lab·english 세 앱이 함께 동기화돼요.</p>' +
          '<div class="psync-state">토큰: <b id="psyncTokenState">없음</b> · 상태: <span id="psyncStatusLine">읽기 전용</span></div>' +
          '<label class="psync-label" for="psyncTokenInput">GitHub Personal Access Token</label>' +
          '<input id="psyncTokenInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…">' +
          '<div id="psyncMsg" class="psync-msg" hidden></div>' +
          '<div class="psync-actions">' +
            '<button type="button" id="psyncDel" data-psync="delete" hidden>토큰 삭제</button>' +
            '<button type="button" data-psync="close">닫기</button>' +
            '<button type="button" id="psyncSave" class="primary" data-psync="save">저장</button>' +
          '</div>' +
        '</div>';
      m.addEventListener("click", function (e) {
        if (e.target === m) { closeModal(); return; }
        var t = e.target && e.target.closest ? e.target.closest("[data-psync]") : null;
        if (!t) return;
        var act = t.getAttribute("data-psync");
        if (act === "close") closeModal();
        else if (act === "save") saveToken();
        else if (act === "delete") deleteToken();
      });
      m.addEventListener("keydown", function (e) {
        if (e.key === "Escape") closeModal();
        if (e.key === "Enter" && e.target && e.target.id === "psyncTokenInput") { e.preventDefault(); saveToken(); }
      });
      document.body.appendChild(m);
      S.modal = m;
    }
  }

  /* ── 시작 ── */
  function init() {
    loadMeta();
    var firstRun = readJson(CFG.metaKey) == null;
    if (firstRun) {
      var now = Date.now();
      var sci = readJson(K.sci), kor = readJson(K.kor), voc = readJson(K.vocab);
      if (sci && !localIsEmpty(K.sci, sci)) S.meta.science = now;
      if (kor && !localIsEmpty(K.kor, kor)) S.meta.korean = now;
      if (voc && !localIsEmpty(K.vocab, voc)) S.meta.vocab = now;
      saveMeta();
    }
    takeSnapshots();
    buildUI();
    setStatus(readToken() ? "synced" : "readonly", "");
    pull();
    setInterval(pollOnce, CFG.pollMs);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") pull();
      else if ((S.dirty || S.timeDirty) && readToken() && !S.pushing) { try { pushNow({ silent: !S.dirty }); } catch (e) { /* */ } }
    });
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", function () {
      if ((S.dirty || S.timeDirty) && readToken() && !S.pushing) { try { pushNow({ silent: !S.dirty }); } catch (e) { /* */ } }
    });
  }

  root.ProgressSync = {
    config: CFG,
    pull: pull,
    pushNow: pushNow,
    schedulePush: schedulePush,
    openModal: openModal,
    closeModal: closeModal,
    getStatus: function () {
      return { status: S.status, lastError: S.lastError, lastSyncedAt: S.lastSyncedAt, hasToken: !!readToken(), dirty: !!S.dirty, timeDirty: !!S.timeDirty, pushing: !!S.pushing, pulling: !!S.pulling, retrying: !!S.retryTimer };
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  /* =====================================================================
   * Core — 순수 병합 로직 (Node 단위 테스트용 · module.exports)
   * ===================================================================== */
  var CFG = {
    owner: "junhojay0102",
    repo: "study-lab",
    branch: "sync-data",          /* 진행 데이터 전용 브랜치 — Pages 배포(gh-pages)에는 쓰지 않는다 */
    path: "data/progress.json",
    apiUrl: "https://api.github.com/repos/junhojay0102/study-lab/contents/data/progress.json",  /* 읽기(GET ?ref=sync-data · 무인증 가능) · 쓰기(PUT branch=sync-data) 공용 — APK 허용 호스트 */
    repoApiUrl: "https://api.github.com/repos/junhojay0102/study-lab",
    patKey: "omr.v1.pat",
    metaKey: "study_progress_sync_meta_v1",
    keys: {
      poca: "study_lab_poca_v1",
      time: "study_lab_time_v1",
      sci: "study_lab_study_science_v1",
      kor: "study_lab_study_korean_v1",
      vocab: "omr_vocab_v1",
      reward: "study_lab_reward_receipt_v1",
      stars: "hamboka.list.stars",
      hanja: "study_lab_hanja_v1",
      geom: "study_lab_geom_viewed_v1"
    },
    debounceMs: 1500,
    timeFlushMs: 45000,           /* K.time 타이머 틱 전용 플러시 주기 — 1초 폴링마다 배지·디바운스가 흔들리지 않게 */
    requestTimeoutMs: 15000,      /* GitHub 요청(GET·PUT·토큰 확인) 최대 대기 — 연결이 멈춰도 ⏳ 저장 중 에서 영구 고정되지 않게 */
    retryBaseMs: 5000,            /* 시간 초과/네트워크 오류 뒤 자동 재시도 첫 대기 */
    retryMaxMs: 10000,            /* 자동 재시도 최대 대기 (5초 → 10초 간격) */
    pollMs: 1000
  };
  var POCA_CARD_IDS = [
    "beomgyu", "taehyun", "soobin", "yeonjun", "hueningkai",
    "s2_beomgyu", "s2_taehyun", "s2_soobin", "s2_yeonjun", "s2_hueningkai"
  ];
  var HISTORY_MAX = 120;
  var PER_CARD = 4;

  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function str(v) { return v == null ? "" : String(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function stableStringify(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
    var keys = Object.keys(v).sort();
    return "{" + keys.map(function (k) { return JSON.stringify(k) + ":" + stableStringify(v[k]); }).join(",") + "}";
  }

  /* ── poca (v2) ── */
  function countCompleted(st) {
    var n = 0;
    Object.keys(st.pieces).forEach(function (id) { if (st.pieces[id] >= PER_CARD) n++; });
    return n;
  }
  function normalizePoca(raw) {
    var st = { v: 2, rev: 0, pieces: {}, dup: {}, dupSeq: {}, special: {}, awardedQuestions: {}, completedCount: 0, history: [] };
    st.rev = Math.max(0, Math.floor(num(raw && raw.rev)));   /* 롤백 세대 — 높은 쪽이 정본(mergePoca) */
    var ids = {};
    POCA_CARD_IDS.forEach(function (id) { ids[id] = true; });
    var sp = isObj(raw && raw.pieces) ? raw.pieces : {};
    var sd = isObj(raw && raw.dup) ? raw.dup : {};
    var sq = isObj(raw && raw.dupSeq) ? raw.dupSeq : {};
    Object.keys(sp).forEach(function (k) { ids[k] = true; });
    Object.keys(sd).forEach(function (k) { ids[k] = true; });
    Object.keys(sq).forEach(function (k) { ids[k] = true; });
    Object.keys(ids).forEach(function (id) {
      var n = Math.max(0, Math.floor(num(sp[id])));
      var d = Math.max(0, Math.floor(num(sd[id])));
      if (n > PER_CARD) { d += n - PER_CARD; n = PER_CARD; }
      st.pieces[id] = n;
      st.dup[id] = d;
      st.dupSeq[id] = Math.max(0, Math.floor(num(sq[id])));
    });
    if (isObj(raw)) {
      if (Array.isArray(raw.special)) {
        raw.special.forEach(function (k) { if (st.pieces[k] >= PER_CARD) st.special[k] = true; });
      } else if (isObj(raw.special)) {
        Object.keys(raw.special).forEach(function (k) { if (raw.special[k] && st.pieces[k] >= PER_CARD) st.special[k] = true; });
      }
      if (Array.isArray(raw.awardedQuestions)) {
        raw.awardedQuestions.forEach(function (k) { var c = str(k).trim().toUpperCase(); if (c) st.awardedQuestions[c] = {}; });
      } else if (isObj(raw.awardedQuestions)) {
        Object.keys(raw.awardedQuestions).forEach(function (k) {
          var c = str(k).trim().toUpperCase();
          if (c) st.awardedQuestions[c] = raw.awardedQuestions[k] === true ? {} : clone(raw.awardedQuestions[k]);
        });
      }
      if (Array.isArray(raw.history)) st.history = raw.history.filter(isObj).slice(0, HISTORY_MAX);
    }
    st.completedCount = countCompleted(st);
    return st;
  }
  function mergePoca(a, b) {
    var A = normalizePoca(a), B = normalizePoca(b);
    var out = normalizePoca(null);
    out.rev = Math.max(A.rev, B.rev);
    /* rev(롤백 세대)가 다르면 높은 쪽이 정본 — 무자격 교환으로 부푼 옛 기기 조각·dup·history 가
       정리된 데이터를 다시 부풀리지 못한다(2026-12-21 복구). awardedQuestions 만 합집합(재지급 방지). */
    if (A.rev !== B.rev) {
      var W = A.rev > B.rev ? A : B;
      Object.keys(W.pieces).forEach(function (id) {
        out.pieces[id] = W.pieces[id] || 0;
        out.dup[id] = W.dup[id] || 0;
        out.dupSeq[id] = W.dupSeq[id] || 0;
      });
      Object.keys(W.special).forEach(function (k) { if (out.pieces[k] >= PER_CARD) out.special[k] = true; });
      var qkeysR = {};
      Object.keys(A.awardedQuestions).concat(Object.keys(B.awardedQuestions)).forEach(function (k) { qkeysR[k] = true; });
      Object.keys(qkeysR).forEach(function (k) {
        var aa = A.awardedQuestions[k], bb = B.awardedQuestions[k];
        if (!aa) out.awardedQuestions[k] = clone(bb);
        else if (!bb) out.awardedQuestions[k] = clone(aa);
        else out.awardedQuestions[k] = clone(num(bb.at) > num(aa.at) ? bb : aa);
      });
      out.history = W.history.map(function (h) { return clone(h); }).slice(0, HISTORY_MAX);
      out.completedCount = countCompleted(out);
      return out;
    }
    var ids = {};
    Object.keys(A.pieces).concat(Object.keys(B.pieces)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      out.pieces[id] = Math.max(A.pieces[id] || 0, B.pieces[id] || 0);
      /* 여분 중복: 카드별 변경 번호(dupSeq)가 높은 쪽이 최신이다(적립 +1 · 교환/업그레이드 −4 모두 번호를 올린다).
         번호가 같으면(옛 데이터 둘 다 0 · 또는 같은 시점에 양쪽이 따로 적립) 최댓값 — 적립 조각은 잃지 않는다.
         예전엔 무조건 최댓값이라, 교환으로 4개 차감된 로컬 값이 동기화 때 옛 큰 값으로 되살아나
         교환 창이 '여분 부족'→'다시 교환 가능'으로 깜빡였고, 교환 차감이 서버에 영영 반영되지 않았다. */
      var sa = A.dupSeq[id] || 0, sb = B.dupSeq[id] || 0;
      if (sa > sb) out.dup[id] = A.dup[id] || 0;
      else if (sb > sa) out.dup[id] = B.dup[id] || 0;
      else out.dup[id] = Math.max(A.dup[id] || 0, B.dup[id] || 0);
      out.dupSeq[id] = Math.max(sa, sb);
    });
    Object.keys(A.special).forEach(function (k) { if (out.pieces[k] >= PER_CARD) out.special[k] = true; });
    Object.keys(B.special).forEach(function (k) { if (out.pieces[k] >= PER_CARD) out.special[k] = true; });
    var qkeys = {};
    Object.keys(A.awardedQuestions).concat(Object.keys(B.awardedQuestions)).forEach(function (k) { qkeys[k] = true; });
    Object.keys(qkeys).forEach(function (k) {
      var aa = A.awardedQuestions[k], bb = B.awardedQuestions[k];
      if (!aa) out.awardedQuestions[k] = clone(bb);
      else if (!bb) out.awardedQuestions[k] = clone(aa);
      else out.awardedQuestions[k] = clone(num(bb.at) > num(aa.at) ? bb : aa);
    });
    var seen = {};
    var hist = [];
    A.history.concat(B.history).forEach(function (h) {
      var key = [h.type || "", h.code || "", h.card || "", num(h.at), h.duplicate ? 1 : 0, h.completed ? 1 : 0].join("|");
      if (seen[key]) return;
      seen[key] = true;
      hist.push(clone(h));
    });
    hist.sort(function (x, y) { return num(y.at) - num(x.at); });
    out.history = hist.slice(0, HISTORY_MAX);
    out.completedCount = countCompleted(out);
    return out;
  }

  /* ── time (v1 + 🔒 proof v2) ──
   *  proof = { sci_actions, kor_actions, vocab_actions, discarded_seconds, discarded_events,
   *            last_action_at, idle_cap_s:90, version:2 }
   *  기존 legacy 데이터(proof 없음)는 0 기본값으로 호환한다. */
  function normalizeProof(raw) {
    var p = { sci_actions: 0, kor_actions: 0, vocab_actions: 0, discarded_seconds: 0, discarded_events: 0, last_action_at: 0, idle_cap_s: 90, version: 2 };
    if (!isObj(raw)) return p;
    p.sci_actions = Math.max(0, Math.floor(num(raw.sci_actions)));
    p.kor_actions = Math.max(0, Math.floor(num(raw.kor_actions)));
    p.vocab_actions = Math.max(0, Math.floor(num(raw.vocab_actions)));
    p.discarded_seconds = Math.max(0, Math.floor(num(raw.discarded_seconds)));
    p.discarded_events = Math.max(0, Math.floor(num(raw.discarded_events)));
    p.last_action_at = Math.max(0, Math.floor(num(raw.last_action_at)));
    p.idle_cap_s = 90;
    p.version = 2;
    return p;
  }
  function normalizeTime(raw) {
    var d = { v: 1, total_seconds: 0, bucket_seconds: 0, reset_seq: 0, spent_seq: 0, last_active: 0, updated_at: 0, proof: normalizeProof(null) };
    if (!isObj(raw)) return d;
    d.total_seconds = Math.max(0, Math.floor(num(raw.total_seconds)));
    d.bucket_seconds = Math.min(d.total_seconds, Math.max(0, Math.floor(num(raw.bucket_seconds))));
    d.reset_seq = Math.max(0, Math.floor(num(raw.reset_seq)));
    d.spent_seq = Math.max(0, Math.floor(num(raw.spent_seq)));
    d.last_active = Math.max(0, Math.floor(num(raw.last_active)));
    d.updated_at = Math.max(0, Math.floor(num(raw.updated_at)));
    d.proof = normalizeProof(raw.proof);
    return d;
  }
  function mergeTime(a, b) {
    var A = normalizeTime(a), B = normalizeTime(b);
    var total = Math.max(A.total_seconds, B.total_seconds);
    var bucket;
    if (A.reset_seq > B.reset_seq) bucket = A.bucket_seconds;
    else if (B.reset_seq > A.reset_seq) bucket = B.bucket_seconds;
    /* 같은 reset_seq 안에서 저금통(bucket)은 줄지 않는다(리셋 때만 reset_seq 가 오른다).
       예전엔 updated_at 이 더 새 쪽 bucket 을 골라, 타이머가 멈춘 기기의 작은 bucket 이
       큰 쪽을 덮어써 공부 시간이 유실됐다 → 같은 reset_seq 면 max 유지 (2026-12-21). */
    else bucket = Math.max(A.bucket_seconds, B.bucket_seconds);
    var pa = A.proof, pb = B.proof;
    var proof = {
      sci_actions: Math.max(pa.sci_actions, pb.sci_actions),
      kor_actions: Math.max(pa.kor_actions, pb.kor_actions),
      vocab_actions: Math.max(pa.vocab_actions, pb.vocab_actions),
      discarded_seconds: Math.max(pa.discarded_seconds, pb.discarded_seconds),
      discarded_events: Math.max(pa.discarded_events, pb.discarded_events),
      last_action_at: Math.max(pa.last_action_at, pb.last_action_at),
      idle_cap_s: 90,
      version: 2
    };
    return {
      v: 1,
      total_seconds: total,
      bucket_seconds: Math.min(total, Math.max(0, bucket)),
      reset_seq: Math.max(A.reset_seq, B.reset_seq),
      spent_seq: Math.max(A.spent_seq, B.spent_seq),
      last_active: Math.max(A.last_active, B.last_active),
      updated_at: Math.max(A.updated_at, B.updated_at),
      proof: proof
    };
  }

  /* ── 🔐 reward (오라클 서명 영수증 미러 · 표시용) ── */
  function normalizeReward(raw) {
    if (!isObj(raw)) return null;
    var rc = isObj(raw.receipt) ? raw.receipt : raw;
    if (!isObj(rc.payload) || typeof rc.signature !== "string" || !rc.signature) return null;
    var p = clone(rc.payload);
    return {
      v: 1,
      seq: Math.max(0, Math.floor(num(p.seq))),
      receipt: { payload: p, signature: str(rc.signature) },
      verified: raw.verified === true,
      verified_at: Math.max(0, Math.floor(num(raw.verified_at))),
      fingerprint: str(raw.fingerprint),
      error: str(raw.error)
    };
  }
  function mergeReward(a, b) {
    var A = normalizeReward(a), B = normalizeReward(b);
    if (!A) return B;
    if (!B) return A;
    if (A.seq !== B.seq) return A.seq > B.seq ? A : B;
    if (!!A.verified !== !!B.verified) return A.verified ? A : B;
    return (B.verified_at || 0) > (A.verified_at || 0) ? B : A;
  }

  /* ── study_lab (science · korean) ──
   *  문항별 타임스탬프(at) LWW — 값이 있어도 없어도(다시 풀기 tombstone) 시각이 더 새 쪽이 이긴다.
   *  · science: answers/answerAt · hints/hintAt · explains/explainAt
   *  · korean : choice/choiceAt · essays/essayAt · grades/gradeAt · hints/hintAt · explains/explainAt
   *    (+ 세트 단위 memos·highlights 는 기존 합집합)
   *  타임스탬프가 없는 옛 데이터(at=0)끼리는 기존 규칙(합집합 · 충돌 시 updatedAt 최신 쪽 · 힌트/해설 OR)을 그대로 쓴다.
   *  예전에는 삭제가 표현되지 않아 '다시 풀기'로 지운 답안·채점을 원격 옛 값이 합집합으로 되살렸다(2026-12-21). */
  function normalizeAtMap(raw) {
    var out = {};
    if (!isObj(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      var t = Math.max(0, Math.floor(num(raw[k])));
      if (t > 0) out[k] = t;
    });
    return out;
  }
  function normalizeSci(raw) {
    var d = { answers: {}, hints: {}, explains: {}, answerAt: {}, hintAt: {}, explainAt: {} };
    if (!isObj(raw)) return d;
    if (isObj(raw.answers)) d.answers = clone(raw.answers);
    if (isObj(raw.hints)) d.hints = clone(raw.hints);
    if (isObj(raw.explains)) d.explains = clone(raw.explains);
    d.answerAt = normalizeAtMap(raw.answerAt);
    d.hintAt = normalizeAtMap(raw.hintAt);
    d.explainAt = normalizeAtMap(raw.explainAt);
    return d;
  }
  var KOR_FIELDS = ["choice", "hints", "explains", "essays", "grades", "memos", "highlights"];
  var KOR_AT_FIELDS = ["choiceAt", "hintAt", "explainAt", "essayAt", "gradeAt", "memoAt", "highlightAt"];
  function normalizeKor(raw) {
    var d = {};
    KOR_FIELDS.forEach(function (k) { d[k] = {}; });
    KOR_AT_FIELDS.forEach(function (k) { d[k] = {}; });
    if (!isObj(raw)) return d;
    KOR_FIELDS.forEach(function (k) { if (isObj(raw[k])) d[k] = clone(raw[k]); });
    KOR_AT_FIELDS.forEach(function (k) { d[k] = normalizeAtMap(raw[k]); });
    return d;
  }
  function hk(m) { return isObj(m) ? m : {}; }
  function hasVal(v) { return v !== undefined && v !== null && v !== ""; }
  /* 키별 합집합 · 양쪽에 다르게 있으면 remoteWins 쪽 */
  function mergeValueMaps(a, b, remoteWins) {
    a = hk(a); b = hk(b);
    var out = {};
    var keys = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var av = a[k], bv = b[k];
      var aHas = hasVal(av), bHas = hasVal(bv);
      if (!aHas && !bHas) { if (av !== undefined) out[k] = clone(av); else if (bv !== undefined) out[k] = clone(bv); }
      else if (!aHas) out[k] = clone(bv);
      else if (!bHas) out[k] = clone(av);
      else if (stableStringify(av) === stableStringify(bv)) out[k] = clone(av);
      else out[k] = clone(remoteWins ? bv : av);
    });
    return out;
  }
  /* 힌트·해설 같은 불리언 플래그: 하나라도 true면 true (진행 유지) */
  function mergeFlagMaps(a, b) {
    a = hk(a); b = hk(b);
    var out = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) {
      if (a[k] || b[k]) out[k] = true;
      else if (!(k in out)) out[k] = (k in a) ? a[k] : b[k];
    });
    return out;
  }
  /* 국어 지문 형광펜: setId 별 인덱스 배열 합집합 (타임스탬프 없는 옛 데이터 전용) */
  function mergeArrayMaps(a, b) {
    a = hk(a); b = hk(b);
    var out = {};
    var keys = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var av = Array.isArray(a[k]) ? a[k] : [];
      var bv = Array.isArray(b[k]) ? b[k] : [];
      if (!av.length && !bv.length) return;
      var seen = {};
      out[k] = av.concat(bv).filter(function (v) { var t = typeof v + ":" + v; if (seen[t]) return false; seen[t] = true; return true; })
        .sort(function (x, y) { return num(x) - num(y); });
    });
    return out;
  }
  /* 지문 핵심 표시(highlights) — 문단별(setId:para) 타임스탬프 LWW.
     켜기·끄기 모두 시각이 더 새 쪽이 이기고, 끄기(배열에서 빠짐)도 highlightAt tombstone 으로 남아
     다른 기기의 옛 ON 이 합집합으로 되살아나지 않는다(2026-12-21 '핵심 표시' 취소 버그).
     타임스탬프 없는 옛 데이터(at=0)끼리는 기존 합집합. */
  function mergeHighlightMaps(a, atA, b, atB) {
    var A = hk(a), B = hk(b), TA = hk(atA), TB = hk(atB);
    var onA = {}, onB = {}, keys = {};
    function mark(src, dst) {
      Object.keys(src).forEach(function (setId) {
        var arr = Array.isArray(src[setId]) ? src[setId] : [];
        arr.forEach(function (p) { var k = setId + ":" + Math.floor(num(p)); dst[k] = true; keys[k] = true; });
      });
    }
    mark(A, onA); mark(B, onB);
    Object.keys(TA).forEach(function (k) { keys[k] = true; });
    Object.keys(TB).forEach(function (k) { keys[k] = true; });
    var out = {}, ats = {};
    Object.keys(keys).forEach(function (k) {
      var ta = Math.max(0, Math.floor(num(TA[k]))), tb = Math.max(0, Math.floor(num(TB[k])));
      var aOn = !!onA[k], bOn = !!onB[k];
      var on;
      if (ta === 0 && tb === 0) {
        on = aOn || bOn;
      } else {
        var useA = ta >= tb;                 /* 같으면 로컬(A) 우선 — 결정적 */
        on = useA ? aOn : bOn;
        ats[k] = useA ? ta : tb;
      }
      if (!on) return;                        /* 취소(tombstone) — ats[k] 만 남긴다 */
      var cut = k.lastIndexOf(":");
      var setId = k.slice(0, cut), para = Math.floor(Number(k.slice(cut + 1)));
      if (!setId || !(para >= 0)) return;
      if (!out[setId]) out[setId] = [];
      if (out[setId].indexOf(para) < 0) out[setId].push(para);
    });
    Object.keys(out).forEach(function (setId) { out[setId].sort(function (x, y) { return num(x) - num(y); }); });
    return { values: out, at: ats };
  }
  /* 지문 메모(memos) — 문단별(setId:para) 타임스탬프 LWW. 메모를 지워 빈 문자열이 된 경우도 memoAt tombstone 이라
     다른 기기의 옛 메모가 되살아나지 않는다. 타임스탬프 없는 옛 데이터(at=0)끼리는 기존 합집합 · 충돌 시 remoteWins. */
  function mergeMemoMaps(a, atA, b, atB, remoteWins) {
    var A = hk(a), B = hk(b), TA = hk(atA), TB = hk(atB);
    var flatA = {}, flatB = {}, keys = {};
    function flatten(src, dst) {
      Object.keys(src).forEach(function (setId) {
        var m = isObj(src[setId]) ? src[setId] : {};
        Object.keys(m).forEach(function (p) {
          var k = setId + ":" + p;
          dst[k] = hasVal(m[p]) ? str(m[p]) : "";
          keys[k] = true;
        });
      });
    }
    flatten(A, flatA); flatten(B, flatB);
    Object.keys(TA).forEach(function (k) { keys[k] = true; });
    Object.keys(TB).forEach(function (k) { keys[k] = true; });
    var out = {}, ats = {};
    Object.keys(keys).forEach(function (k) {
      var ta = Math.max(0, Math.floor(num(TA[k]))), tb = Math.max(0, Math.floor(num(TB[k])));
      var av = flatA[k] !== undefined ? flatA[k] : "", bv = flatB[k] !== undefined ? flatB[k] : "";
      var val;
      if (ta === 0 && tb === 0) {
        if (!av) val = bv;
        else if (!bv) val = av;
        else if (av === bv) val = av;
        else val = remoteWins ? bv : av;
      } else {
        var useA = ta >= tb;
        val = useA ? av : bv;
        ats[k] = useA ? ta : tb;
      }
      if (!val) return;                       /* 지운 메모(tombstone) — ats[k] 만 남긴다 */
      var cut = k.lastIndexOf(":");
      var setId = k.slice(0, cut), para = k.slice(cut + 1);
      if (!setId || para === "") return;
      if (!out[setId]) out[setId] = {};
      out[setId][para] = val;
    });
    return { values: out, at: ats };
  }
  function mergeMemos(a, b, remoteWins) {
    a = hk(a); b = hk(b);
    var out = {};
    var keys = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var merged = mergeValueMaps(isObj(a[k]) ? a[k] : {}, isObj(b[k]) ? b[k] : {}, remoteWins);
      if (Object.keys(merged).length) out[k] = merged;
    });
    return out;
  }
  /* 문항별 타임스탬프 병합 — 시각이 더 새 쪽의 값(또는 값 없음 = 다시 풀기 tombstone)이 이긴다.
     양쪽 다 타임스탬프가 없으면(옛 데이터) 기존 규칙: 값 합집합 · 둘 다 있으면 remoteWins 쪽 · 플래그(힌트/해설)는 OR.
     ats[k] 는 값이 없어도(tombstone) 남겨, 다른 기기의 옛 값이 합집합으로 되살아나지 않게 한다. */
  function mergeTimedMap(av, atA, bv, atB, remoteWins, isFlag) {
    var A = hk(av), B = hk(bv);
    var TA = hk(atA), TB = hk(atB);
    var keys = {};
    Object.keys(A).concat(Object.keys(B)).concat(Object.keys(TA)).concat(Object.keys(TB)).forEach(function (k) { keys[k] = true; });
    var vals = {}, ats = {};
    Object.keys(keys).forEach(function (k) {
      var ta = Math.max(0, Math.floor(num(TA[k]))), tb = Math.max(0, Math.floor(num(TB[k])));
      var aHas = isFlag ? !!A[k] : hasVal(A[k]);
      var bHas = isFlag ? !!B[k] : hasVal(B[k]);
      if (ta === 0 && tb === 0) {
        if (aHas && bHas) {
          if (isFlag) vals[k] = true;
          else if (stableStringify(A[k]) === stableStringify(B[k])) vals[k] = clone(A[k]);
          else vals[k] = clone(remoteWins ? B[k] : A[k]);
        } else if (aHas) vals[k] = isFlag ? true : clone(A[k]);
        else if (bHas) vals[k] = isFlag ? true : clone(B[k]);
        else if (A[k] !== undefined) vals[k] = clone(A[k]);
        else if (B[k] !== undefined) vals[k] = clone(B[k]);
        return;
      }
      var useA = ta >= tb;                 /* 같으면 로컬(A) 우선 — 결정적 */
      var winHas = useA ? aHas : bHas;
      ats[k] = useA ? ta : tb;
      if (winHas) vals[k] = isFlag ? true : clone(useA ? A[k] : B[k]);
      /* winHas=false → 값 없음(tombstone): ats[k] 만 남아 옛 값을 되살리지 않는다 */
    });
    return { values: vals, at: ats };
  }
  function mergeSci(a, b, localTs, remoteTs) {
    var A = normalizeSci(a), B = normalizeSci(b);
    var remoteWins = num(remoteTs) > num(localTs);
    var answers = mergeTimedMap(A.answers, A.answerAt, B.answers, B.answerAt, remoteWins, false);
    var hints = mergeTimedMap(A.hints, A.hintAt, B.hints, B.hintAt, remoteWins, true);
    var explains = mergeTimedMap(A.explains, A.explainAt, B.explains, B.explainAt, remoteWins, true);
    return {
      answers: answers.values, hints: hints.values, explains: explains.values,
      answerAt: answers.at, hintAt: hints.at, explainAt: explains.at
    };
  }
  function mergeKor(a, b, localTs, remoteTs) {
    var A = normalizeKor(a), B = normalizeKor(b);
    var remoteWins = num(remoteTs) > num(localTs);
    var choice = mergeTimedMap(A.choice, A.choiceAt, B.choice, B.choiceAt, remoteWins, false);
    var hints = mergeTimedMap(A.hints, A.hintAt, B.hints, B.hintAt, remoteWins, true);
    var explains = mergeTimedMap(A.explains, A.explainAt, B.explains, B.explainAt, remoteWins, true);
    var essays = mergeTimedMap(A.essays, A.essayAt, B.essays, B.essayAt, remoteWins, false);
    var grades = mergeTimedMap(A.grades, A.gradeAt, B.grades, B.gradeAt, remoteWins, false);
    var memos = mergeMemoMaps(A.memos, A.memoAt, B.memos, B.memoAt, remoteWins);
    var highlights = mergeHighlightMaps(A.highlights, A.highlightAt, B.highlights, B.highlightAt);
    return {
      choice: choice.values, hints: hints.values, explains: explains.values,
      essays: essays.values, grades: grades.values,
      memos: memos.values,
      highlights: highlights.values,
      choiceAt: choice.at, hintAt: hints.at, explainAt: explains.at, essayAt: essays.at, gradeAt: grades.at,
      memoAt: memos.at, highlightAt: highlights.at
    };
  }

  /* ── vocab (함보카 · omr_vocab_v1) ── */
  function defaultVocab() {
    return {
      v: 1,
      resetAt: 0,
      examDate: "",
      examTime: "",
      selected: [],
      cards: {},
      customSets: [],
      poca: { streak: 0 },
      pref: { quizDir: "en2ko", clozeInput: "mc", caseInsensitive: true, typo: false, flashShowEx: false },
      stats: { answered: 0, correct: 0 },
      /* ▶ 이어하기 — { updatedAt:ms, data:null|진행중 세션 } · data:null + updatedAt = 완료/버리기 tombstone */
      activeSession: { updatedAt: 0, data: null }
    };
  }
  function normalizeVocab(raw) {
    var d = defaultVocab();
    if (!isObj(raw)) return d;
    d.resetAt = Math.max(0, Math.floor(num(raw.resetAt)));
    d.examDate = typeof raw.examDate === "string" ? raw.examDate : "";
    /* 시험 시간 "HH:MM" KST — 없거나(구 기록) 잘못된 값이면 ""(미설정 · 계산할 땐 00:00) */
    d.examTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(raw.examTime).trim()) ? str(raw.examTime).trim() : "";
    if (Array.isArray(raw.selected)) d.selected = raw.selected.filter(function (x) { return typeof x === "string"; });
    if (isObj(raw.cards)) {
      Object.keys(raw.cards).forEach(function (id) { if (isObj(raw.cards[id])) d.cards[id] = clone(raw.cards[id]); });
    }
    if (Array.isArray(raw.customSets)) d.customSets = clone(raw.customSets.filter(isObj));
    if (isObj(raw.poca)) d.poca = { streak: Math.max(0, Math.floor(num(raw.poca.streak))) };
    if (isObj(raw.pref)) Object.assign(d.pref, clone(raw.pref));
    if (isObj(raw.stats)) {
      d.stats.answered = Math.max(0, Math.floor(num(raw.stats.answered)));
      d.stats.correct = Math.max(0, Math.floor(num(raw.stats.correct)));
    }
    d.activeSession = normalizeActiveSession(raw.activeSession);
    return d;
  }
  /* ── ▶ 이어하기 : 진행 중인 학습 세션 스냅샷 (vocab.activeSession) ──
   *  · { updatedAt:ms, data:null | { v:1, mode:"flash"|"quiz"|"cloze"|"spell", title, source, ids[], idx, correct, wrong, wrongIds[], total, ... } }
   *  · 병합: updatedAt 이 큰 쪽(LWW) · 같으면 data 가 있는 쪽 → stableStringify 큰 쪽(결정적)
   *  · 완료·버리기는 data:null + 더 새로운 updatedAt tombstone — 다른 기기의 옛 세션이 되살아나지 않는다
   *  · vocab.resetAt(학습 기록 초기화) 이하(updatedAt <= resetAt)의 세션은 버린다 */
  function normalizeActiveSession(raw) {
    var out = { updatedAt: 0, data: null };
    if (!isObj(raw)) return out;
    out.updatedAt = Math.max(0, Math.floor(num(raw.updatedAt)));
    var d = raw.data;
    if (!isObj(d)) return out;
    var mode = str(d.mode);
    if (["flash", "quiz", "cloze", "spell"].indexOf(mode) < 0) return out;
    if (!Array.isArray(d.ids)) return out;
    var ids = d.ids.slice(0, 3000).filter(function (x) { return typeof x === "string" && x; });
    if (!ids.length) return out;
    var idx = Math.floor(num(d.idx));
    if (!(idx >= 0 && idx < ids.length)) return out;
    var data = {
      v: 1, mode: mode,
      title: str(d.title).slice(0, 100) || "학습",
      source: str(d.source || "all").slice(0, 24),
      ids: ids, idx: idx,
      correct: Math.max(0, Math.floor(num(d.correct))),
      wrong: Math.max(0, Math.floor(num(d.wrong))),
      wrongIds: Array.isArray(d.wrongIds) ? d.wrongIds.slice(0, 3000).filter(function (x) { return typeof x === "string" && x; }) : [],
      total: Math.max(0, Math.floor(num(d.total)))
    };
    if (data.total < data.correct + data.wrong) data.total = data.correct + data.wrong;
    if (mode === "quiz") data.dir = d.dir === "ko2en" ? "ko2en" : "en2ko";
    if (mode === "cloze") data.clozeInput = d.clozeInput === "type" ? "type" : "mc";
    if (d.hint) data.hint = true;
    if (d.firstHint) data.firstHint = true;
    if (d.input) data.input = str(d.input).slice(0, 160);
    if (d.answered) {
      data.answered = true; data.correctNow = !!d.correctNow;
      var pk = Math.floor(num(d.picked));
      if (isFinite(pk) && pk >= 0) data.picked = pk;
      if (Array.isArray(d.options) && d.options.length && (mode === "quiz" || (mode === "cloze" && data.clozeInput !== "type"))) {
        var opts = d.options.slice(0, 6).filter(isObj).map(function (o) {
          return { text: str(o.text).slice(0, 160), correct: !!o.correct };
        });
        if (opts.length) data.options = opts;
      }
      if (d.note) data.note = str(d.note).slice(0, 160);
    }
    out.data = data;
    return out;
  }
  function mergeActiveSession(a, b) {
    var A = normalizeActiveSession(a), B = normalizeActiveSession(b);
    if (B.updatedAt > A.updatedAt) return B;
    if (A.updatedAt > B.updatedAt) return A;
    if (A.data && !B.data) return A;
    if (B.data && !A.data) return B;
    if (!A.data && !B.data) return { updatedAt: A.updatedAt, data: null };
    return stableStringify(A.data) >= stableStringify(B.data) ? A : B;
  }
  function vocabForStorage(v) { return normalizeVocab(v); }
  function mergeCardEntries(a, b) {
    if (!isObj(a)) return isObj(b) ? clone(b) : null;
    if (!isObj(b)) return clone(a);
    var la = num(a.last), lb = num(b.last);
    if (lb !== la) return clone(lb > la ? b : a);
    var ra = num(a.reps), rb = num(b.reps);
    if (rb !== ra) return clone(rb > ra ? b : a);
    var sa = num(a.S), sb = num(b.S);
    if (sb !== sa) return clone(sb > sa ? b : a);
    return clone(a);
  }
  function mergeVocab(a, b) {
    var A = normalizeVocab(a), B = normalizeVocab(b);
    var aUpdated = num(a && a.updatedAt), bUpdated = num(b && b.updatedAt);
    var ra = num(A.resetAt), rb = num(B.resetAt);
    /* 학습 기록 초기화 시각(resetAt) — 이 시각 이하의 카드는 리셋 이전 카드이므로 절대 되살리지 않는다 */
    var floor = Math.max(ra, rb);
    /* 한쪽만 더 최근에 초기화했고 다른 쪽이 그 초기화 이후 수정되지 않았다면, 다른 쪽의 리셋 이전 상태는 버린다 */
    var aStale = ra < rb && !(aUpdated > rb);
    var bStale = rb < ra && !(bUpdated > ra);
    var preferB = aStale ? true : bStale ? false : (bUpdated > aUpdated);
    var out = defaultVocab();
    out.resetAt = floor;
    var ids = {};
    Object.keys(A.cards).concat(Object.keys(B.cards)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var c = mergeCardEntries(A.cards[id], B.cards[id]);
      if (!c) return;
      if (floor > 0 && !(num(c.last) > floor)) return; /* last <= resetAt (또는 last 없음) → 리셋 이전 카드 */
      out.cards[id] = c;
    });
    var cmap = {};
    if (!aStale) A.customSets.forEach(function (s) { if (s && s.id) cmap[s.id] = clone(s); });
    if (!bStale) B.customSets.forEach(function (s) {
      if (!s || !s.id) return;
      if (!cmap[s.id] || preferB) cmap[s.id] = clone(s);
    });
    out.customSets = Object.keys(cmap).map(function (k) { return cmap[k]; });

    if (aStale || bStale) {
      var W = preferB ? B : A;
      out.selected = W.selected.slice();
      out.examDate = W.examDate;
      out.examTime = W.examTime;
      out.poca = { streak: W.poca.streak };
      out.stats = { answered: W.stats.answered, correct: W.stats.correct };
    } else {
      if (B.selected.length && !A.selected.length) out.selected = B.selected.slice();
      else if (A.selected.length && !B.selected.length) out.selected = A.selected.slice();
      else out.selected = (preferB ? B.selected : A.selected).slice();

      out.examDate = !A.examDate ? B.examDate : !B.examDate ? A.examDate : (preferB ? B.examDate : A.examDate);
      /* examTime 도 examDate 와 같은 규칙 — 한쪽이 비어 있으면(미설정·구 기록) 있는 쪽을 살리고, 둘 다 있으면 updatedAt 최신 쪽 */
      out.examTime = !A.examTime ? B.examTime : !B.examTime ? A.examTime : (preferB ? B.examTime : A.examTime);
      out.poca = { streak: preferB ? B.poca.streak : A.poca.streak };
      out.stats = {
        answered: Math.max(A.stats.answered, B.stats.answered),
        correct: Math.max(A.stats.correct, B.stats.correct)
      };
    }
    out.pref = Object.assign({}, A.pref, B.pref, preferB ? B.pref : A.pref);
    /* ▶ 이어하기(activeSession): updatedAt LWW · data:null tombstone 이 옛 세션을 되살리지 않는다 */
    var asMerged = (aStale || bStale)
      ? normalizeActiveSession((preferB ? B : A).activeSession)
      : mergeActiveSession(A.activeSession, B.activeSession);
    if (floor > 0 && !(asMerged.updatedAt > floor)) asMerged = { updatedAt: floor, data: null };
    out.activeSession = asMerged;
    return out;
  }

  /* ── 📖 별표 (함보카 암기 리스트 · hamboka.list.stars) ──
   *  · 로컬 저장: { v:1, marks:{id:{v:1|0,t:ms}}, resetAt, updatedAt } (이전 형식 {ids:{id:1}, updatedAt} 도 읽는다)
   *  · 병합: 단어별 t(시각)가 최신인 쪽 · 같으면 v=1 우선(결정적) · 해제(v:0)도 tombstone 으로 남아 옛 기기의 별표를 되살리지 않는다
   *  · 학습 기록 초기화(vocab.resetAt) 시각 이하(t <= resetAt)의 별표·해제는 버리고, 초기화 이후 새 별표(t > resetAt)만 유지한다
   *  · FSRS·포카 조각·공부 시간·시청권(RSA 영수증)과 완전히 분리된 필드 */
  function normalizeStars(raw) {
    var d = { v: 1, marks: {}, resetAt: 0, updatedAt: 0 };
    if (!isObj(raw)) return d;
    d.resetAt = Math.max(0, Math.floor(num(raw.resetAt)));
    d.updatedAt = Math.max(0, Math.floor(num(raw.updatedAt)));
    if (isObj(raw.marks)) {
      Object.keys(raw.marks).forEach(function (id) {
        var m = raw.marks[id];
        if (!isObj(m)) return;
        d.marks[id] = { v: m.v ? 1 : 0, t: Math.max(0, Math.floor(num(m.t))) };
      });
    } else if (isObj(raw.ids)) {
      /* 이전 형식({v:1, ids:{id:1}, updatedAt}) → marks {v:1, t:updatedAt} */
      Object.keys(raw.ids).forEach(function (id) {
        if (raw.ids[id]) d.marks[id] = { v: 1, t: d.updatedAt };
      });
    }
    return d;
  }
  function starsActiveIds(stars) {
    var S = normalizeStars(stars);
    var ids = {};
    Object.keys(S.marks).forEach(function (id) {
      var m = S.marks[id];
      if (m.v === 1 && !(S.resetAt > 0 && !(m.t > S.resetAt))) ids[id] = 1;
    });
    return ids;
  }
  function starsForStorage(stars) { return normalizeStars(stars); }
  function mergeStars(a, b, vocabResetAt) {
    var A = normalizeStars(a), B = normalizeStars(b);
    var floor = Math.max(A.resetAt, B.resetAt, Math.max(0, Math.floor(num(vocabResetAt))));
    var out = { v: 1, marks: {}, resetAt: floor, updatedAt: Math.max(A.updatedAt, B.updatedAt) };
    var ids = {};
    Object.keys(A.marks).concat(Object.keys(B.marks)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var ma = A.marks[id], mb = B.marks[id];
      var win;
      if (ma && !mb) win = ma;
      else if (mb && !ma) win = mb;
      else if (mb.t > ma.t) win = mb;
      else if (ma.t > mb.t) win = ma;
      else win = ma.v >= mb.v ? ma : mb; /* 같은 시각이면 1 우선(결정적) */
      if (floor > 0 && !(win.t > floor)) return; /* 리셋 이전 별표·해제는 되살리지 않음 */
      out.marks[id] = { v: win.v, t: win.t };
      if (win.t > out.updatedAt) out.updatedAt = win.t;
    });
    return out;
  }

  /* ── 🀄 漢 독해 한자 (study_lab_hanja_v1) ──
   *  · 로컬/원격: { v:1, marks:{ [한자id]: { k:{v:0|1,t:ms}, s:{v:0|1,t:ms} } }, updatedAt }
   *    k = 알겠음 · s = 별표. 항목별·필드별 타임스탬프 LWW — 해제(v:0)도 tombstone 으로 남아
   *    다른 기기의 옛 알겠음/별표를 되살리지 않는다 · 같은 시각이면 켬(1) 우선(결정적)
   *  · FSRS·포카 조각·공부 시간·시청권과 완전히 분리된 필드 */
  function normalizeHanja(raw) {
    var d = { v: 1, marks: {}, updatedAt: 0 };
    if (!isObj(raw)) return d;
    d.updatedAt = Math.max(0, Math.floor(num(raw.updatedAt)));
    if (isObj(raw.marks)) {
      Object.keys(raw.marks).forEach(function (id) {
        var m = raw.marks[id];
        if (!isObj(m)) return;
        var out = {};
        ["k", "s"].forEach(function (f) {
          var fv = m[f];
          if (!isObj(fv)) return;
          out[f] = { v: fv.v ? 1 : 0, t: Math.max(0, Math.floor(num(fv.t))) };
        });
        if (out.k || out.s) d.marks[str(id)] = out;
      });
    }
    return d;
  }
  function mergeHanja(a, b) {
    var A = normalizeHanja(a), B = normalizeHanja(b);
    var out = { v: 1, marks: {}, updatedAt: Math.max(A.updatedAt, B.updatedAt) };
    var ids = {};
    Object.keys(A.marks).concat(Object.keys(B.marks)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var ma = A.marks[id] || {}, mb = B.marks[id] || {};
      var row = {};
      ["k", "s"].forEach(function (f) {
        var fa = ma[f], fb = mb[f];
        if (!fa && !fb) return;
        var win;
        if (fa && !fb) win = fa;
        else if (fb && !fa) win = fb;
        else if (fb.t > fa.t) win = fb;
        else if (fa.t > fb.t) win = fa;
        else win = fa.v >= fb.v ? fa : fb;   /* 같은 시각이면 켬(1) 우선 */
        row[f] = { v: win.v, t: win.t };
        if (win.t > out.updatedAt) out.updatedAt = win.t;
      });
      if (row.k || row.s) out.marks[id] = row;
    });
    return out;
  }
  function hanjaForStorage(h) { return normalizeHanja(h); }
  function hanjaIsEmpty(raw) {
    var H = normalizeHanja(raw);
    if (H.updatedAt > 0) return false;
    var ids = Object.keys(H.marks);
    for (var i = 0; i < ids.length; i++) {
      var m = H.marks[ids[i]];
      if ((m.k && m.k.v) || (m.s && m.s.v)) return false;
    }
    return true;
  }

  /* ── 📐 도형 개념 봤어요 (study_lab_geom_viewed_v1) ──
   *  · 로컬/원격: { v:1, viewed:{ [개념카드id]: { v:0|1, t:ms } }, updatedAt }
   *    카드별 타임스탬프 LWW — 해제(v:0)도 tombstone 으로 남아 다른 기기의 옛 봤어요를 되살리지 않는다
   *    같은 시각이면 켬(1) 우선(결정적) · 옛 단순 맵 { c101:true } 도 normalizeGeom 에서 호환
   *  · FSRS·포카 조각·공부 시간·시청권과 완전히 분리된 필드 */
  function normalizeGeom(raw) {
    var d = { v: 1, viewed: {}, updatedAt: 0 };
    if (!isObj(raw)) return d;
    d.updatedAt = Math.max(0, Math.floor(num(raw.updatedAt)));
    if (isObj(raw.viewed)) {
      Object.keys(raw.viewed).forEach(function (id) {
        var m = raw.viewed[id];
        if (isObj(m)) {
          d.viewed[str(id)] = { v: m.v ? 1 : 0, t: Math.max(0, Math.floor(num(m.t))) };
        } else if (m === true || m === 1) {
          d.viewed[str(id)] = { v: 1, t: 1 };
        }
      });
    } else {
      Object.keys(raw).forEach(function (id) {
        if (id === "v" || id === "updatedAt") return;
        if (raw[id] === true) d.viewed[str(id)] = { v: 1, t: 1 };
      });
    }
    return d;
  }
  function mergeGeom(a, b) {
    var A = normalizeGeom(a), B = normalizeGeom(b);
    var out = { v: 1, viewed: {}, updatedAt: Math.max(A.updatedAt, B.updatedAt) };
    var ids = {};
    Object.keys(A.viewed).concat(Object.keys(B.viewed)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var va = A.viewed[id], vb = B.viewed[id];
      var win;
      if (va && !vb) win = va;
      else if (vb && !va) win = vb;
      else if (vb.t > va.t) win = vb;
      else if (va.t > vb.t) win = va;
      else win = va.v >= vb.v ? va : vb;   /* 같은 시각이면 켬(1) 우선 */
      out.viewed[id] = { v: win.v, t: win.t };
      if (win.t > out.updatedAt) out.updatedAt = win.t;
    });
    return out;
  }
  function geomForStorage(g) { return normalizeGeom(g); }
  function geomIsEmpty(raw) {
    var G = normalizeGeom(raw);
    if (G.updatedAt > 0) return false;
    var ids = Object.keys(G.viewed);
    for (var i = 0; i < ids.length; i++) {
      if (G.viewed[ids[i]].v) return false;
    }
    return true;
  }

  /* ── 문서 ── */
  function emptyDoc() {
    return {
      v: 1,
      updated_at: "",
      poca: normalizePoca(null),
      time: normalizeTime(null),
      study_lab: {
        science: normalizeSci(null),
        korean: normalizeKor(null),
        updated_at: { science: 0, korean: 0 }
      },
      vocab: Object.assign(defaultVocab(), { updatedAt: 0 }),
      listStars: normalizeStars(null),
      hanja: normalizeHanja(null),
      geom: normalizeGeom(null),
      reward: null
    };
  }
  function normalizeDoc(raw) {
    var r = isObj(raw) ? raw : {};
    var sl = isObj(r.study_lab) ? r.study_lab : {};
    var ts = isObj(sl.updated_at) ? sl.updated_at : {};
    var v = normalizeVocab(r.vocab);
    v.updatedAt = Math.max(0, Math.floor(num(r.vocab && r.vocab.updatedAt)));
    return {
      v: 1,
      updated_at: str(r.updated_at),
      poca: normalizePoca(r.poca),
      time: normalizeTime(r.time),
      study_lab: {
        science: normalizeSci(sl.science),
        korean: normalizeKor(sl.korean),
        updated_at: { science: num(ts.science), korean: num(ts.korean) }
      },
      vocab: v,
      listStars: normalizeStars(r.listStars),
      hanja: normalizeHanja(r.hanja),
      geom: normalizeGeom(r.geom),
      reward: normalizeReward(r.reward)
    };
  }
  /* local: { poca, time, sci, kor, vocab, ts:{science,korean,vocab} } */
  function mergeDocs(local, remote, nowIso) {
    var R = normalizeDoc(remote);
    var ls = local || {};
    var lts = isObj(ls.ts) ? ls.ts : {};
    var sciLocalTs = num(lts.science), korLocalTs = num(lts.korean), vocabLocalTs = num(lts.vocab);
    var sciRemoteTs = R.study_lab.updated_at.science, korRemoteTs = R.study_lab.updated_at.korean, vocabRemoteTs = R.vocab.updatedAt;

    var sci = mergeSci(ls.sci, R.study_lab.science, sciLocalTs, sciRemoteTs);
    var kor = mergeKor(ls.kor, R.study_lab.korean, korLocalTs, korRemoteTs);
    var localVocab = normalizeVocab(ls.vocab);
    localVocab.updatedAt = vocabLocalTs;
    var vocab = mergeVocab(localVocab, R.vocab);
    vocab.updatedAt = Math.max(vocabLocalTs, vocabRemoteTs);

    return {
      v: 1,
      updated_at: nowIso || new Date().toISOString(),
      poca: mergePoca(ls.poca, R.poca),
      time: mergeTime(ls.time, R.time),
      study_lab: {
        science: sci,
        korean: kor,
        updated_at: { science: Math.max(sciLocalTs, sciRemoteTs), korean: Math.max(korLocalTs, korRemoteTs) }
      },
      vocab: vocab,
      listStars: mergeStars(ls.stars != null ? ls.stars : ls.listStars, R.listStars, vocab.resetAt),
      hanja: mergeHanja(ls.hanja, R.hanja),
      geom: mergeGeom(ls.geom, R.geom),
      reward: mergeReward(ls.reward, R.reward)
    };
  }
  function dataOfDoc(doc) {
    var d = normalizeDoc(doc);
    return {
      poca: d.poca,
      time: d.time,
      study_lab: { science: d.study_lab.science, korean: d.study_lab.korean },
      vocab: vocabForStorage(d.vocab),
      listStars: normalizeStars(d.listStars),
      hanja: hanjaForStorage(d.hanja),
      geom: geomForStorage(d.geom),
      reward: d.reward
    };
  }
  function dataOfLocal(local) {
    var l = local || {};
    return {
      poca: normalizePoca(l.poca),
      time: normalizeTime(l.time),
      study_lab: { science: normalizeSci(l.sci), korean: normalizeKor(l.kor) },
      vocab: normalizeVocab(l.vocab),
      listStars: normalizeStars(l.stars != null ? l.stars : l.listStars),
      hanja: normalizeHanja(l.hanja),
      geom: normalizeGeom(l.geom),
      reward: normalizeReward(l.reward)
    };
  }

  return {
    CFG: CFG,
    POCA_CARD_IDS: POCA_CARD_IDS,
    isObj: isObj, num: num, str: str, stableStringify: stableStringify,
    normalizePoca: normalizePoca, mergePoca: mergePoca, countCompleted: countCompleted,
    normalizeTime: normalizeTime, normalizeProof: normalizeProof, mergeTime: mergeTime,
    normalizeSci: normalizeSci, normalizeKor: normalizeKor, normalizeAtMap: normalizeAtMap,
    mergeSci: mergeSci, mergeKor: mergeKor, mergeTimedMap: mergeTimedMap, mergeValueMaps: mergeValueMaps, mergeFlagMaps: mergeFlagMaps, mergeArrayMaps: mergeArrayMaps,
    mergeHighlightMaps: mergeHighlightMaps, mergeMemoMaps: mergeMemoMaps,
    defaultVocab: defaultVocab, normalizeVocab: normalizeVocab, vocabForStorage: vocabForStorage,
    normalizeActiveSession: normalizeActiveSession, mergeActiveSession: mergeActiveSession,
    mergeCardEntries: mergeCardEntries, mergeVocab: mergeVocab,
    normalizeStars: normalizeStars, mergeStars: mergeStars, starsActiveIds: starsActiveIds, starsForStorage: starsForStorage,
    normalizeHanja: normalizeHanja, mergeHanja: mergeHanja, hanjaForStorage: hanjaForStorage, hanjaIsEmpty: hanjaIsEmpty,
    normalizeGeom: normalizeGeom, mergeGeom: mergeGeom, geomForStorage: geomForStorage, geomIsEmpty: geomIsEmpty,
    normalizeReward: normalizeReward, mergeReward: mergeReward,
    emptyDoc: emptyDoc, normalizeDoc: normalizeDoc, mergeDocs: mergeDocs, dataOfDoc: dataOfDoc, dataOfLocal: dataOfLocal
  };
});
