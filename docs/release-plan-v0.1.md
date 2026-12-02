# B-LOCK 서비스 v0.1 제출 계획

기준일은 2026-12-01, 제출일은 12-06이다. 발표 후보일은 12-07과 12-14다. [제품 기획서 v0.2](product-master-plan.md)는 장기 방향, [Block 생성 Spec](../specs/001-block-create.md)은 MVP 1의 완료 조건이다. 이 문서는 제출 범위와 실제 검증 결과를 관리한다. [UX/UI 설계](ux-ui-design-spec.md)는 최종 화면 방향이며 12-06 최소 성공 기준은 아래와 같다.

## 최소 성공 기준

테스트 계정으로 사람·장소·메뉴·금액을 포함한 Block 하나를 기록한다. 배포 주소에서 다시 로그인해 Timeline, People, Places, Finance에서 같은 원본을 확인한다. 다른 계정에는 그 기록이나 합계가 보이지 않아야 한다.

| 기능 | 상태 | 완료를 확인할 증거 |
| --- | --- | --- |
| Express 서버와 Vite 개발 프록시 | 검증 완료 | 12-01 개발 화면 버튼으로 정상 JSON → Express 중지 후 HTTP 502 → 빌드한 서버 재시작 후 정상 JSON 확인 |
| Block 입력과 기본 Timeline (P0) | 검증 완료 | 사용자가 실제 계정으로 화면 저장·조회를 확인. 합성 응답에서 페이지 조회와 한국 시간 기준 자정·추정 처리 확인 |
| 선택 정보와 서버 검증 (P0) | 구현 중 | API 입력 검증과 금액 미입력·0원 구분 확인. 선택 정보 입력 UI 대기 |
| Supabase Auth 및 Express 사용자 인증 (P0) | 검증 완료 | 합성 사용자 A/B 및 미인증 API 검증 통과. 사용자가 실제 두 계정의 브라우저 검증 완료 |
| Block DB 스키마·RLS (P0) | 검증 완료 | 로컬 PostgreSQL 검사 통과. 사용자가 Supabase Dashboard 적용 및 두 계정의 RLS SQL 검증 완료 |
| Express Block 소유권 검사 (P0) | 검증 완료 | 사용자가 실제 계정 A·B의 기록 격리와 직접 API의 미인증 401, 잘못된 입력·소유권 위조 400을 확인 |
| Block 생성·재조회 및 DB 보존 (P0) | 검증 완료 | 사용자가 실제 Supabase 저장·조회와 새로고침·재로그인·Express 재시작 후 보존을 확인 |
| People | 미착수 | 본인 기록을 사람별로 열어 함께한 날짜와 장소 확인 |
| Places | 미착수 | 장소별 원본 활동과 관련 사람·메뉴·지출 확인. Block 수와 방문 횟수 구분 |
| Finance | 미착수 | 기간과 장소별로 기록된 지출 확인. 자정을 넘겨도 같은 지출은 한 번만 합산 |
| Vercel·Render 배포 및 제출 검증 (P0) | 구현 중 | 사용자가 GitHub 첫 Push, Render 배포 및 health 응답을 확인. Vercel rewrite 작성과 로컬 빌드 완료. Vercel 배포 및 배포 주소 검증 대기 |

## 추가 구현 목표

전체 생활 영역 구현을 목표로 한다. 아래는 진척에 따라 사용자와 범위를 정하고 기능별 Spec을 승인한 후 착수한다.

| 기능 | 상태 | 선행 조건 및 첫 단위 |
| --- | --- | --- |
| 카테고리 | 미착수 | P0 저장 흐름을 설계할 때 기존 기록 호환을 먼저 검토한다. 선택·보존·재조회를 우선 검토한 후 Timeline 색상, 시간 통계, Health, 동적 입력으로 확장한다. |
| Home·Search·Insight | 미착수 | 보호된 Block 조회를 재사용해 하루 Timeline과 검색부터 연결. 겹치는 경과 시간과 활동별 시간을 구분한다. |
| Health | 미착수 | 수면·운동·휴식을 식별한 기록을 조회하고 추정·미기록 및 낮잠의 이중 합산을 구분한다. |
| Blog·Starred Days | 미착수 | 원본 메모를 날짜순으로 읽는다. 독립 글과 별표는 따로 저장·재조회한다. |
| Collections | 미착수 | Collection 생성, 기존 Block 연결, 일지 재조회부터 검증한다. 그룹과 독립 문서는 후속 단위다. |
| Reading | 미착수 | 책 등록과 독서 Block 연결, 책별 기록·노트 조회. 독립 서평은 별도 저장한다. |
| Travel | 미착수 | 여행 생성과 Block 연결 후 장소·소비를 다시 읽는다. |
| Block 편집 및 Timeline 개선 | 미착수 | 수정·삭제 권한과 연결 화면 갱신. 우측 입력 패널, 동적 입력, 장소 열과 세로 시간축, 주·월 보기는 작은 단위로 진행한다. |
| Planner·Focus | 미착수 | 계획과 실제를 구분한 후 사용자 확인에 의한 전환, 집중 측정 종료 후 Block 연결을 검토한다. |
| 위젯 편집·추가 모바일 UX | 미착수 | 핵심 기록 흐름이 작동한 뒤 선택·배치 및 빠른 입력을 검토한다. |
| 외부 연동·Recovery·AI·고급 Habits·고급 지도·반복 알림 | 보류 | [백로그](backlog.md)와 제품 기획을 따른다. |

