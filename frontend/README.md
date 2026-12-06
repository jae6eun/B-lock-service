# B-LOCK 프론트엔드

React + TypeScript + Vite 환경에서 폼 → Express API 저장 → Timeline 표시를 연결했습니다. 장소·활동 중 하나 이상과 시작·종료 날짜·시간을 입력하고 추가하면 시간순으로 표시됩니다. 추정 체크박스는 각 끝의 `약` 표시에 반영됩니다.

**연습용 데이터만 사용하세요.** Block은 Supabase에 저장되고 로그인한 계정의 목록을 API에서 조회합니다. 입력은 저장 후에도 유지합니다.

Home은 Sidebar, Day Timeline, Blog와 요약 영역, Life Overview로 구성합니다. 날짜 선택기와 Today로 한국 날짜를 이동합니다. Timeline의 + Block 추가, 시간 눈금 또는 선택한 기록에서 입력 팝오버를 열고, 저장하면 시작 날짜의 기록 위치로 이동합니다.

장소가 없으면 장소 영역을 빈 상태로 유지하고 안내만 표시합니다. 활동명으로 대체하지 않습니다. 자정 넘김은 원본 Block 하나에서 날짜별 표시 구간을 계산합니다.

임시 구현 규칙: 종료가 시작보다 이르면 추가하지 않고, 같은 시각은 허용합니다. 자정 종료는 다음 날의 0분 구간을 표시하지 않으며, 여러 날 활동은 중간 날짜에도 표시합니다. 이는 최종 정책 확정이 아니며 Spec의 관련 미결정 사항은 별도 합의가 필요합니다. 같은 시작 시각의 활동과 겹치는 활동도 모두 표시합니다.

## 폴더 역할

활동 입력창 아래에는 같은 `activityName` State를 출력합니다. `입력 → onChange → setActivityName → 화면 갱신` 흐름을 확인하는 학습용 표시이며 저장 기능은 아닙니다.

프로젝트 루트의 `AGENTS.md`는 개발 지침, `specs/`는 요구사항 문서입니다. `frontend/`는 화면과 개발 프록시, `backend/`는 Express 서버를 담당합니다.

- `src/main.tsx`: React를 HTML의 root 요소에 연결하는 진입점
- `src/App.tsx`: 계정의 Block 조회 상태와 저장 처리
- `src/block.ts`: 한국 시간 기준 화면 타입과 날짜별 구간 계산
- `src/blockApi.ts`: Bearer 인증, 페이지 조회, 저장과 시간 변환
- `src/Timeline.tsx`, `src/Timeline.css`: 날짜 이동, 24시간 비례 축, 장소·활동 및 겹침 표시
- `src/BlockCreateForm.tsx`: 기본 입력 폼과 useState·onChange 기반 입력 관리. 시간은 시작·종료 두 줄로 배치하고 정확도는 각 줄의 추정 체크박스로 고릅니다. 체크하면 추정, 해제하면 정확이며 초기에는 해제되어 있습니다. 360px 이하에서는 가독성을 위해 체크박스를 다음 줄에 배치합니다.
- `src/BlockCreateForm.css`: 모바일 우선 폼 배치와 입력 스타일
- `src/AppLayout.tsx`: Sidebar, 화면 전환과 미연결 영역
- `src/App.css`, `src/index.css`: 화면 및 공통 스타일
- `index.html`: 브라우저가 처음 읽는 HTML
- `vite.config.ts`: Vite와 React 플러그인 설정
- `tsconfig*.json`: TypeScript 검사 설정
- `eslint.config.js`: 코드 검사 설정
- `package.json`, `package-lock.json`: 실행 명령·패키지 버전 및 설치 잠금 정보

## 인증 설정과 확인

두 폴더의 `.env.example`에 변수 이름이 있습니다. 아래 로컬 파일을 직접 만들거나 기존 파일에 입력하세요. 같은 B-LOCK 프로젝트의 Project URL과 Publishable Key를 양쪽에 사용합니다.

