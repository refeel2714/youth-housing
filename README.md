# youth-housing

청년 임대주택 공고 일정 + 자격 판정 서비스 (웹 먼저, 같은 코드로 토스 미니앱 빌드).

## 구조

| 경로 | 내용 |
| --- | --- |
| `apps/web` | Vite + React SPA. `VITE_TARGET=web\|toss` 로 `src/platform` 구현 교체 |
| `apps/api` | Hono 서버(조회·인증·알림·검수 화면, 웹 정적 파일 서빙) |
| `apps/collector` | 공고 수집·LLM 파싱 배치 |
| `packages/eligibility` | 자격 판정 순수 함수. 브라우저·서버 공용, 외부 의존성 없음 |
| `packages/schema` | DB enum과 같은 상수, zod 스키마, 타입 |
| `packages/subway` | 수도권 전철 역·구간(OpenStreetMap)과 최소 이동 시간 계산. 브라우저·서버 공용 |
| `packages/db` | postgres.js 연결(api·collector 전용, web import 금지) |
| `supabase/` | 마이그레이션(적용된 파일은 수정 금지, 새 파일로만 변경)과 시드 |

## 개발

```sh
pnpm install
pnpm test            # 판정 경계값 테스트
pnpm typecheck
pnpm dev:api         # :8080
pnpm dev:web         # :5173, /api 는 :8080 으로 프록시
pnpm --filter @yh/web build:toss   # 토스 미니앱용 빌드(dist-toss)
```

DB: `supabase link` 후 `supabase db push`, 시드는 처음 한 번 `psql "$DIRECT_URL" -f supabase/seed.sql`.
환경변수는 `.env.example` 참고. 저장소 루트에 `.env`를 두면 `dev:api`·수집기 스크립트(`--env-file-if-exists`)와 웹(`envDir`)이 자동으로 읽는다.

## 화면·공개 API

| 경로 | 내용 |
| --- | --- |
| `GET /api/calendar?month=YYYY-MM&regions=&types=` | 그 달(KST)에 걸친 일정. 여러 날 일정은 걸친 달마다 나온다 |
| `GET /api/notices?status=open,upcoming&regions=&types=&ids=&q=&limit=&cursor=` | 접수 중(마감 임박순) → 예정(시작 빠른순) → 마감. `ids`는 관심 공고(최대 100개) |
| `GET /api/notices/:id` | 일정·공급 세대·자격 규칙·소득 기준표 |
| `GET /api/complexes/:id` | 단지 정보 + 화면에 나오는 이 단지 공고(최근 게시 순). 보이는 공고가 없으면 404 |
| `GET /api/regions` | 지역 목록 |
| `POST /api/feeds` | 캘린더 구독 만들기 `{ noticeIds, regionCodes, complexIds, alarmDays }` → `{ token, key, url }` (같은 IP 한 시간 20번) |
| `PUT·DELETE /api/feeds/:token` | `Authorization: Bearer <key>`로 목록 갈아 끼우기·구독 끊기 |
| `GET /ics/:token.ics` | 캘린더 앱이 받아 가는 iCalendar |

- 화면에 나오는 공고: 검수 완료(`verified`) + 미검수라도 접수 시작·마감 일정이 뽑힌 공고(자동 공개, 앱에 "자동 수집" 표시). 반려(앱에서 내림)는 안 나온다.
  - `AUTO_PUBLISH=all`(기본) | `api`(LH 등 API 소스만 자동 공개) | `off`(검수 완료만)
  - 미검수 공고의 자격 규칙은 `verified=false`라 30초 진단에서 "원문 확인 필요"로만 나온다.
  - `PUBLIC_SHOW_UNVERIFIED=1`은 반려 말고 전부 보여 준다(로컬 확인용, 운영 금지).
- 공고 상태(접수 예정·중·마감)는 저장된 값 대신 접수 시작·마감 일정으로 요청 시각에 다시 계산한다.
- 예시 공고로 화면 보기: `psql "$DATABASE_URL" -f supabase/dev-fixtures.sql` (실행한 날 기준 상대 날짜, 제목이 `[예시]`, 다시 넣으면 갈아 끼움).
- 웹 번들은 zod 가 딸려 오지 않도록 `@yh/schema/constants`만 import 한다.
- API DB 테스트: `TEST_DATABASE_URL=... pnpm --filter @yh/api test`