## 일정과 축소 기준

| 날짜 | 목표 | 다음 단계로 넘어가는 기준 |
| --- | --- | --- |
| 12-01 | 로컬 서버 연결 확인, 인증 단계 준비 | 개발 프록시의 성공·실패·재시작 복구를 확인하고 다음 인증 설계 쟁점을 정리한다. |
| 12-02 | 테스트 계정 인증, 본인 기록 저장의 첫 단위 | Express가 사용자를 확인하고 타인·미인증 요청을 차단한다. |
| 12-03 | 폼·Timeline을 실제 저장 경로에 연결 | 선택 입력, 시간 경계, 오류 처리와 재조회 통과. 지연 시 추가 기능 착수를 미룬다. |
| 12-04 | P0 첫 배포 및 보호 검증, 생활 영역 공통 조회 | 배포 주소에서 생성→재로그인→조회와 계정 분리를 확인한다. 접근 보호 미완성이면 공개 배포를 미룬다. |
| 12-05 | People·Places·Finance를 같은 원본에 연결 | 세 화면의 날짜·사람·금액 대조. 지연 시 추가 기능부터 줄이고 최소 기준 미달은 명시한다. 오후부터 회귀 검사를 우선한다. |
| 12-06 | 최종 검증 및 제출 | 테스트 계정으로 발표 흐름, 실패·빈 상태, 권한, 작은 화면, 타입·린트·빌드 및 제출 URL 확인 |

진행 상태는 미착수, 설계 중, 구현 중, 구현 완료, 검증 완료, 보류로 기록한다. 검증 완료로 바꿀 때는 실제 확인한 환경과 결과를 함께 남긴다. 새 기능은 목적과 데이터 흐름 확인 → 필요한 화면·Spec 검토 → 사용자 승인 → 작은 구현 → 검증·문서 갱신 순서로 진행한다.

## 12-01 구현 및 검증 기록

Node.js 24.21.0, npm 11.19.0에서 확인했다. 백엔드는 실행 패키지 Express 5.3.0과 개발 패키지 TypeScript 6.0.3, @types/express 5.0.6, @types/node 24.19.4를 사용한다. 단일 조회 경로여서 서버 파일 하나로 시작했다. 개발할 때는 Node가 TS 소스를 직접 실행하고, 빌드 시에는 TypeScript가 JavaScript를 생성한다. 프론트에서는 기존 React와 Vite, 브라우저 기본 fetch를 사용한다.

| 변경 파일 | 역할 |
| --- | --- |
| [backend/src/server.ts](../backend/src/server.ts) | 로컬 서버를 열고 GET /api/health에 JSON으로 응답 |
| [backend/package.json](../backend/package.json), [잠금 파일](../backend/package-lock.json) | 개발·검사·빌드·시작 명령 및 설치 버전 |
| [backend/tsconfig.json](../backend/tsconfig.json), [backend/.gitignore](../backend/.gitignore) | 서버 타입 검사·빌드 설정, 설치·빌드 결과 및 로컬 환경 파일 제외 규칙 |
| [frontend/vite.config.ts](../frontend/vite.config.ts) | 개발 중 /api 요청을 Express로 전달 |
| [ServerHealthCheck.tsx](../frontend/src/ServerHealthCheck.tsx) | 버튼 클릭으로 조회하고 대기·JSON·실패 상태 표시 |
| [App.tsx](../frontend/src/App.tsx), [App.css](../frontend/src/App.css) | 기존 폼 바깥에 개발 전용 확인 버튼 배치 |
| [frontend/README.md](../frontend/README.md), 이 제출 계획 | 두 서버 실행 방법, 제출 기준, 기능 상태 및 검증 결과 |