| 프로젝트 루트 기준 입력 파일 | Project URL 변수 | Publishable Key 변수 |
| --- | --- | --- |
| `frontend/.env.local` | `VITE_SUPABASE_URL` | `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `backend/.env.local` | `SUPABASE_URL` | `SUPABASE_PUBLISHABLE_KEY` |

입력 후 아래 안내에 따라 두 개발 서버를 시작하거나 재시작하세요. 비밀번호는 브라우저 로그인 폼에만 직접 입력합니다.

1. 테스트 계정 A로 잘못된 비밀번호를 한 번 입력해 오류와 로그인 화면을 확인하세요. 올바른 비밀번호로 로그인하면 Home과 Timeline이 열립니다.
2. 새로고침한 뒤에도 같은 계정의 Timeline이 표시되는지 확인하세요.
3. 로그아웃하면 로그인 화면으로 돌아갑니다. 계정 B로 로그인해 A의 기록이 표시되지 않는지 확인하세요. B도 로그아웃하세요.

브라우저는 Supabase Auth에서 받은 세션의 Access Token을 Express에 보냅니다. Express는 Supabase Auth가 확인한 사용자 ID만 응답합니다. Block 저장·계정 격리의 통합 검증 절차는 [릴리스 계획](../docs/release-plan-v0.1.md#실제-계정-통합-검증)을 참고하세요.

## 설치와 실행

Node.js 24에서 확인했습니다. 프로젝트 루트에서 터미널 두 개를 열고 아래 명령을 각각 실행합니다. 처음 설치하거나 잠금 파일이 달라졌을 때는 해당 폴더에서 `npm ci`를 실행합니다.

**터미널 1 · 백엔드**

```sh
cd backend
npm ci
npm run dev
```

**터미널 2 · 프론트엔드**

```sh
cd frontend
npm ci
npm run dev
```

접속 주소는 터미널의 Local 출력을 확인합니다. 기본 주소는 `http://localhost:5173`이며 종료는 `Ctrl+C`입니다.

화면 아래 **개발 서버 연결 확인** 버튼을 누르면 브라우저가 현재 프론트 주소에 `GET /api/health`를 보냅니다. Vite 개발 프록시가 이를 `127.0.0.1:3001`의 Express에 전달하고, 브라우저는 `{"status":"ok"}`를 표시합니다. 서버 상태 조회에는 Block 입력값이 포함되지 않습니다. 백엔드의 `PORT`를 변경할 경우 Vite 설정의 프록시 대상도 맞춰야 합니다.

실패와 복구를 재현하려면 터미널 1만 `Ctrl+C`로 종료한 뒤 같은 버튼을 누르세요. 오류를 확인하고 터미널 1에서 `npm run dev`로 재시작한 뒤 다시 누르면 JSON이 표시됩니다. 개발 전용 버튼은 프론트 배포 빌드에서 제외합니다.

## 확인 명령

프론트엔드 폴더에서 실행합니다.

```sh
npm run typecheck
npm run lint
npm run build
```

`typecheck`는 TypeScript 타입을 검사하고 `build`는 타입 검사 후 배포용 파일을 `dist/`에 생성합니다. `npm run preview`로 빌드 결과를 로컬에서 확인할 수 있습니다. 현재 자동 기능 테스트 도구는 추가하지 않았습니다.

백엔드 폴더에서는 `npm test`, `npm run typecheck`, `npm run build`를 실행합니다. 테스트는 로컬 합성 인증 서버와 Express를 사용합니다. 개발 서버를 종료한 상태에서 `npm start`를 실행하면 빌드된 `dist/server.js`가 같은 경로를 제공합니다. 실제 검증 결과와 기능별 진행 상태는 [서비스 v0.1 제출 계획](../docs/release-plan-v0.1.md)에 기록했습니다.

수업 Week 5의 기본 React·TypeScript·ESLint 선택과 수동 설치·실행 흐름을 참고했습니다: https://ajou-hyunseok-oh.github.io/pwd-2026-2/lectures/05/index.html

### 장소 지도 미리보기

Google Cloud에서 Maps JavaScript API를 활성화하고 서버용 Places 키와 별도의 브라우저 키를 생성한다. 애플리케이션 제한은 Websites, API 제한은 Maps JavaScript API로 설정한다. 로컬 키에는 `http://localhost:5173/*`, 배포 키에는 `https://b-lock-service.vercel.app/*`를 허용한다. 다른 포트나 도메인을 사용하면 해당 출처를 추가한다.

로컬은 frontend/.env.local, 배포는 Vercel 프로젝트의 Production 환경변수에 `VITE_GOOGLE_MAPS_BROWSER_KEY`를 입력한다. 개발 서버 재시작 또는 재빌드 후 적용된다. Advanced Marker는 테스트 시 DEMO_MAP_ID를 사용하며, 운영 시 JavaScript 지도 ID를 생성해 `VITE_GOOGLE_MAPS_MAP_ID`에 입력한다. Demo Key는 시제품용이다. 제한된 별도 키를 발급할 수 있는 프로젝트를 사용하고 일반 Google Cloud 프로젝트의 결제 및 할당량은 소유자가 확인한다.
