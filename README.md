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
- 데이터 브랜치 `sync-data` 는 `study-lab` 저장소의 진행 데이터 전용 브랜치다(Pages 배포 `gh-pages` 와 분리 — sync 커밋이 Pages 빌드를 취소하지 않는다).
- 병합: 포카 조각 합집합·최대값, 공부 시간 최대값 + 높은 `reset_seq` 우선, FSRS 카드는 `last`가 최신인 쪽 우선, 📖 별표(`listStars`)는 단어별 `{v:1|0, t}` 중 `t`가 최신인 쪽 우선(해제도 tombstone)이고 `vocab.resetAt`·`listStars.resetAt` 이하의 별표는 버림 — `resetProgress`(학습 기록 초기화) 후 다른 기기에서 별표가 부활하지 않음
- 화면 오른쪽 위(또는 푸터) `☁` 상태 칩을 누르면 토큰을 넣거나 지울 수 있습니다. 토큰은 어디에도 기록·전송되지 않고 이 브라우저 localStorage에만 저장됩니다.

## 테스트

```bash
node qa/sync.test.js   # (study-lab 저장소) 병합 로직 단위 테스트 — 별표 listStars 병합·resetAt 포함
python3 qa/qa_stars_sync.py   # (study-lab 저장소) 두 기기 별표 동기화 브라우저 QA
```

### 🩹 공부 타이머 틱 분리 — `⏳ 저장 중` 붙박이 해결 (2026-12-20)

- 증상: 함보카 공부 중 배지가 계속 **`⏳ 저장 중`** 에 멈춰 있었음("지금 계속 저장 중").
- 원인: 1초 폴링이 `sync.js` 스냅샷과 `study_lab_time_v1`(매 틱 `total_seconds`·`bucket_seconds`·`last_active`·`updated_at` 갱신)을 비교해 매번 `schedulePush()` → `setStatus("saving")` + 1.5초 디바운스 리셋을 반복 → PUT 이 나가지 못하고 배지가 저장 중에 붙박임(`sync-data` 커밋이 2초 간격으로 쌓임).
- 수정(`sync.js`): 타이머 틱만 다른 변경은 `⏳ 저장 중` 없이 45초 주기 플래시(`timeFlushMs: 45000`, 이미 도는 타이머는 리셋 안 함)로 조용히 푸시. `reset_seq`/`spent_seq`·다른 키 변경은 기존처럼 즉시 `⏳ 저장 중` → 1.5초 디바운스 PUT. `pull()` 시간 틱 차이뿐이면 배지 유지, `visibilitychange` hidden·`pagehide` 시 `dirty || timeDirty` 면 즉시 `pushNow()`, `pushNow()` 성공 시 `dirty=false`·`timeDirty=false`(PUT 도중 중요 변경만 재예약), `getStatus()` 에 `dirty`·`timeDirty` 추가. 캐시 버스터 `sync.js?v=20261220-timefix`.
- 검증: 360×800 로컬/라이브(API 모의 200) — 틱 8회 배지 `☁ 동기화됨` 유지·PUT 0회 · 45초 플러시 첫 틱 +45.9초 · 중요 변경(별표) ⏳→PUT 1회→☁ · reset_seq 증가 1.9초 PUT · pull 시간 틱 차이 PUT 0회 · hidden/pagehide 즉시 푸시 · 콘솔 오류 0. 스크린샷 `downloads/sync-timefix-qa/`.