1. 양쪽 타입 검사와 빌드, 프론트 ESLint를 실행해 모두 통과했다.
2. 프론트 개발 화면에서 연결 확인을 눌러 JSON을 읽었다. Vite를 계속 켜 두고 Express만 중지하자 같은 버튼에서 HTTP 502와 재시도 안내가 표시됐다.
3. 빈 Block 제출은 기존 검증이 막았다. 서버 중지 중 연습용 카페를 장소로 입력해 시작만 추정인 Block을 추가하자 Timeline에 1개와 ‘약 10:00–11:00’이 표시됐다.
4. 백엔드 빌드 결과를 npm start로 실행하고 같은 탭에서 다시 확인했다. 입력값과 Block 1개가 유지되고 JSON 응답이 복구됐다. 프론트 주소의 /api/health에서도 HTTP 200, application/json, {"status":"ok"}를 확인했다.

## 12-01 인증 구현 및 검증 기록

- React의 [AuthGate](../frontend/src/AuthGate.tsx)와 [Supabase 클라이언트](../frontend/src/supabase.ts)가 이메일 로그인, 세션 복원·갱신, 현재 브라우저 로그아웃을 처리한다. 임시 폼과 Timeline은 계정별 화면 상태로 유지한다.
- [Express 앱](../backend/src/app.ts)의 보호 경로 `GET /api/auth/me`는 [인증 미들웨어](../backend/src/requireUser.ts)를 통과해야 사용자 ID를 반환한다. Express는 Publishable Key와 전달받은 Access Token으로 Supabase Auth에 신원을 확인한다.
- [서버 통합 테스트](../backend/test/auth.test.mjs)에서 실제 Express와 로컬 합성 Auth를 연결했다. 공개 health 응답, 합성 사용자 두 명의 서로 다른 ID(200), 토큰 누락·형식 오류·거부(401), 인증 서비스 장애·설정 누락(503)을 확인했다.
- 프론트 타입 검사·ESLint·빌드, 백엔드 타입 검사·빌드를 통과했다. 임시 Timeline은 같은 시각에 시작해 자정을 넘는 두 합성 기록을 각각 날짜별로 나누고 추정 표시 정보를 유지했다.
- 사용자가 실제 계정 로그인 성공·실패, 세션 복원, 로그아웃 및 계정 전환 검증을 완료했다고 보고했다.

## Block DB 마이그레이션

- [마이그레이션](../supabase/migrations/20261201000100_create_blocks.sql)은 원본 Block 한 건을 한 행으로 저장한다. `timestamptz`는 시각을 보존하며 후속 입력·조회 경로에서 `Asia/Seoul` 기준으로 변환한다. 같은 시작·종료 시각은 기존 임시 폼과 같이 허용한다. 사람·메뉴는 복수 텍스트로 보존한다.
- 소유자는 Supabase가 확인한 토큰의 `auth.uid()`로 지정한다. 향후 Express는 기존 인증 미들웨어로 신원을 확인한 뒤 Publishable Key와 요청자의 Access Token을 사용한다. DB에서 인증 역할은 본인 행을 생성·조회할 수 있고, 삽입할 때 소유자나 Block ID를 직접 지정할 권한은 없다.
- Dashboard SQL Editor에서 마이그레이션을 먼저 실행한다. 다음 쿼리에서 [검증 SQL](../supabase/tests/blocks_rls.sql)의 첫 두 UUID를 Authentication의 서로 다른 테스트 계정 ID로 바꿔 실행한다. 검증용 Block은 마지막에 롤백된다. 이 검사는 DB 역할과 토큰의 신원 정보를 모사한다. 실제 Data API를 통한 토큰 전달과 Express 소유권 검증은 저장 API를 연결할 때 확인한다.
- 로컬 PostgreSQL(PGlite)에서 마이그레이션과 검증 SQL을 실행했다. 익명 생성·조회, 타인 조회·소유자 지정, 수정·삭제는 거부됐고 두 계정 각각의 본인 생성·조회, 입력 제약, 자정 넘김과 추정 플래그 보존, 검증 후 롤백을 확인했다.

## 12-02 Block API

