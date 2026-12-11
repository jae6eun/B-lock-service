# 발표용 인증 운영 체크리스트

최종 제출은 `0baaea6d2bf8433e0a1e2ec412e66b15d63b0668`이다. 인증 추가는 `post-submission-auth`에만 들어간다. GitHub 기본 브랜치와 제출용 프런트·백엔드 링크는 `main`을 유지한다. 이 변경은 프런트엔드 인증에 한정되며 SQL 마이그레이션이나 Render 재배포는 필요하지 않다.

## 인증 요청 흐름

- 이메일 가입은 Supabase Auth가 처리한다. 가입/재설정 링크의 토큰은 URL 프래그먼트로 전달하며, 사용자가 링크 확인을 누르면 해당 용도로 검증한다.
- Google 로그인은 Supabase Authorization Code + PKCE를 사용한다. 같은 브라우저에서 시작하고 돌아와 완료한다.
- 백엔드는 기존과 동일하게 Supabase 액세스 토큰을 검증한다. 신규 계정은 별도 사용자 ID로 시작하며 DB 행과 Storage 정책은 기존 사용자 ID 경계를 사용한다.

## 발표 환경 준비 순서

실제 값을 입력하는 작업은 사용자가 콘솔에서 진행한다. 먼저 검증용 Supabase 프로젝트와 해당 환경의 DB·Storage에 동일한 기존 마이그레이션을 사용한다. 로컬 API와 브라우저가 동일한 검증 프로젝트를 보게 설정한다. 운영 프로젝트를 검증용으로 연결하면 설정 변경과 테스트 계정이 운영에도 반영된다.

1. **Supabase → Authentication → URL Configuration.** 검증 환경의 Site URL을 로컬 또는 승인된 Preview 주소로 설정하고, 실제 사용하는 각 출처에 대해 `/?auth=signup`, `/?auth=recovery`, `/?auth=google`을 Redirect URLs에 추가한다. 예를 들어 로컬은 `http://localhost:5173/?auth=signup`, 운영은 `https://b-lock-service.vercel.app/?auth=signup`이다. 나머지 두 값도 같은 형식이다. `localhost`와 `127.0.0.1`은 서로 다른 출처이므로 실제 사용하는 주소를 등록한다. 운영에서는 Site URL을 기존 서비스 주소로 유지한다.
2. **Google Cloud → Google Auth Platform.** Audience와 동의 화면을 설정하고 Web application OAuth Client를 만든다. 외부 대상이 Testing이면 검증 계정을 테스트 사용자로 추가한다. Authorized JavaScript origins에는 실제 앱 출처를, Authorized redirect URIs에는 Supabase의 Google Provider 화면에 표시된 callback URL(`https://<project-ref>.supabase.co/auth/v1/callback`)을 넣는다. Supabase Google Provider에 Client ID와 Client Secret을 입력한다.
3. **Supabase → Authentication → Emails.** 검증된 발신 도메인과 Custom SMTP를 설정한다. 가입 확인/비밀번호 재설정 템플릿에 아래 링크를 사용한다. 각 요청의 `RedirectTo`에는 앱이 이미 인증 종류를 붙인다. SMTP 서비스의 클릭 추적이 활성화되어 있다면 인증 이메일에는 끈다. 기본 제공 발송 서비스는 외부 발표 참가자 인증에 의존하기 어렵다.
4. **Supabase → Authentication → Sign In / Providers, Rate Limits.** Confirm Email을 유지하고, 실제 검증 또는 승인된 발표 운영 환경에서 Allow new users to sign up을 켠다. 메일 발송 및 인증 확인 한도, 토큰 만료 시간과 재요청 간격을 SMTP 한도 및 예상 참여 인원에 맞춰 확인한다. 공개 폼에서 CAPTCHA를 강제하려면 앱에 토큰이 연결되어야 하므로 이 버전에서는 콘솔 설정을 단독으로 켜지 않는다.
5. **Google Cloud → APIs & Services 및 Billing.** 브라우저 SDK 키는 필요한 HTTP referrer와 Maps JavaScript API로 제한하고, 서버 키는 Places API로 제한한다. 지원되는 Maps/Places 쿼터와 예산 알림을 확인한다. 알림은 과금을 자동 중지하지 않는다. Express Places의 기존 한도(프로세스별 사용자 60회/분, 전체 240회/분)는 브라우저 지도 로드에 적용되지 않는다.
6. **승인 후 Vercel.** 운영 Supabase의 위 설정을 반영하고, Vercel의 Production 배포 대상 브랜치를 `post-submission-auth`로 바꿔 기존 도메인에 배포한다. 기존 프로젝트의 Production 환경 변수와 백엔드 연결을 유지한다. 배포 후 가입·확인·재로그인·복구·신규 Google 계정과 계정 간 데이터/사진 격리를 테스트한다.

### 가입 확인 템플릿

```html
<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">B-LOCK 이메일 확인</a>
```

### 비밀번호 재설정 템플릿

```html
<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">B-LOCK 비밀번호 재설정</a>
```

Supabase/Google/SMTP Secret은 대시보드에만 입력한다. 브라우저에서 사용하는 값은 기존 공개 설정을 사용한다.

## 변경 기록 및 실검증

- 구현 단계에서 Supabase 및 Google Cloud 운영 설정 변경 없음. Vercel Production 브랜치 변경 및 운영 배포 없음.
- Codex 내부 브라우저와 임시 합성 Auth 서버에서 가입 안내·확인, 사용한 링크 거부, 재설정 화면 새로고침 복원 및 변경 후 로그인, Google PKCE 교환, 로그아웃·재로그인, Block 생성·재조회, 계정 전환 시 상대 Block 미표시를 확인했다.
- 실제 SMTP 수신과 링크, 신규 Google 계정, 운영 Supabase 사용자 간 사진 접근 차단, 기존 운영 계정·기록은 외부 설정 후 확인한다. 임시 합성 서버는 저장소에 포함되지 않는다.

## 공식 설정 문서

- [Supabase Google 로그인](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- [Supabase Auth 이메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates)
- [Supabase Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase 인증 요청 한도](https://supabase.com/docs/guides/auth/rate-limits)
- [Google Maps API 키 제한](https://developers.google.com/maps/api-security-best-practices)
