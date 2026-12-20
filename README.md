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
| `omr_vocab_v1` | 함보카 앱 상태 `{v, examDate, selected[], cards{id:{state,S,D,reps,lapses,last,due}}, customSets[], poca:{streak}, pref, stats}` |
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
- 병합: 포카 조각 합집합·최대값, 공부 시간 최대값 + 높은 `reset_seq` 우선, FSRS 카드는 `last`가 최신인 쪽 우선, 📖 별표(`listStars`)는 단어별 `{v:1|0, t}` 중 `t`가 최신인 쪽 우선(해제도 tombstone)이고 `vocab.resetAt`·`listStars.resetAt` 이하의 별표는 버림 — `resetProgress`(학습 기록 초기화) 후 다른 기기에서 별표가 부활하지 않음
- 화면 오른쪽 위(또는 푸터) `☁` 상태 칩을 누르면 토큰을 넣거나 지울 수 있습니다. 토큰은 어디에도 기록·전송되지 않고 이 브라우저 localStorage에만 저장됩니다.

## 테스트

```bash
node qa/sync.test.js   # (study-lab 저장소) 병합 로직 단위 테스트 — 별표 listStars 병합·resetAt 포함
python3 qa/qa_stars_sync.py   # (study-lab 저장소) 두 기기 별표 동기화 브라우저 QA
```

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