## 지하철 20분 추천

자격 진단(`/diagnose`)의 '자주 가는 곳(선택)'에 집·직장·선호 위치를 지하철역으로 넣으면, 그 역에서 지하철로 20분 안에 닿는 주택 공고에 '추천 · 직장 12분' 표시를 붙인다(목록·달력·진단 결과). 공고 상세에는 장소별 걸리는 시간이 나온다.

- 역은 진단 조건과 함께 기기 저장소(`yh.profile.v1`의 `places`)에만 둔다. 서버로 보내지 않는다.
- 주택 쪽 역: `/api/eligibility`가 공고마다 `stations`를 준다. 단지의 가까운 역(`complexes.nearest_station`) → 단지 이름 → 공고 제목에서 'OO역'을 찾는다. 서울 역세권 청년주택은 대부분 잡히고, 역 이름이 없는 LH 단지는 아직 못 잡는다(주소 → 좌표 변환이 붙으면 `stations[].lat/lon`으로 가까운 역을 고를 수 있다).
- 시간은 어림값: 역 사이 직선거리로 구간 시간(정차 0.6분 + 1km당 1.3분, GTX 1km당 0.6분), 갈아타기 5분, 기다리는 시간 제외. 2호선 한 바퀴가 실제와 몇 분 차이.
- 데이터: `packages/subway/data/subway.json`(© OpenStreetMap contributors, ODbL). 새로 만들려면 `packages/subway/src/build.ts`의 `OVERPASS_QUERY`를 Overpass에서 실행해 JSON으로 받은 뒤 `pnpm --filter @yh/subway build-data <받은 파일>`.

## 관심·캘린더 구독 (`/watch`)

로그인 없이 쓴다. 관심 공고·관심 지역·알림 설정은 기기 저장소(`yh.watch.v1`, `apps/web/src/watch/store.ts`)에 있다.

- "내 캘린더에 추가하기"를 누르면 그 목록으로 `calendar_feeds` 행을 만든다. `token`은 구독 주소용, `key`는 수정용으로 기기에만 남고 서버엔 해시만 있다. 이후 관심 목록이 바뀌면 기기가 `PUT`으로 갈아 끼운다(오프라인이면 다음에 열 때 다시 올림, 404면 구독을 지운 것으로 본다).
- 구독 내용: 관심 공고는 모든 일정, 관심 지역(시도·시군구) 공고는 접수 시작·마감, 관심 단지(`/complexes/:id`의 ☆)는 그 단지 공고의 공고일·접수 시작·마감(추가모집이 새로 나면 저절로 들어감, 마이그레이션 `20261130030000_feed_complexes.sql`). 화면에 보이는 공고만, 취소 제외, 끝난 지 60일 안 된 일정 ~ 1년 뒤. 캘린더 앱에 6시간마다 새로 받기를 권한다.
- 알림: 접수 시작·마감·서류 제출·계약에 VALARM(종일 일정은 며칠 전 오전 9시). 애플 캘린더는 따르고, 구글 캘린더는 구독 캘린더 알림을 무시한다.
- 구독 주소 앞부분은 `PUBLIC_BASE_URL`(없으면 요청 주소), 일정 설명의 상세 링크는 `APP_ORIGIN`.
- 로그인이 붙으면: `calendar_feeds.user_id`로 기기 구독을 계정에 연결하고, 기기 관심 목록을 `watches`로 옮긴다. 이메일 알림 대상 선정은 `apps/api/src/feeds/store.ts`의 같은 선택 기준(`REGION_KINDS`, `ALARM_KINDS`)을 쓴다.

## 로그인 (웹, 카카오)