- `POST /api/blocks`는 `201 { block }`을 반환한다. 아래 예시처럼 두 시각에 시간대를 포함한다. 응답의 시각은 UTC ISO 형식이다. `activityName`과 `place` 중 하나 이상이 필요하다. `people`, `menus`는 선택 문자열 배열이고 `memo`는 선택 문자열이다. `amountKrw`는 선택 KRW 정수이며 JSON의 안전한 정수 범위까지 받는다. 기존 DB 행의 금액이 그 범위를 넘으면 조회 응답에서 문자열로 보존한다.
- `GET /api/blocks`는 `200 { blocks }`를 반환한다. 시작 시각·ID 오름차순이며 `limit` 기본 50·최대 100, `offset` 기본 0이다. 두 경로 모두 기존 인증 미들웨어가 확인한 토큰을 Publishable Key와 함께 Supabase Data API에 전달한다. 조회는 확인된 사용자 ID로 제한하고 응답 행의 소유권도 검사한다. [Supabase Data API](https://supabase.com/docs/guides/api) · [API 키](https://supabase.com/docs/guides/getting-started/api-keys)
- 백엔드 타입 검사·빌드와 합성 Auth·Data API를 사용한 테스트 8개가 통과했다. 두 사용자 격리, 미인증·잘못된 입력·소유자 지정 거부, 자정 넘김·독립 추정 여부·0원과 미입력 보존, 내부 오류 비공개를 확인했다.

## 12-02 Block 폼과 Timeline 연결

기존 폼에서 저장하면 Express가 Supabase에 기록하고 생성된 ID를 반환한다. 로그인 직후와 저장 뒤에는 Timeline을 다시 조회한다. 100건씩 마지막 페이지까지 읽고 ID로 중복을 제거한다. 화면은 조회·저장 진행과 오류를 표시한다. 로그아웃·계정 전환 시 이전 목록과 폼을 초기화하고 이전 화면의 요청을 취소한다.

프론트 TypeScript·ESLint·빌드를 통과했다. 합성 응답으로 101건 두 페이지, Bearer 헤더, POST 시각·추정값, 한국 날짜별 자정 구간, 오류 응답과 요청 취소를 확인했다.

### 실제 계정 통합 검증

사용자가 로컬 환경에서 실제 Supabase 테스트 계정 A·B의 저장·조회, 새로고침·재로그인·서버 재시작 후 데이터 유지, 계정 간 기록 격리를 확인했다. 직접 API 호출에서 미인증 요청은 `401`, 잘못된 입력과 소유권 위조 요청은 `400`으로 처리됐다. 아래 절차는 배포 주소에서 회귀 확인할 때 재사용한다.

1. 기존 설정으로 프론트엔드와 백엔드를 시작한다. 계정 A로 로그인하고 합성 장소를 입력해 23:30부터 다음 날 00:30까지 시작만 추정인 Block을 저장한다. 브라우저 Network에서 POST `201`과 반환된 ID를 확인한다. 이어서 동일 시각에 장소 없는 합성 이동 기록도 저장해 두 기록이 모두 보이는지 확인한다.
2. Timeline에서 자정 전후 구간, 이어짐 표시, 시작 쪽에만 붙은 ‘약’을 확인한다. 새로고침과 로그아웃·재로그인 뒤에도 같은 ID가 조회돼야 한다. 계정 B로 바꾸면 A의 기록이 보이지 않아야 한다. B도 다른 합성 기록을 저장하고 A에서 보이지 않는지 확인한다.
3. Express를 멈춘 상태에서 다시 조회하거나 저장해 오류와 입력값 보존을 확인한다. 다시 시작하여 **다시 불러오기**를 누르고 기존 ID가 유지되는지 확인한다. 저장 결과가 불확실하면 목록을 확인한 뒤 다시 제출한다.
4. 로컬 API 클라이언트에서 `http://127.0.0.1:3001/api/blocks`를 직접 호출한다. 토큰 없이 GET·POST는 `401`이어야 한다. 각 계정 토큰을 로컬에서만 Bearer 인증으로 적용해 GET 응답에서 본인 ID만 확인한다. 브라우저 Network의 정상 POST JSON을 사용해 `userId` 또는 타인의 `id`를 추가하거나 금액을 음수로 바꾼 요청은 `400`이어야 한다. 응답에 상대 기록이나 내부 오류 정보가 없어야 한다.

## Vercel 배포 준비

- [Vercel 설정](../frontend/vercel.json)은 같은 주소의 `/api/:path*` 요청을 Render의 `/api/:path*`로 전달한다. 로컬에서는 기존 Vite 개발 프록시를 사용한다. Rewrite JSON과 프론트 프로덕션 빌드를 로컬에서 확인했다.
- Vercel에서 GitHub 저장소를 가져오고 Root Directory `frontend`, Framework Preset Vite, 빌드 `npm run build`, 출력 `dist`를 사용한다. Production 환경에 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 설정하고 배포한다. [Vite 배포 설정](https://vercel.com/docs/frameworks/frontend/vite)
- Vercel 주소가 확정되면 Supabase의 Site URL과 리디렉션 허용 목록을 확인한다. 배포 주소의 `/api/health`와 미인증 `/api/blocks`의 `401`을 확인한 뒤 테스트 계정 두 개로 저장·조회·격리를 확인한다.
