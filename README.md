# 📘 english · 영어 허브 + 함보카 VoCat×FSRS 95% 영단어

영어 학습 진입 허브와 **함보카 단어장**(FSRS 95% 간격 반복)을 담은 정적 사이트입니다.
(`omr` 저장소에서 분리 — 기존 `omr/english.html`·`omr/vocab.html` 주소는 이 저장소로 자동 리다이렉트됩니다.)

- 배포 주소: <https://junhojay0102.github.io/english/>
- 함보카 단어장: <https://junhojay0102.github.io/english/vocab.html>
- 같은 오리진(`junhojay0102.github.io`) 앱: [OMR 체크판](https://junhojay0102.github.io/omr/) · [국어·과학 학습실](https://junhojay0102.github.io/study-lab/)

## 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 영어 허브 — 함보카 단어장 · HYP English · 다락원 MP3 카드, OMR·study-lab 바로가기 |
| `vocab.html` · `vocab.js` · `vocab.css` | 함보카 VoCat×FSRS 95% 영단어 (클래스카드 '함보카 01' DAY 01~30 · 1,202단어) + 📖 암기 리스트(비퀴즈 훑어보기) |
| `data/hamboka.json` | 함보카 01 단어 데이터 |
| `assets/poca/*.webp` | 포카 조각 팝업용 카드 이미지 (시즌 1 5장 + 시즌 2 5장) |
| `sync.js` | GitHub 실시간 진척도 동기화 (사진·공부 시간·학습 상태 → `junhojay0102/study-lab` `sync-data` 브랜치 `data/progress.json`) |
| `.nojekyll` | GitHub Pages Jekyll 비활성화 |

## 저장소 (localStorage — `junhojay0102.github.io` 공통 오리진)

| 키 | 내용 |
| --- | --- |
| `omr_vocab_v1` | 함보카 앱 상태 `{v, examDate, examTime, selected[], cards{id:{state,S,D,reps,lapses,last,due}}, customSets[], poca:{streak}, pref, stats, activeSession}` · `examTime`=`"HH:MM"` KST(빈 값·없음 = 미설정 → 00:00 으로 계산, 기존 기록 호환) · `activeSession`=`{updatedAt, data:null\|{mode,title,source,ids[],idx,correct,wrong,wrongIds[],total,...}}` ▶ 이어하기 진행 중 세션 스냅샷(완료/버리기는 `data:null` tombstone) |
| `study_lab_poca_v1` | 포카 바인더 v2 (study-lab·함보카 공유) |
| `study_lab_time_v1` | 공부 시간 트래킹 v1 (study-lab·함보카 공유) |
| `omr.v1.pat` | GitHub PAT 토큰 (OMR·study-lab·english 세 앱 공통 — 한 번 넣으면 자동 동기화) |
| `hamboka.list.stars` | 📖 암기 리스트 별표(모름) `{v:1, marks:{cardId:{v:1|0,t:ms}}, resetAt, updatedAt}` — ☁ sync.js 로 기기 간 동기화(`progress.json` `listStars`). FSRS·포카·공부 시간·시청권과 무관 |

## 동기화 (`sync.js`)

- 읽기: GitHub Contents API `GET https://api.github.com/repos/junhojay0102/study-lab/contents/data/progress.json?ref=sync-data` (토큰 없이 공개 읽기 — 무인증 60회/시, 토큰 있으면 5000회/시 · 토큰이 401/403 이면 무인증 폴백 · `raw.githubusercontent.com` 미사용)
- 쓰기: GitHub Contents API `PUT /repos/junhojay0102/study-lab/contents/data/progress.json` (`branch: "sync-data"`, `omr.v1.pat` 토큰이 있을 때만, 변경 후 ~1.5초 디바운스)
- 공부 시간 타이머 틱 분리(2026-12-20): `study_lab_time_v1` 에서 `total_seconds`·`bucket_seconds`·`last_active`·`updated_at` 만 바뀐 경우(공부 중 타이머 틱)는 배지를 `⏳ 저장 중` 으로 바꾸지 않고 1.5초 디바운스 타이머도 건드리지 않음 — 별도 `timeFlushMs = 45000`(45초) 주기 플래시 하나에 묶어 조용히 PUT(이미 도는 타이머는 리셋하지 않음). `reset_seq`·`spent_seq`(시청권 사용·저금통 리셋)나 다른 키 변경은 중요 변경으로 `⏳ 저장 중` → 1.5초 뒤 PUT. `pull()` 병합 차이가 타이머 틱뿐이어도 배지 유지(45초 플러시), `visibilitychange` hidden·`pagehide` 때 `dirty || timeDirty` 면 즉시 `pushNow()` 시도.
- 요청 타임아웃·자동 재시도(2026-12-20): 모든 GitHub 요청(GET·PUT·토큰 확인)을 `fetchWithTimeout`(AbortController, `requestTimeoutMs = 15000`)으로 감싸 연결이 멈춰도 15초 뒤 `네트워크 응답 시간 초과 (15초) — 잠시 후 다시 시도해요` 로 끝낸다. `finally { S.pushing = false; }` 로 배지가 `⏳ 저장 중` 에 영구 고정되지 않고 `⚠️ 동기화 오류` 로 전환되며, 시간 초과·네트워크 오류(5xx/429 포함)면 5초 → 10초 간격 자동 재시도(`scheduleRetry`, 오류 배지 유지)로 회복 뒤 `☁ 동기화됨` 으로 복구한다.
- 데이터 브랜치 `sync-data` 는 `study-lab` 저장소의 진행 데이터 전용 브랜치다(Pages 배포 `gh-pages` 와 분리 — sync 커밋이 Pages 빌드를 취소하지 않는다).
- 병합: 포카 조각 합집합·최대값, 공부 시간 최대값 + 높은 `reset_seq` 우선, FSRS 카드는 `last`가 최신인 쪽 우선, 📖 별표(`listStars`)는 단어별 `{v:1|0, t}` 중 `t`가 최신인 쪽 우선(해제도 tombstone)이고 `vocab.resetAt`·`listStars.resetAt` 이하의 별표는 버림 — `resetProgress`(학습 기록 초기화) 후 다른 기기에서 별표가 부활하지 않는다. `vocab.examDate`·`vocab.examTime` 은 `updatedAt` 최신 쪽 · 한쪽이 비어 있으면(미설정·구 기록) 있는 쪽을 유지한다(빈 값이 덮어쓰지 않음). · `vocab.activeSession`(▶ 이어하기 세션 스냅샷)은 `updatedAt` LWW — 완료/버리기는 `data:null` + 더 새로운 `updatedAt` tombstone 으로 다른 기기의 옛 세션이 되살아나지 않으며, `vocab.resetAt` 이하의 세션은 버린다.
- 화면 오른쪽 위(또는 푸터) `☁` 상태 칩을 누르면 토큰을 넣거나 지울 수 있습니다. 토큰은 어디에도 기록·전송되지 않고 이 브라우저 localStorage에만 저장됩니다.

## 테스트

```bash
node qa/sync.test.js   # (study-lab 저장소) 병합 로직 단위 테스트 — 별표 listStars 병합·resetAt·examTime 포함
python3 qa/qa_stars_sync.py   # (study-lab 저장소) 두 기기 별표 동기화 브라우저 QA
```

### 🃏 플래시카드 포카 조각 누적 버그 수정 (`flashGrade` → `noteAnswer`) (2026-12-21)

- 증상: `vocab.js` 의 `flashGrade(g)` 가 `gradeCard(card, g)` 만 호출하고 `noteAnswer(correct)` 를 부르지 않아, 플래시카드의 `알음`(3)·`쉬움`(4) 정답이 `App.state.stats`(answered/correct) 와 `App.state.poca.streak`(정답 20개 누적 = 포카 조각 1개)에 반영되지 않았다(4지선다·빈칸·받아쓰기 `finishAnswer` 와 모의시험 `finishExam` 은 이미 호출 중).
- 수정(`vocab.js`): `flashGrade(g)` 에서 `gradeCard(card, g)` · `const correct = g >= 3;` 바로 뒤에 **`noteAnswer(correct);`** 추가.
  - `알음`(3)·`쉬움`(4) → `stats.answered`+1 · `stats.correct`+1 · `Poca.recordCorrect(App.state.poca.streak)` → streak+1, 스트립 `n/20` 갱신, 19→20 이면 조각 지급(`ENG_STREAK_n`, `study_lab_poca_v1`) + `새 포카 조각!` 팝업.
  - `모름`(1)·`어려움`(2) → `stats.answered`+1 만, streak 는 **그대로 유지**(누적 방식 — 초기화 없음).
  - `noteAnswer()` 는 `render()` 를 부르지 않고 `saveState()`·`renderPocaStrip()`·(조각 지급 시) `renderModals()` 만 수행 → 카드 전체 재렌더/깜빡임 없음 · `activeSession`(▶ 이어하기) 은 뒤이어 `saveActiveSessionFromUi(s)` 로 `idx+1` 스냅샷 저장(드롭 없음).
  - 세션 마지막 카드에서 조각이 지급돼도 `clearActiveSession()` → `render()` 순서에서 `renderModals()` 가 `App.ui.award` 를 그대로 그려 완료 요약 화면 위에 팝업이 정상 표시된다. `sync-data`·`data/progress.json` 은 수정하지 않음(소급 지급 없음).
  - 소급 보너스 `ENG_RETRO_1~6` 대응: `engAwardedCount()` 정규식을 `/^ENG_(STREAK|RETRO)_\d+$/` 로 바꿔 `ENG_RETRO_1~6` 도 영어 보상 6개로 집계한다. `awardPiece` 의 다음 키는 `engAwardedCount(st)+1` → `ENG_STREAK_7`(충돌 없음, `while (hasOwn)` 로 기존 키 건너뜀). english 저장소에는 `영어 보너스` 라벨이 없다(그 라벨은 `study-lab/poca.js` — 별도 작업).
- 캐시 버스터 `vocab.html` `vocab.js?v=20261221-engretro`.
- 검증(360×800 · mocked api.github.com · 터치 CDP 스와이프·이어하기 회귀 포함): 로컬 QA 54/54 PASS · 라이브 QA 56/56 PASS(라이브 vocab.html 캐시 버스터·vocab.js flashGrade noteAnswer 포함 확인 2항목 포함) — streak 10 에서 `어려움`·`모름` → streak 10 유지·스트립 10/20 / `알음` → 11·11/20 / `쉬움` → 12·12/20 · streak 19 에서 `알음` → streak 0·`ENG_STREAK_1` 지급·조각 +1·`🎉 새 포카 조각! 1/4 조각` 팝업·activeSession idx 1 유지 · 40단어 마지막 카드에서 20번째 정답 → 완료 요약 + 팝업 정상·activeSession tombstone · `ENG_RETRO_1~6` → `engAwardedCount` 6·다음 조각 키 `ENG_STREAK_7`(총 7개) · 스와이프(좌 -60 모름 / 짧은 -30 스냅백 / 우 +60 알음) + 탭 전환·새로고침 이어하기 · 콘솔 오류 0 · 가로 넘침 0. 스크린샷 `downloads/hamboka-flashpoca-qa/`.

### 👆 플래시카드 모름/알음 스와이프 개선 (2026-12-20)

- 증상: 플래시카드에서 왼쪽 스와이프 `← 모름`(flashGrade 1)이 잘 안 먹힘 — 짧은 플릭이 임계값(`|dx| > 70 && |dx| > |dy| * 1.4`)에 걸리고, 카드가 손가락을 따라오지 않았으며, Android WebView 가로 제스처나 `touchcancel` 에 대한 정리·마우스 드래그 지원이 없었다.
- 수정(`vocab.js`): 플래시카드 스와이프를 `pointerdown` / `pointermove` / `pointerup` / `pointercancel`(Pointer Events) 하나로 터치·마우스·펜 공통 처리(중복 발화 없음 · PointerEvent 미지원 웹뷰만 터치 폴백).
  - 수평 의도 `|dx| > 12 && |dx| > |dy| * 1.15` → 카드가 `translate3d(dx, 0, 0) rotate(dx * 0.04°, 최대 ±8°)` 로 손가락을 따라옴(최대 ±180px) · `|dx| >= 20` → `.will-again`/`.will-good` · `|dx| >= 48` → 카드 안 방향 배지(`← 모름` 빨강 / `알음 →` 초록, `.swipe-armed`).
  - 손을 뗄 때 `|dx| >= 48 && |dx| > |dy| * 1.15` → 왼쪽 `flashGrade(1)` · 오른쪽 `flashGrade(3)`. 미만·`pointercancel` → `.snapping` transition(0.22s)으로 제자리 스냅백 + 클래스·배지 정리.
  - 카드 안 `.fc-exbtn`(예문 보기)에서 시작한 포인터는 스와이프에서 제외 — 항상 버튼 클릭으로 예문 토글.
  - 스와이프로 끈 뒤 뒤따르는 `click` 은 캡처 단계에서 차단(새 카드가 실수로 뒤집히지 않음). 탭(이동 < 12px)은 그대로 뒤집기.
- 수정(`vocab.css`): `.flash-card`·`#view`·`.wrap` 에 `overscroll-behavior-x: contain` · `.dragging`(transition/animation off · will-change) · `.snapping` · `.fc-swipe-badge`(임계값을 넘었을 때만 opacity 1, 그동안 자리와 겹치는 `.fc-pos` 숨김) · `touch-action: pan-y` 유지(세로 스크롤 그대로).
- 캐시 버스터 `vocab.js?v=20261220-swipefix` · `vocab.css?v=20261220-swipefix`.
- 검증(360×800 · mocked api.github.com): 스와이프 QA 43/43 PASS — 좌 -60 모름(2/80 · ✓0 ✗1) · 우 +60 알음(3/80 · ✓1 ✗1) · 짧은 -30/-47 스냅백(채점 없음) · 경계 -48 채점 · 중드래그 카드 -60px 이동 + 빨간 `← 모름` 배지(+ 우측 초록 `알음 →`) · 뒤따르는 click 0(새 카드 안 뒤집힘) · 탭 뒤집기 · 예문 보기 토글(채점 없음)과 버튼 위 드래그 무시 · 세로/대각선 드래그 무시 · touchCancel 스냅백 · 마우스 드래그·클릭 · 다크·학습지원 앱(`html.in-app`) · 콘솔 오류 0 · 가로 넘침 0. 회귀: 학습 세션 이어하기 QA 44/44 · 시험 시간(B+안) QA 78/78 PASS. 스크린샷 `downloads/hamboka-swipefix-qa/`.

### ▶️ 학습 세션 이어하기 저장·동기화 (`activeSession`) (2026-12-20)

- 증상: 4지선다/플래시카드를 풀다가 `암기`·`계획` 탭을 잠깐 보고 돌아오거나 새로고침하면 1번부터 다시 시작. `goTab()` 이 탭 전환마다 `App.ui.session = null` 로 진행 위치를 버렸고 세션은 RAM 에만 있었다.
- 저장(`vocab.js`): `App.state.activeSession = { updatedAt, data }` → `omr_vocab_v1` → `sync.js` `vocab.activeSession`.
  - `data`= `{ v:1, mode:"flash"|"quiz"|"cloze"|"spell", title, source, ids[], idx, correct, wrong, wrongIds[], total }` (+ 답한 직후면 `answered·correctNow·picked·options[{text,correct}]·note`, 퀴즈 방향 `dir`, 빈칸 `clozeInput`, 힌트·입력값). 모의시험·깜빡이는 범위 외.
  - 시작·채점·다음 문제·힌트/방향 전환마다 저장, `updatedAt` 은 기존값+1 이상으로 단조 증가. **탭 전환으로 지우지 않음**(일시정지).
  - 완료(마지막 카드 → 결과 화면) · `× 버리기` · `학습 기록 초기화` 때만 `data:null` tombstone(+ 새 `updatedAt`).
- 자동 이어하기 기본: 저장된 미완료 세션이 있으면 **`학습` 탭을 누르는 순간** 그 카드/점수(`4/80` · ✓/✗)로 바로 복귀(`learnMenu` 안 거침). `계획`(홈)과 `학습` 메뉴에는 `▶ 이어하기 — {제목} ({idx+1}/{total})` + `× 버리기` 카드/컴팩트 배너. 세션의 `×` 는 위치를 저장한 채 학습 메뉴로 나오며 토스트로 안내 — 실수로 닫아도 `▶ 이어하기` 로 계속.
  - 채점 직후 피드백 화면에서 이탈해도 보기 순서·찍은 답·정답/오답 표시까지 복원하며 재채점하지 않는다.
- 동기화(`sync.js` english·study-lab 동일): `defaultVocab`·`normalizeVocab`·`localIsEmpty`·`normalizeActiveSession`·`mergeActiveSession` LWW(최신 `updatedAt`, 동률이면 data 우선→결정적)·tombstone·`resetAt` 이하 제거. `K.vocab` 안이라 `pollOnce` 가 그대로 감시(중요 변경 → `⏳ 저장 중` → 1.5초 디바운스 PUT).
- 캐시 버스터 `vocab.js?v=20261220-resume` · `vocab.css?v=20261220-resume` · `sync.js?v=20261220-resume` (study-lab `index.html` `sync.js?v=20261220-resume`).
- 검증: `qa/sync.test.js` 35/35 PASS(activeSession 6개 추가) · 로컬 360×800 Playwright 44/44 PASS · 라이브 44/44 PASS — 3문제 후 `4/80` → `암기` → `학습` 탭 자동 복귀(같은 단어·✓/✗) · 홈 배너 · 새로고침 유지 · `PUT data/progress.json` payload `vocab.activeSession` · 피드백 복원·재채점 0 · 40문제 완료 tombstone · 버리기 tombstone · 다른 기기 pull 배너/tombstone(좀비 0) · 다크·학습지원 앱 UA · 콘솔 오류 0 · 가로 넘침 0. 스크린샷 `downloads/hamboka-resume-qa/`.

### ⏰ 함보카 시험 시간(`examTime`) + 상단 세그먼트 내비(B+안) (2026-12-20)

- **시험 시간 설정**: 홈/계획의 `📅 시험일` 카드에 `시험 시간` `<input type="time">`(KST 24시간 `HH:MM`) + 빠른 칩 `00:00 · 09:00 · 10:00 · 14:00` 추가. `App.state.examTime`(빈 값 = 미설정 → `00:00` 으로 계산하므로 기존 `progress.json`·localStorage 기록 100% 호환).
  - `parseExamStart(examDate, examTime)` = 시험일 KST 00:00 + `HH:MM`. `FSRS.grade` 클램프 `cap = examStart - 1`, `Plan.computePlan(cards, examDate, now, examTime)` · `examRefAt()` · `R(exam)` · `isMastered` · 타임라인/스캔/배너까지 전부 시험 시작 시각 기준으로 통일.
  - 표시용 `daysLeft`(D-N·D-DAY)는 달력 날짜(KST) 기준 그대로, 시험 종료(`past`) 판정만 `now >= examStart` — 시험 당일 아침(09:00 시험이면 08:59까지)은 `D-DAY` 활성(시험 시각 기준 예측), 시험 시각이 지나면 `시험 시각이 지났어요`.
  - 헤더 배지 `D-1 · 09:00` · 요약 `2026-12-21 (월) 09:00 시험` · 기준 `시험일(2026-12-21 09:00)` · 클램프 툴팁 `시험 전 (2026-12-21 09:00 전으로 당김)`.
  - 효과 예: `S=0.1` 약한 카드(22:02 복습)가 22:05 기준 시험 00:00 예측 **91.6%** → 09:00 예측 **69.5%**. 스냅샷(day23/day24 80단어)로 시험 00:00 `95%+ 70/80 · 평균 97%` → 09:00 `15/80 · 평균 90%` · 10:00 `11/80`.
  - 동기화(`sync.js` english·study-lab 동일 수정): `defaultVocab`·`normalizeVocab`(HH:MM 검증, 잘못된 값·없음 → `""`)·`mergeVocab` LWW(한쪽 빈 값은 있는 쪽 유지)·`localIsEmpty`·reset 필터에 `examTime` 반영.
- **4탭 내비 → 상단 세그먼트 바(B+안)**: `계획 | 암기 | 학습 | 모의시험` 하단 고정바를 없애고 헤더 바로 아래 sticky 알약 세그먼트 바로 이동(Chrome·학습지원 앱 동일).
  - 스크롤 자동 숨김: `scrollY <= 40` 항상 표시 · 아래로(`delta > 8`) 헤더 뒤로 슬라이드 숨김(`.nav-hidden`, `transform`만 사용해 레이아웃·스크롤 앵커 무충격) · 위로(`delta < -8`) 다시 표시. 탭/뷰 전환(`goTab`·`afterRender`) 때 항상 보이게 초기화, 토글 직후 240ms 가드.
  - `--topbar-in-h`(헤더 높이)로 세그먼트 바 sticky 위치, `--topbar-h`(헤더+보이는 내비)로 암기 리스트 `.lv-bar` sticky 위치(내비 숨으면 헤더 바로 아래로).
  - 학습지원 앱 대응: `vocab.html` 인라인 스크립트로 UA `StudySupport/` → `html.in-app` · `--bottom-clear: 108px`(일반 24px)로 `.wrap` 하단 여백 확대 → 초록 CTA·마지막 카드가 하단 5탭 바·솟은 해설 원 위로 완전히 스크롤됨. `sync.js` `.psync-chip` 은 일반 `bottom: 10px` · `html.in-app`/`psync-in-app` `bottom: 82px`.
  - 캐시 버스터 `vocab.js?v=20261220-examtime` · `vocab.css?v=20261220-examtime` · `sync.js?v=20261220-examtime`(study-lab `index.html` 도).
- 검증(로컬 78/78 PASS · 360×800): examTime 파싱·호환·클램프·R(exam) 91.6%→69.5% · 홈 95%+ 70/80→15/80→11/80 · 플래시 등급 버튼(어려움 6.0시간 비클램프 / 알음·쉬움 시험 전(12→16시간)) · D-Day 08:30 활성/09:00:01 past · PUT payload `vocab.examTime="09:00"`·새로고침 유지·다른 기기 pull · 옛 원격(빈 값) 덮어쓰지 않음 · 세그먼트 바 sticky/스크롤 숨김·재표시·탭 전환 초기화/in-app 5탭 오버레이(74px) 시뮬레이션에서 CTA·칩 클리어 · 콘솔 오류 0 · 가로 넘침 0. 스크린샷 `downloads/hamboka-examtime-qa/`.

### 🩹 요청 타임아웃·자동 재시도 — `⏳ 저장 중` 영구 고정 수정 (2026-12-20)

- 증상: 함보카로 카드를 풀던 중(14/50, Wi-Fi 연결) 배지가 **`⏳ 저장 중`** 에 영구히 고정. `sync-data` 커밋이 `12:40:25Z`~`12:41:04Z` 7개 뒤 3분 넘게 끊김.
- 원인: `apiGet`·`apiPut` 이 `fetch()` 를 **타임아웃 없이** 호출 — Wi-Fi 가 흔들리거나 연결이 멈추면 fetch 가 영원히 pending 으로 남아 `S.pushing` 이 풀리지 않았다. 이후 1초 폴링이 카드 변경을 감지할 때마다 `schedulePush()` → `⏳ 저장 중` + 타이머 재예약을 반복해 배지가 저장 중에 붙박임(재시도 PUT 은 `S.pushing` 가드에 막혀 나가지 못함).
- 수정(`sync.js`):
  - `fetchWithTimeout(url, options, timeoutMs)` — AbortController 로 15초(`CFG.requestTimeoutMs`) 제한, 응답 본문(`res.text()`)까지 같은 타이머로 끊는다. 시간 초과 `네트워크 응답 시간 초과 (15초) — 잠시 후 다시 시도해요`, 단절 `네트워크 연결 오류 — 인터넷 연결을 확인해 주세요`.
  - `apiGet`·`apiPut`·`saveToken` 확인 요청 모두 `fetchWithTimeout` 사용. `finally { S.pushing = false; }`·`finally { S.pulling = false; }` 로 어떤 오류에도 대기 플래그는 항상 해제.
  - 시간 초과·네트워크 오류(5xx·429 포함)면 `scheduleRetry()` — `⚠️ 동기화 오류` 배지는 유지한 채 5초 → 10초 간격으로 조용히 재시도(`pushNow({background:true})` 또는 `pull()`), 성공하면 `☁ 동기화됨` 으로 복구하고 밀린 변경을 함께 저장. `pull()` 실패도 같은 재시도로 회복.
  - `getStatus()` 에 `pushing`·`pulling`·`retrying` 추가(기존 필드 유지). `timeFlushMs: 45000`·`sync-data`·`data/progress.json` 형식은 그대로.
  - 캐시 버스터 `sync.js?v=20261220-timeoutfix`.
- 검증: 360×800 로컬/라이브(API 모의 200/409/무한 대기, `sync-data` 무수정) — 정상 저장 ⏳→PUT 1회→☁ · K.time 1초 틱 ×5 ⏳ 0회·PUT 0회 · 응답 없는 GET/PUT 저장은 ~15.1초 뒤 `S.pushing=false`·`⚠️ 동기화 오류` → 회복 뒤 ~5초 자동 재시도로 `☁ 동기화됨`·변경분 저장 · 응답 없는 `pull()` 도 ~15초 뒤 `S.pulling=false`·오류 → 자동 재시도로 복귀 · 빠른 변경 4회(2초 간격)+느린 PUT(3초) PUT 2~3회·정착 후 추가 PUT 0회 · 콘솔 오류 0. 스크린샷 `downloads/sync-timeoutfix-qa/`.

### 🩹 공부 타이머 틱 분리 — `⏳ 저장 중` 붙박이 해결 (2026-12-20)

- 증상: 함보카 공부 중 배지가 계속 **`⏳ 저장 중`** 에 멈춰 있었음("지금 계속 저장 중").
- 원인: 1초 폴링이 `sync.js` 스냅샷과 `study_lab_time_v1`(매 틱 `total_seconds`·`bucket_seconds`·`last_active`·`updated_at` 갱신)을 비교해 매번 `schedulePush()` → `setStatus("saving")` + 1.5초 디바운스 리셋을 반복 → PUT 이 나가지 못하고 배지가 저장 중에 붙박임(`sync-data` 커밋이 2초 간격으로 쌓임).
- 수정(`sync.js`): 타이머 틱만 다른 변경은 `⏳ 저장 중` 없이 45초 주기 플래시(`timeFlushMs: 45000`, 이미 도는 타이머는 리셋 안 함)로 조용히 푸시. `reset_seq`/`spent_seq`·다른 키 변경은 기존처럼 즉시 `⏳ 저장 중` → 1.5초 디바운스 PUT. `pull()` 시간 틱 차이뿐이면 배지 유지, `visibilitychange` hidden·`pagehide` 시 `dirty || timeDirty` 면 즉시 `pushNow()`, `pushNow()` 성공 시 `dirty=false`·`timeDirty=false`(PUT 도중 중요 변경만 재예약), `getStatus()` 에 `dirty`·`timeDirty` 추가. 캐시 버스터 `sync.js?v=20261220-timefix`.
- 검증: 360×800 로컬/라이브(API 모의 200) — 틱 8회 배지 `☁ 동기화됨` 유지·PUT 0회 · 45초 플러시 첫 틱 +45.9초 · 중요 변경(별표) ⏳→PUT 1회→☁ · reset_seq 증가 1.9초 PUT · pull 시간 틱 차이 PUT 0회 · hidden/pagehide 즉시 푸시 · 콘솔 오류 0. 스크린샷 `downloads/sync-timefix-qa/`.

### 🎉 HYP 영어 100점 확인하기 → 축하 폭죽 → 🎰 룰렛 STOP 뽑기 (2026-12-21)

- 함보카(`vocab.html`) 포카 바 아래 `🎉 HYP 100점 확인하기` 버튼(`#hypEntry`) + `미수령 N건` 배지 — `hyp-roulette.js` · `hyp-roulette.css` 추가, `vocab.html` 3곳 패치(CSS 링크 · `#hypEntry` · `hyp-roulette.js` 마운트 `apiBase: http://151.145.74.100:5000/study/reward/hyp`).
- 흐름: 버튼 클릭 → `GET /study/reward/hyp/check?refresh=1`(오라클이 `student.hypenglish.com` 실제 성적 조회 · 60초 캐시 · **발견만 하고 지급 없음**) → 미수령 100점 → **"축하합니다, 100점입니다!"** 모달 + 폭죽(canvas) → `🎰 포카 뽑기 시작` → 룰렛 회전(780°/s) → `⏹ STOP` → `POST /study/reward/hyp/claim`(`claim_id` 멱등 · 오라클 서버 추첨 · RSA-2048 서명 영수증) → 서버 확정 `result.card` 칸 중앙으로 4바퀴 + `easeOutQuad` 3.2초 감속 정지 → `study_lab_poca_v1` 반영 → `1/2` → `🎰 한 번 더 뽑기 (2/2)` → 완료 시 `/study/admin` 감사 로그 문구 `HYP 영어 100점 보상 - {시험명} ({영역}) · 포카 2조각`. 100점 시험 1건 = 포카 2조각.
- 캐시 버스터 `hyp-roulette.js?v=20261221-hyp` · `hyp-roulette.css?v=20261221-hyp` (vocab.js=20261221-engretro · vocab.css=20261220-swipefix · sync.js=20261220-resume 유지).
- 검증(라이브 360×800 Playwright **43/43 PASS** · 모의 오라클 · 실제 sync-data 무수정 sha 확인): 미수령 4건 배지 → 축하 모달/폭죽(canvas 그려진 픽셀 4,317) → 룰렛 1/2 → STOP → 태현 N+ S1 `4/4 완성! 🎊` → 2/2 1차 503 실패 후 재시도(같은 `claim_id` · 중복 추첨 0) → 휴닝카이 SSR S2 `1/4 조각` + 감사 문구 → 완료 후 다음 시험(Review Test 2회) 자동 안내 → 로컬 poca `HYP_100_…_P1/P2` · sync PUT(poca) 캡처 · `targetRotation` 10칸×4각 40/40 · 빈 상태 `지금은 미수령 100점 시험이 없어요.` · 미설정 502 안내 · 회귀(시험시간 09:00 → `D-1 · 09:00`, B+안 sticky·스크롤 숨김/표시·탭 전환, 스와이프 -60/+60·스냅백, 이어하기 탭·새로고침, in-app `--bottom-clear 108px`) · 콘솔 오류 0 · 가로 넘침 0. 스크린샷 `downloads/hyp-roulette-qa/`.
- **버튼·상태 문구 중앙 정렬 + 구앱 안내 (2026-12-21 `a7656eb`)**: 실기기 함보카에서 `🎉 HYP 100점 확인하기` 옆에 `네트워크 오류 — 잠시 뒤 다시 시도해 주세요.`가 뜬 원인은 학습지원 앱 WebView 의 `MIXED_CONTENT_COMPATIBILITY_MODE` 가 https 페이지의 http `fetch`(능동 혼합 콘텐츠)를 차단한 것(요청이 서버에 도달하지 않음 — `study-gate` nginx 로그 휴대폰발 `/study/reward/hyp/check` 0건 · Chromium 콘솔 `Mixed Content ... blocked`). 앱 v1.5.4 에서 우리 페이지 탭에 한해 `MIXED_CONTENT_ALWAYS_ALLOW` 로 수정. 웹은 `.hyp-entry` 를 세로 스택·가운데 정렬(버튼·note 중심 x = 180/360, 320px 포함), 구앱(v1.5.4 미만)이 status 0 으로 실패하면 note 에 `학습지원 앱을 v1.5.4 이상으로 업데이트해 주세요.` 를 덧붙임(`hyp-roulette.js`). 캐시 버스터 `hyp-roulette.js/css?v=20261221-hyp2`. 검증: 로컬·라이브 360×800 Playwright **19/19 PASS**(v1.5.3 앱 오류 상태 · v1.5.4 앱 미수령 4건 배지 상태 · 320px · 콘솔 오류 0 · 가로 넘침 0), 스크린샷 `downloads/hyp-center-qa/`.
- **룰렛 회전·감속 부드럽게 개선 (2026-12-21 `5c9c4e3` → `b0b5657`)**: 사용자 피드백 "룰렛 돌아가는 모습 살짝 거슬려. 자연스럽고 끊기지 않게" → 원인은 ①매 프레임 `drawWheel` 전체 재그리기(세그먼트 10개 radialGradient·텍스트)+`.hyp-wheel-stage` `filter: drop-shadow` 매 프레임 재래스터화 ②`dt=Math.min(50, ts-last)` 누적 스핀 + `easeOutQuad`(초기 속도 `2D/T≈932°/s`, 등속 780에서 +152°/s 순간 점프) + `performance.now()`/stale `sess.rot` 혼용으로 STOP 직후 각도 스텝 8.42°→15.47°(2309°/s 샘플)·프레임 드랍 27.5/28.9ms ③포인터 `tick` 은 착지만. → 단일 rAF+performance.now() 상태머신 `idle→spinning→waiting_claim(등속 780 유지)→decelerating→landed`, 절대시간 등속 법칙 `rot=spinFrom+780·(ts−spinStart)/1000`, `/claim` 응답이 도착한 **그 rAF 프레임**의 `θ₀·ω₀` 를 그대로 이어받아 C¹ 연속 3차 Hermite 감속 `p(s)=(c−2)s³+(3−2c)s²+c·s`(`c=ω₀T/D`, `p(0)=0,p(1)=1,p'(0)=c,p'(1)=0`, `c∈[1.55,2.85]` → `p''(s)<0` 각속도 단조 감소·`p'(s)≥0` 단조증가·정확히 0°/s 정지·3~4바퀴, c<1.55면 바퀴 수 4→3으로 줄여 초기 속도 붙음 제거 · reduced-motion 은 1바퀴~ + dur 650~1600ms 자동 연장). 바퀴는 첫 프레임에 `dpr≤3` 1회 베이크(`drawWheel(canvas,0)`) 후 매 프레임 `canvas.style.transform="translate3d(0,0,0) rotate(θdeg)"`(`will-change: transform`·`backface-visibility: hidden`)만 갱신, `.hyp-wheel-stage` `filter`→정적 `box-shadow`(border-radius 50%), STOP 펄스 `box-shadow` 애니메이션→`::after` `hyp-ping`(transform·opacity 합성), 오버레이 중 `html.hyp-overlay-open` 으로 배경 `.has-pending` 무한 box-shadow 정지(backdrop-blur 재계산 방지). 포인터는 36° 경계를 지날 때마다 스프링 임펄스(ωn 65·ζ 0.3·임펄스 500°/s·최대 9°)로 살짝 튕겼다 돌아오는 물리감(속도비 0.5~1.25^0.6). 503/409·`claim_id` 재사용·RSA 영수증 폭죽·poca 반영 로직 그대로. 캐시 버스터 `hyp-roulette.js/css?v=20261221-smooth` · `HypRoulette.version=2026.12.21.3`. 검증: 로컬 16/16 · 라이브 360×800 Playwright **32/32 PASS**(라이브 rAF 프레임 샘플링 245프레임: 등속 780.0 정확 · waiting 450ms 등속 · 전이 각도 점프 0(<1e-6°) · Δω 최대 5.61°/s(해석 가속도 293°/s²×16.7ms=4.9) · 상승 점프 0 · 역주행 0 · 감속 ω 단조 감소 · 착지 오차 0.00e+00° · CSS transform==rot 최대 오차 0.0054° · 포인터 꺾임 4.24°·부호 전환 29회 · 실주행 10칸 10/10 착지 · `planDecel` 10칸×4각 40/40(3~4바퀴·c 1.558~1.991) · 모의 503 재시도 같은 claim_id·중복 추첨 0·연속성 유지 · reduced-motion 1바퀴 1249ms 착지 정확 · 콘솔 JS 오류 0 · 실제 sync-data/reward_data 무수정). 수정 전 vs 수정 후 각속도 곡선: `downloads/hyp-roulette-smooth-qa/curve-before-after.png`.

### 🎴 HYP 100점 보너스 2조각 → 4조각(포카 1장) 상향 (2026-12-22)

- 사용자 요청(2026-12-22 23:36): "100점 맞으면 포카 1장씩 주는 걸로 바꿔 줘" → 23:39 확정 "다음 100점부터만 적용하자". 100점 시험 1건당 **포카 4조각(포카 1장)** 지급, 룰렛 STOP 4회. 기존 수령 완료 4건(8조각 · `reward_data.json` `pieces_total:2` · `sync-data`)은 소급 없이 그대로 유지.
- `hyp-roulette.js`: `PIECES_PER_EXAM=4`(서버 `pieces_total` 우선 · fallback 4) · 축하 모달 `포카 4조각 (1장) · 룰렛 STOP 4번!`(`piecesLabel`) · 룰렛 `1/4`→`4/4` · 결과 kicker `포카 조각 획득 · n/4` / 완료 `HYP 100점 보상 완료 · 4/4`(하드코딩 `2/2` 제거) · 완료 note `포카 4조각 (1장) 획득 완료! 부모님 감사 로그에 기록됐어요. 🎉` · 409 안내 `이미 네 조각(포카 1장)을 모두 받았어요.` · `version=2026.12.22.1` · 캐시 버스터 `hyp-roulette.js?v=20261222-poca4`.
- 오라클(백업 후 수정): `/home/ubuntu/hyp-score-sync/hyp_score_sync.py` `PIECES_PER_100=2→4`·`__version__=2026.12.22.1`·`poca_key` 주석 `_P{slot}(1..4)` · `/home/ubuntu/study-gate/app.py` admin 문구 `100점 시험 1건 = 포카 4조각(1장 · 룰렛 STOP 4회)` · claim 409 문구. 신규 레코드만 `pieces_total=4` 로 생성되고 기존 레코드는 `pieces_total=2` 유지(백업 `app.py.bak-poca4-20261222-144045` · `reward_data.json.bak-poca4-20261222-144045` · `hyp_score_sync.py.bak-poca4-20261222-144045` · `test_hyp_score_sync.py.bak-poca4-20261222-144045`).
- 검증: 오라클 단위 테스트 10/10 OK(`/check` → `pieces_total=4` → `/claim` 4회 → 4/4 `complete`·`prev_hash` 체인·감사 문구 `포카 4조각`·5번째 409) · `py_compile` OK · study-gate `active` · 라이브 `/check` 200(`pieces_per_exam:4`·`pending_count:0`) · RSA `signed.verified=True`·`ledger_seq=20` · `reward_data.json` sha256 `813e8e45…` 무수정 · `data.json`(`password_hash`·`PASSWORD_MIN=4`) 무손상 · 360×800 Playwright **로컬 31/31 · 라이브 31/31 PASS**(축하 모달 `포카 4조각 (1장) · 룰렛 STOP 4번!` → 1/4~4/4 STOP → 완료 4/4 감사 문구 → `awardedQuestions` `_P1.._P4` 4키 · sync PUT(poca) 캡처 · 콘솔 오류 0 · 가로 넘침 0) · 스크린샷 `downloads/hyp-poca4-qa/`.

### 🩹 포카 dupSeq·rev — 교환·업그레이드 차감이 동기화 최댓값으로 되살아나던 버그 방지 (2026-12-21)

- study-lab `poca.js`와 같은 `study_lab_poca_v1` 스키마를 쓰는 함보카(`vocab.js` Poca) · HYP 룰렛(`hyp-roulette.js`) · `sync.js` Core를 study-lab과 동일하게 맞춤.
- `dupSeq`: 카드별 여분 중복 변경 번호 — 완성 카드 중복 적립(+1)·`upgradeSpecial`(−4)·`exchangeDup` 차감(−4)마다 +1. `normalizePoca`·normalize·emptyState가 보존.
- `rev`: 서버 롤백 세대(높은 쪽이 정본) 보존 — `vocab.js` Poca·`hyp-roulette.js` normalizePoca 가 `rev`를 유지.
- `sync.js` `mergePoca`: `dup`는 `dupSeq` 높은 쪽 채택(같으면 최댓값), `rev`가 다르면 높은 쪽 pieces·dup·dupSeq·special·history 가 정본(`awardedQuestions`만 합집합). study-lab Core와 바이트 동일.
- 캐시 버스터 `vocab.js?v=20261221-rollbackrev` · `sync.js?v=20261221-rollbackrev` · `hyp-roulette.js?v=20261221-rollbackrev` (`vocab.css=20261220-swipefix` · `hyp-roulette.css=20261221-smooth` 유지).
- 검증: `study-lab/qa/sync.test.js` 39/39(Core 동일성 포함) · `study-lab/qa/test_poca_v2_logic.py` 126/126(study-lab↔함보카 교차 호환, dupSeq 번호 일치) · 로컬 360×800 HYP `applyCardToPoca` 완성 카드 중복 → `dupSeq 3→4` 확인.

### 🩹 sync.js 다시 풀기·핵심 표시 취소 tombstone 동기화 — study-lab 바이트 동일본 (2026-12-21)

- study-lab `sync.js` 와 **바이트 동일**(`dcb1b46`). 바뀐 내용: `study_lab` 문항별 타임스탬프 LWW(`answerAt`/`hintAt`/`explainAt`/`choiceAt`/`essayAt`/`gradeAt`) + 지문 문단별 `highlightAt`·`memoAt` — 다시 풀기/취소 tombstone 이 옛 서버 값을 되살리지 않는다. 칩 위치는 CSS 변수 `--psync-in-app-bottom`(study-lab 기본 36px · english `vocab.css` `html.in-app` **82px** 유지).
- `listStars`(별표)는 기존 단어별 `{v,t}` tombstone LWW 유지, `activeSession` tombstone 유지.
- 캐시 버스터: `vocab.html` `sync.js?v=20261221-resetsync` · `vocab.css?v=20261221-resetsync` (그 외 기존 버스터 유지). `sync-data`/`data/progress.json` 무수정.
- 검증: 라이브 `https://junhojay0102.github.io/english/` Pages `built dcb1b46` — `vocab.html` 새 버스터 · `sync.js` 바이트 동일 · StudySupport UA 에서 칩 `bottom 82px` · 로드 오류 0. `study-lab/qa/sync.test.js` 47/47(바이트 동일·영어 vocab.css 82px 확인 포함).

### 🔒 어머님 투명 검증 공부 타이머 — 무입력 90초 컷 + 실제 단어 채점 액션 필수 (2026-12-21)

- study-lab `reward.js` 와 같은 `createStrictTimerCore` 코어(양쪽 동일 코드, Node 테스트용 `VocabCore.StrictTimer` 로도 노출)로 함보카 공부 시간 트래킹을 강화했다.
- 무입력 컷 `IDLE_CAP_MS = 90 * 1000` (기존 5분 → 90초). 단어 세션(플래시카드·4지선다·예문 빈칸·받아쓰기·깜빡이·모의시험)이 보이고 무입력 90초 이내일 때 흐르는 시간은 pending 버퍼에만 모으고, 실제 단어 채점이 있을 때만 `total_seconds`·`bucket_seconds` 로 확정한다. 단순 터치·스크롤만으로는 0초도 적립되지 않는다.
- 버퍼 상한 **180초**. 상한 초과 방치 시간과 `visibilitychange hidden`·`pagehide`·90초 유휴 만료 시 미확정 버퍼는 전량 폐기하고 `proof.discarded_seconds`·`discarded_events` 에 기록.
- 실제 풀이 액션 훅: 플래시카드 `flashGrade`, 4지선다·예문 빈칸(4지선다/직접 입력)·받아쓰기 `finishAnswer`, 모의시험 `examNext` 응답 시 `TimeReward.noteStudyAction("vocab", …)` → `vocab_actions` +1. `progresssync:applied` 에서 `TimeReward.reload()` 로 다른 기기와 병합된 시간·proof 를 반영한다.
- `study_lab_time_v1` 하위 호환 선택 필드: `proof = { sci_actions, kor_actions, vocab_actions, discarded_seconds, discarded_events, last_action_at, idle_cap_s:90, version:2 }` — 기존 필드 100% 보존, legacy 데이터(proof 없음)는 0 기본값으로 호환.
- `sync.js` 는 study-lab 과 **바이트 동일**(sha256 `4892ab1f…121f2`): `normalizeProof`·`mergeTime` 각 카운터 `Math.max`, `localIsEmpty`·`timeTickOnly`·`dataNoTimeTicks` proof 반영.
- 캐시 버스터: `vocab.js?v=20261221-stricttimer` · `sync.js?v=20261221-stricttimer` (`vocab.css`·`hyp-roulette` 기존 유지). `sync-data`/`data/progress.json` 무수정.
- 검증: `node qa/sync.test.js` **56/56 PASS**(`VocabCore.StrictTimer` 로 90초 컷·단순 터치 0초·60초 확정·180초 상한 검증 포함) · Playwright 360×800 (`study-lab/qa/qa_stricttimer_360.py`, Playwright Clock · 모의 API 스텁) 로컬 **87/87 PASS** · 라이브 **87/87 PASS**(커밋 `a323f7e`, Pages `built`): 90초 방치 0초·`discarded 90초` / 단순 터치 5회 0초·`discarded 70초` / 60초 고민 후 플래시카드 채점 `+60초`·`vocab_actions=1` / 500초 방치 후 4지선다 응답 `+180초`·`discarded=320초` / 스텁 PUT 에 proof 반영 / 콘솔·페이지 오류 0 · 가로 넘침 0. 스크린샷 `downloads/study-lab-stricttimer-qa/local-english-flash-after-grade-360.png` · `local-english-quiz-after-cap-360.png` 등.

### 🩹 함보카 상단 세그먼트 바 튀어나옴 + 플래시카드 스와이프 씹힘 수정 (2026-12-26, `533d251`)

- 증상①(사용자 제보 "어려움·알음 누르면 자꾸 위에 모의시험 바가 튀어나와"): 플래시카드를 뒤집어 뜻을 보고 아래로 스크롤해 `계획|암기|학습|모의시험` 상단 세그먼트 바(`#nav.nav-hidden`)가 숨은 상태에서 `어려움·알음`(모름·쉬움·스와이프 포함)을 누르면 다음 카드에서 `#nav` 가 다시 튀어나옴.
- 원인①: `flashGrade()` 가 다음 카드 '앞면'으로 `render()` 하며 카드 뒤(뜻·예문)가 접혀 문서 높이가 줄고 → 브라우저가 `scrollY` 를 위로 클램프 → 그 scroll 이벤트(`dy < -8`)를 `onWindowScroll()` 이 "사용자가 위로 스크롤"로 오판해 `setNavCollapsed(false)`. 카드를 접을 때(`flipCard` 뒤→앞)도 동일하게 발생.
- 원인②(추가): 스와이프 드래그 중 카드가 좌우로 `translate3d` 되며 문서 가로 overflow(내부 360→391)가 생겨 모바일 브라우저가 레이아웃 뷰포트를 넓히고 `scrollY` 가 0으로 리셋 → 그 scroll 이벤트(`y <= 40`)로 `#nav` 가 스와이프 중에도 튀어나오고 페이지가 덜컥거림. (인앱 360×750 실측)
- 원인③(추가): 채점 토스트가 1.9초 떠 있는 동안(인앱 `--bottom-clear:108px` 기준 360×750에서 등급 버튼 행과 실제로 겹침) `.toast` 가 `pointer-events` 를 막아 다음 등급 탭을 먹었음.
- 수정(`vocab.js`): `navResetBaseline(ms)` 에 `navLastDocH` 추적 추가 · `flashGrade()` `render()` 직전·직후 `navResetBaseline(NAV_GRADE_GUARD_MS=320)` · `toggleFlashReveal()`(접기) `NAV_FLIP_GUARD_MS=160` · 마지막 카드 완료 시 `revealNav()` · `onWindowScroll()` 에서 문서가 줄어 스크롤이 당겨진(clamp) 프레임(`dy<0 && shrunk>0 && atBottom && -dy<=shrunk+2`)은 '위로 스크롤'로 보지 않고 기준선만 이동.
- 수정(`vocab.css`): `.wrap { overflow-x: clip }`(스와이프 중 가로 overflow → 뷰포트 확장·scrollY 리셋 방지. `clip` 은 스크롤 컨테이너를 만들지 않아 `.lv-bar` sticky 유지) · `.toast { pointer-events: none }`.
- 수정(`vocab.js` 스와이프 — "가끔 제대로 한 번에 안 됨"): 수평 의도 `|dx| >= 10 && |dx| >= |dy|`(1.15 완화) · 초반 몇 px 이 세로로 기울어도 `swipe=null` 로 제스처를 버리지 않고 가로가 우세해지면 활성화 · 짧은 빠른 플릭 인정(`|dx| >= 28 && 최근 120ms 속도 >= 0.35 px/ms`, 전체 120ms 이내 제스처는 down 지점 기준 — Chrome 이 pointermove 를 프레임 단위로 합쳐도 놓치지 않게) · 카드 한가운데 `.fc-exbtn`(예문 보기)에서 시작한 가로 드래그도 스와이프로 인정(가만히 탭하면 기존처럼 버튼 클릭) · up/cancel 유실로 `swipe` 가 남아 이후 스와이프가 전부 죽지 않게 새 주 포인터에서 복구 · 새 포인터 down 시 이전 click 차단 플래그 해제 · `SWIPE_BLOCK_MS=350`.
- 캐시 버스터: `vocab.js?v=20261226-navpin` · `vocab.css?v=20261226-navpin` (`sync.js` 무수정).
- 검증: 로컬 Playwright **96/96 PASS** — 360×800(스와이프 전수 + 홈 스크롤 `#nav` 회귀) · 360×750 in-app(실기기 WebView 내부 높이 상당, 카드 뒤집고 스크롤해 `nav-hidden` → 어려움/알음/모름/쉬움 클릭 후 유지 · 클래스 깜빡임 0 · 카드 접기 클램프 유지 · 실제 위로 스크롤 시 재표시 · 세션 종료/탭 전환 시 재표시 · 마지막 카드(40/40) 완료 → 요약 `#nav` 보임 · 토스트 겹침 중 버튼 탭 통과) · 360×640 web(동일 전수) · 스와이프(느린 드래그 90px 좌/우 · 빠른 플릭 34px 좌/우 · 대각선 80×36 · 초반 세로 기운 스와이프 · 진짜 세로 스크롤은 등급 없음 · 짧고 느린 드래그 스냅백 · 탭 뒤집기 · 좌/우 연속 · touchcancel 후 복구 · 예문 보기 버튼 드래그/탭 · `.swipe-hint` 영역 제외 · stale swipe 복구 · 드래그 중 카드 따라옴·`알음 →` 배지·armed) · 콘솔·페이지 오류 0 · 가로 넘침 0 · 암기 리스트 `.lv-bar` sticky 회귀 PASS. 스크린샷 `downloads/hamboka-navbar-qa/`.


### 🃏 새 포카 조각 팝업 문구 모순 + 2×2 포카 아트 분할 수정 (2026-12-26)

- 제보(스크린샷 · 수빈 R S1 · ENG_STREAK_8 · 3/4 조각): 미완성 3/4 팝업에 `다음 조각까지 1개` 와 `완성 카드에서 여분 중복 조각 +1! 4개 모으면 스페셜 업그레이드 or 교환` 이 함께 떠 모순.
- 원인①(문구): `vocab.js` `awardModalHTML()` 의 미완성 분기(`!justDone && !dupGained`)가 `"다음 조각까지 " + (4 - a.progress) + "개 · 완성 카드에서 여분 중복 조각 +1! 4개 모으면 스페셜 업그레이드 or 교환"` 으로 여분 중복 안내를 미완성 문구에 그대로 이어 붙임. 지급 로직 자체는 정상(`awardPiece()` 의 `wasDone` 분기에서만 dup+1). 완성(justDone) 문구의 `여분 중복 조각 +1!` 도 완성 시 dup 이 지급되지 않아 오해 소지.
- 수정(`vocab.js` `awardModalHTML()`): 미완성 새 조각 → `다음 조각까지 N개 · 4조각 모으면 포카 1장 완성!`(여분 중복 문구 없음) · 완성 → `완성 카드로 도감 등록! 이 카드 조각이 더 나오면 여분 중복 +1 · 4개 모으면 스페셜 업그레이드 or 교환` · 여분 중복 → `dupHint`(1~3개 / 4개 이상 / 이미 스페셜인 카드 구분) 하나로 통일해 sub·banner 에 사용.
- 원인②(2×2 이미지 어긋남): `.aw-art` 가 `grid-template-rows` 없이 `height:156px` 만 있어 행 높이가 내용에 따라 달라졌다 — 🔒 이모지가 있는 행(~82.5px)이 빈 행(~64.5px)보다 높아, 각 칸이 제 칸 크기 기준 `background-size:200% 200%` 로 그려지며 위/아래 조각 배율이 ~28% 달라져 이음매(니트 경계선)가 어긋났다. + 원본 560×880(비율 0.636)을 112×156(안쪽 106×150 = 0.707)에 넣어 가로로 ~10% 늘어나 있었고, 3px 파란 gap·8px 둥근 모서리가 얼굴 한가운데를 갈라 놓았다.
- 수정(`vocab.css`): `.aw-art` 에 `grid-template-rows: 1fr 1fr` · `gap: 0` · `width: 102px`(안쪽 96×150 = 0.640 ≈ 0.636) · `position: relative; overflow: hidden` · 원본 이미지를 아트 전체에 1장(`background-image: var(--poca-img), linear-gradient(...)`, `background-origin/clip: content-box`)으로 깔고 `.aw-cell.open { background: transparent }` — 열린 조각은 이어 붙어 얼굴이 갈라지지 않고, 잠긴 칸만 불투명 타일. `.aw-cell.q0~q3` background-position 규칙 제거. (덤: `.aw-art` 가 positioned 가 아니어서 `.aw-holo`·`.aw-special-badge`·`.aw-art.special::after` 가 모달 전체 기준으로 그려지던 것도 이제 아트 안에 정상 표시.)
- 원본 이미지: `assets/poca/soobin.webp`(560×880) 자체에 하단 중앙 `biasroom.com` 워터마크가 들어 있음(스크린샷의 `biasro` 는 그 워터마크가 분할 경계에 잘린 부분). 이미지 자체는 교체하지 않음 — 시즌 1 수빈.
- 캐시 버스터: `vocab.js?v=20261226-pocafix` · `vocab.css?v=20261226-pocafix`.
- 검증: `work/pocafix-qa/qa.py` 로컬·라이브 360×800 각 **106/106 PASS** — 1/4·2/4·3/4·4/4 완성·여분 중복(+1, 총 4개)·스페셜 여분 중복 팝업 문구/배너, 칸 4개 동일 크기(73.5×46.5), 아트 비율 0.640, 연속 이미지, 가로 넘침 0 · study-lab `poca.js` 팝업 문구 5케이스. 스크린샷 `downloads/pocafix-qa/`.
