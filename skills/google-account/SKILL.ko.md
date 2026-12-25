---
name: google-account
description: Android 기기에서 Google 계정을 추가하거나 로그인합니다(Settings > Accounts > Add account > Google 또는 앱 내부의 "Sign in with Google" / "Continue with Google"). 기기나 앱 안에서 사용자의 Google 계정 로그인이 필요할 때 사용합니다.
keywords: [google account, sign in, add account, gmail, sign in with google, continue with google, google login, 구글 계정, 구글 로그인, 계정 추가]
platform: android
app_package: com.google.android.gms
---

# Android Google 계정 로그인

## 시작 경로
- **설정 경로:** Settings > *Passwords, passkeys & accounts*(또는 *Accounts*) > *Add account* > *Google*로 이동합니다.
- **앱 내 경로:** 앱의 *Sign in with Google* 또는 *Continue with Google* 버튼을 누르면 동일한 Google 로그인 흐름(이미 기기에 계정이 있다면 계정 선택 창)이 열립니다.
- 두 경로 모두 Google 기본 로그인 화면(`com.google.android.gms`, MinuteMaid)으로 이어집니다. 각 화면이 로드될 때까지 3~8초 기다린 뒤 UI를 읽습니다.

## 1단계: "Sign in with ease"에서는 항상 **SKIP** 탭
- 첫 화면으로 **"Sign in with ease"**("We can search for accounts connected to this phone number by obtaining your number from your carrier...")와 **SKIP**(왼쪽 하단), **NEXT**(오른쪽 하단)가 자주 나타납니다.
- **SKIP을 탭합니다.** 여기서는 절대 NEXT를 누르지 않습니다. NEXT는 통신사에서 전화번호를 조회하지만, 클라우드 폰 SIM에는 실제 번호가 없어 "Loading" 상태에서 무한 대기하거나 뒤로 갈 때 "Something went wrong / Please go back and try again" 오류가 뜹니다.
- 이미 NEXT를 눌러 "Loading"에 멈추거나 "Something went wrong"이 떴다면 *Add account*로 돌아갈 때까지 Back(`key({ keyCode: 4 })`)을 누른 뒤 다시 시작해 SKIP을 탭합니다.

## 자격 증명 (볼트 전용)
자격 증명 볼트만 사용합니다. **절대** `type()`으로 자격 증명 값을 직접 입력하지 않으며, 사용자에게 값을 붙여 넣어 달라고 요구하지 않습니다(에이전트 가이드라인의 Credentials 항목 참고). 사용 가능한 시크릿 ID는 시스템 프롬프트의 CREDENTIALS 섹션에 나열되어 있습니다(예: Google 이메일과 비밀번호). CREDENTIALS 섹션이 없거나 Google 항목이 없다면 이 세션에 사용할 Google 계정이 없으므로 로그인을 시도하지 말고 `request_human()`을 호출합니다. **절대 계정을 임의로 만들어 내지 않습니다.**

## 2단계: 이메일 입력
- 화면에 **"Sign in"**, **"Email or phone"** 입력 칸, *Forgot email?*, *Create account*, **NEXT**가 표시됩니다.
- `type_secret({ secret_id: "<the Google email id>", index: <email-field-index>, clear: true })`를 실행한 뒤 NEXT를 탭합니다.

## 3단계: 비밀번호 및 인증
- 다음 화면은 **"Welcome"**이며 이메일, 비밀번호 입력 칸, *Show password*, *Try another way*, NEXT가 표시됩니다.
- `type_secret({ secret_id: "<the Google password id>", index: <password-field-index>, clear: true })`를 실행한 뒤 NEXT를 탭합니다.
- 이후 Google이 2단계 인증(SMS 코드, 인증 앱 코드 또는 다른 기기 프롬프트)을 요구할 수 있습니다. 직접 완료할 수 없다면 `request_human()`을 호출합니다. 코드를 추측하거나 반복 시도하면 계정이 잠길 수 있으므로 재시도하지 않습니다.
- 약관 화면(*I agree*)에 동의하고, 요청받지 않았다면 선택 제안(백업, Google One, 결제)은 *Skip*, *No thanks*, *Not now*로 건너뜁니다.

## 성공 확인
- Settings > Accounts로 돌아갔을 때 Google 계정이 표시되거나, 로그인을 요청한 앱에서 로그인된 상태로 전환됩니다.
- 성공 보고는 이메일 값이 아니라 사용한 **시크릿 ID**로 합니다(예: "`<the Google email id>`로 로그인 완료"). 볼트는 자격 증명 값을 모델에 숨기고 화면 캡처에서도 가립니다. 이메일, 비밀번호, 인증 코드를 읽거나 인용하거나 재구성하지 않습니다.
