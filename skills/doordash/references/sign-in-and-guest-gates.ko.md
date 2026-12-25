# DoorDash 로그인 및 비회원 제한

Android와 iPhone(DoorDash 8.48.0)에서 확인한 안내입니다. 위치가 아니라 라벨로 컨트롤을 선택합니다.

## 로그아웃 화면

로그인된 계정이 없으면 Android와 iPhone 모두 DoorDash가 로그인 화면으로 열립니다. 위에서 아래 순서로 다음 요소가 배치됩니다.
- +1 국가 코드 드롭다운이 붙은 전화번호 입력 칸
- "Use email instead"
- Continue
- Continue with Google, Continue with Facebook, Continue with Apple
- 하단의 Search Nearby

"Browse as guest"라는 버튼은 없습니다. Search Nearby가 로그인을 건너뛰는 유일한 경로입니다.

## Search Nearby 실패 양상

로그인 없이 Search Nearby를 누르면 실패할 수 있으며 플랫폼마다 증상이 다릅니다.

Android에서는 탭, 주소 표시줄, 검색창 없이 빨간 로딩 스피너가 도는 빈 흰 화면이 약 20초 동안 유지됩니다.

iPhone에서는 "Whoops" 제목의 바텀 시트에 "The data couldn't be read because it isn't in the correct format." 메시지와 OK 버튼이 표시됩니다.

## 대처 방법

1. Search Nearby를 한 번만 탭합니다.
2. Android에서는 홈 화면이 뜰 때까지 최대 20초 기다립니다. iPhone에서는 시트 내용을 읽고 Whoops 시트가 떴다면 OK를 탭합니다.
3. 홈 화면이 로드되지 않으면 멈추고 DoorDash를 이용하려면 로그인이 필요하다고 사용자에게 알립니다.

Search Nearby를 계속 반복해서 누르지 않습니다. 전화번호, 이메일, 인증 코드, 비밀번호를 직접 입력하거나 로그인 옵션을 임의로 선택하지 않습니다.