- 계정에는 카카오 회원번호·닉네임·이메일(동의한 경우)과 **관심 목록만** 저장합니다. 진단 조건은 로그인해도 기기에만 둡니다.
- `GET /api/auth/kakao` → 카카오 동의 → `/api/auth/kakao/callback` → 세션 쿠키 `yh_sid`(30일, DB 에는 sha256 만) → `/settings?login=ok`.
- `GET /api/me`(로그인 여부·계정 관심 목록), `PUT /api/me/watches`(목록 통째로), `DELETE /api/me`(탈퇴), `POST /api/auth/logout`. 변경 요청은 Origin 이 이 서버·`APP_ORIGIN`·`TOSS_APP_ORIGIN` 일 때만 받습니다.
- 웹은 기기 목록이 기준입니다. 로그인하면 계정 목록을 기기에 더하고(지우지 않음) 합친 목록을 올리며, 이후 바뀔 때마다 올립니다(`src/account/store.ts`).
- 켜는 법: [카카오 개발자](https://developers.kakao.com)에서 앱 → 카카오 로그인 켜기 → Redirect URI `https://<도메인>/api/auth/kakao/callback` 등록 → 보안에서 Client Secret 발급·사용 → 동의항목(닉네임, 이메일은 선택). `KAKAO_REST_API_KEY`·`KAKAO_CLIENT_SECRET`·`KAKAO_REDIRECT_URI` 를 넣으면 설정 화면에 버튼이 생깁니다. 비어 있으면 버튼이 숨겨집니다.

## 검수 화면 (`/admin`)

API 서버가 그리는 HTML 화면(토스 빌드에 들어가지 않음). `ADMIN_PASSWORD`(8자 이상)와 `SESSION_SECRET`(16자 이상)을 넣어야 켜진다.
로컬: `pnpm dev:api` 후 http://localhost:8080/admin

- 로그인: 이름(검수자 표기) + 관리자 비밀번호. 세션은 서명 쿠키 12시간, 로그인 실패는 IP당 15분 10번.
- 목록 탭: 미검수(`pending`·`llm_parsed`, 접수 빠른 순, 앱 노출 여부 표시) / 다시 확인(검수 뒤 원문 본문이 바뀜) / 검수 완료 / 내린 공고. 행마다 "앱에서 내리기"(반려 처리, 다음 수집 때 다시 안 올라옴)·"되살리기".
- 공고 화면: 왼쪽 수집 원문(날짜·금액·나이·비율 표시), 오른쪽 기본 정보·지역·일정·자격 조건 입력.
  - 일정은 한국시간, 시각을 비우면 종일. 같은 종류는 시작 순으로 1차·2차가 매겨지고 `(kind, seq)`로 upsert 해 id 를 유지한다.
  - 자격 조건: 금액은 만원, 소득 비율은 `100` 또는 `1:120, 2:110, 3-8:100`. 비운 칸은 "조건 없음"으로 판정된다.
  - 지역은 구까지 고르면 시도·상위 시 코드가 자동으로 붙는다.
- 버튼: 저장(미검수 유지) / 검수 완료로 저장(규칙도 확인됨으로, 진단 판정이 정확해짐) / 앱에서 내리기. 검수 완료 공고는 "저장" 또는 "미검수로 되돌리기".
- 승인할 때 검수자가 본 본문 해시를 `verified_content_hash`에 남긴다. 그 뒤 수집기가 본문 변경을 넣으면 "다시 확인" 탭에 뜬다.

## 소득 기준표

`supabase/seed.sql`의 `income_standards`: 2026년 기준중위소득(median, year=2026), 2025년도 도시근로자 가구원수별 월평균소득(urban_worker, year=2025, 2026년 공고에 적용). 금액은 100% 기준이고, 공고의 1·2인 가산(1인 120% 등)은 자격 조건의 비율로 넣는다.

## 수집기

```sh
pnpm --filter @yh/collector collect:dry   # DB 없이 수집 결과만 출력(지역 코드는 seed.sql에서 읽음)
pnpm --filter @yh/collector start         # DATABASE_URL 에 적재, sources.last_* 갱신
```

- 소스: `LH_API`(LH 분양임대공고 API, 서울·경기·인천 임대 중 청년 관련 유형), `SEOUL_HOUSING`(서울주거포털 청년안심주택 모집공고).
- 공고는 `(source_id, external_id)`로 upsert. 새 공고·본문이 바뀐 미검수 공고는 `parse_status='pending'`으로 검수 대기열에 들어가고, 본문의 "■ 라벨 : 날짜" 줄에서 뽑은 일정이 `schedules`에 들어간다. 검수 완료 공고는 상태와 본문만 갱신하고 일정은 건드리지 않는다(본문 해시가 승인 때와 다르면 검수 화면 "다시 확인"). 미검수 공고도 본문이 그대로면 상태만 바꿔 검수 화면 임시 저장을 덮지 않는다.
- 단지: LH 는 상세 응답 `dsSbd`(단지명·주소·세대수·면적·입주 예정), 서울주거포털은 민간 공고 제목("OO역 단지명")과 본문 "주택위치" 줄로 `complexes`를 (지역, 비교용 이름)으로 upsert 하고 `notice_complexes`로 잇는다. 서울은 최초 모집공고 찾기와 같은 `complexKey`라 회차가 달라도 한 단지로 묶인다. 공공임대(여러 단지 일괄) 공고는 단지를 만들지 않는다. 단지 연결은 검수 완료 공고도 수집 때마다 맞춘다(마이그레이션 `20261130020000_notice_complexes.sql` 필요).
- 국내 공공 사이트는 해외 IP를 막을 수 있으므로 수집기는 국내에서 도는 곳(PC 등)에서 실행해도 된다.
- DB 통합 테스트: 마이그레이션·시드를 넣은 DB를 `TEST_DATABASE_URL`로 주면 `test/*.db.test.ts`가 돈다.

## 본문 자동 정리(Claude)

```sh
pnpm --filter @yh/collector parse                    # 정리 안 된 미검수 공고(기본 30건)
pnpm --filter @yh/collector parse -- --id <공고 uuid>  # 그 공고만 다시 정리
pnpm --filter @yh/collector parse -- --title 천호한강     # 제목에 그 말이 든 미검수 공고만 다시 정리
pnpm --filter @yh/collector parse -- --dry-run         # DB 에 쓰지 않고 결과만 출력(API 는 호출)
```

- `ANTHROPIC_API_KEY`가 있으면 수집(`start`)이 끝난 뒤 자동으로 돈다(`PARSE_AFTER_COLLECT=0`이면 안 돎). 모델은 `PARSE_MODEL`(기본 `claude-sonnet-5-5`), 생각 깊이는 `PARSE_EFFORT`(`low`·`medium`·`high`, 기본 `medium`), 한 번에 `PARSE_MAX_PER_RUN`건. 고정 시스템 프롬프트는 프롬프트 캐시로 재사용한다(5분 안에 이어지는 공고는 그 부분을 10% 값에 읽음).
- 대상: 미검수(`pending`·`llm_parsed`) 공고 중 지금 본문으로 정리되지 않은 것. 파서는 `parsed_hash`에 `<content_hash>@<REPARSE_VERSION>`을, 관리자 저장은 `<content_hash>`를 남긴다. 프롬프트를 고칠 때 올리는 `PROMPT_VERSION`은 기록용이라 이것만 올려서는 다시 정리하지 않는다(새로 들어오거나 바뀐 공고부터 새 프롬프트로). 이미 정리한 공고를 전부 다시 정리해야 할 때만 `REPARSE_VERSION`을 올린다(미검수 공고 전체가 다시 API 를 타므로 비용이 크다). 몇 건만이면 `--id`·`--title`. 같은 입력(본문·첨부·프롬프트·모델)의 이전 결과(`notice_parses.input_hash`)가 있으면 재사용한다.
- 첨부: 본문 끝 "첨부파일:" 목록에서 모집공고문 PDF를 최대 2개(각 12MB 이하, 서식·신청서·HWP 제외) 내려받아 Claude에 문서로 같이 보낸다(`parse/attachments.ts`). 자격·소득·자산 표가 첨부에만 있는 서울 공고용. 내려받기 실패나 API가 PDF를 못 읽으면 본문만으로 정리하고 경고를 남긴다. 끄려면 `PARSE_ATTACHMENTS=0`.
- 첨부 줄여 보내기(`parse/trim.ts`): PDF를 그대로 보내면 쪽마다 글자와 쪽 이미지가 같이 들어가 30쪽 공고문 하나가 약 10만 토큰이다. 그래서 쪽마다 글자를 뽑아 자격·소득·자산·일정 낱말 점수가 넘는 쪽(과 첫 쪽)의 글자만 텍스트 문서로 보낸다(보통 절반 정도 쪽, 토큰은 약 3분의 1). 글자를 못 뽑는 스캔본은 원본 PDF를 보낸다. 몇 쪽을 보냈는지는 `notice_parses.output.trimmed`에 남는다. 원본 PDF로 보내려면 `PARSE_TRIM=0`.
- 서울 추가모집: 추가모집 공고문은 자격을 "최초 모집공고와 같음"으로 생략하는 일이 많아, 서울주거포털 목록을 한 번 훑어(실행당 한 번, `SEOUL_ORIGIN_MAX_PAGES` 쪽까지, 기본 80) 같은 단지의 최초 모집공고를 찾고 그 모집공고문 PDF를 "최초 모집공고: " 이름으로 함께 보낸다(`sources/seoul-origin.ts`). 일정은 최초 공고에서 가져오지 않는다. 찾은 공고는 검수 화면 경고 목록에 적힌다. 합계 20MB를 넘는 PDF는 뺀다. 끄려면 `PARSE_ORIGIN=0`.
- 결과: 자격 규칙을 통째로 바꾸고 `verified=false`로 둔다. 일정은 수집기가 뽑은 것을 믿고 그 공고에 없는 종류만 더한다(서울 공고처럼 일정이 본문에만 있으면 이걸로 자동 공개 조건이 채워진다). 공고는 `llm_parsed`가 된다.
- 판정: 자동 정리 규칙도 검수 규칙과 같은 기준으로 지원 가능/어려움을 낸다. 앱은 "공고 본문에서 자동 정리한 조건"이라고 같이 보여 준다.
- 검수 화면에서 저장하면 `parsed_hash`에 그 본문 해시가 남아, 본문이 바뀌기 전까지 자동 정리가 고친 조건을 덮지 않는다. "다시 자동 정리" 버튼은 `parsed_hash`를 비워 다음 실행 때 다시 정리한다.
- 값 검사(`parse/convert.ts`): 날짜 형식, 나이 10~80, 금액이 만원 단위로 잘못 옮겨진 경우, 거주 요건 지역을 코드로 못 바꾼 규칙, 불완전한 소득 기준은 버리고 경고를 `notice_parses.output.warnings`에 남긴다(검수 화면 "자동 정리 결과").

## 배포 (Fly.io)

API 서버 이미지 하나가 웹 화면(`apps/web/dist`)까지 같이 내려줍니다. 웹과 API 가 같은 출처라 `VITE_API_BASE` 는 비워 둡니다.

처음 한 번:

```sh
fly auth login
fly launch --no-deploy --copy-config --name <앱이름> --region nrt   # fly.toml 의 app 이름이 바뀜
fly secrets set DATABASE_URL=... SESSION_SECRET=... ADMIN_PASSWORD=... APP_ORIGIN=https://<도메인> PUBLIC_BASE_URL=https://<도메인>
fly deploy
```

- DB 마이그레이션은 배포와 따로, 사람이 확인한 뒤 Supabase 에 적용합니다(`supabase db push` 또는 SQL Editor).
- GitHub 저장소 시크릿에 `FLY_API_TOKEN`(`fly tokens create deploy`)을 넣으면 main 머지 때 CI 통과 후 자동 배포됩니다. 없으면 배포 단계만 건너뜁니다.
- CI 는 PR 마다 Postgres 16 에 마이그레이션·시드를 적용하고 타입 체크, 전체 테스트(DB 테스트 포함), 웹·토스 빌드, Docker 이미지 빌드·기동을 확인합니다.

수집기는 같은 이미지를 예약 머신으로 돌립니다. 국내 공공 사이트가 Fly 도쿄 IP 를 막는지 먼저 한 번 확인하세요.

```sh
# 이미지 주소는 `fly image show` 로 확인(registry.fly.io/<앱이름>:deployment-...)
IMAGE=registry.fly.io/<앱이름>:<태그>
# 한 번 시험 실행(로그로 LH·서울주거포털 응답 확인)
fly machine run "$IMAGE" --region nrt --rm -e COLLECT_SOURCES=LH_API,SEOUL_HOUSING \
  sh -c 'cd apps/collector && exec node_modules/.bin/tsx src/run.ts'
# 문제없으면 매일 실행
fly machine run "$IMAGE" --region nrt --schedule daily \
  sh -c 'cd apps/collector && exec node_modules/.bin/tsx src/run.ts'
```

수집기 머신도 `DATABASE_URL`, `LH_API_KEY`, `ANTHROPIC_API_KEY` 가 필요합니다(`fly secrets` 는 앱 머신에 함께 들어감). 막히면 PC 작업 스케줄러나 국내 클라우드에서 `pnpm --filter @yh/collector start` 를 돌리면 됩니다.

