---
name: phone-fleet
description: 여러 대의 폰 중에서 대상을 선택하거나, 플릿 상태와 실행 대기열을 확인하거나, 권한이 있는 클라우드 폰을 시작 또는 중지하거나, 클라우드 폰 초기화와 삭제를 관리하거나, 지원되는 무료 앱을 검색 및 설치하거나, 여러 기기에 걸친 실행 중인 작업을 정리할 때 사용합니다.
---

# 폰 플릿, 수명 주기 및 앱 인벤토리

이 스킬은 워크스페이스의 폰 상태를 확인하고, 대상 폰 선택을 명확히 유지하며, 기기별 작업 대기열을 추적하고, 지원되는 무료 앱을 관리하며, 권한이 있는 클라우드 폰을 안전하게 중지할 때 사용합니다. 다른 Lusor 스킬 없이 단독으로 사용할 수 있습니다.

## 제공되는 도구 목록을 먼저 확인하기

- **기본 제공 도구:** `lusor_list_phones`, `lusor_get_phone`, `lusor_check_connection`, `lusor_agent_status`, `lusor_stop`, `lusor_interact_stop`. API 키 연결에서만(참고용) `lusor_add_phone`, `lusor_remove_phone`, `lusor_wipe_phone`, `lusor_install_app`, `lusor_list_app_installs`가 추가로 제공되며 OAuth 연결에서는 거부됩니다.
- **선택적 프리뷰 도구 (제공되는 경우에만 호출):** `lusor_capabilities`, `lusor_fleet_status`, `lusor_account_entitlements`, `lusor_start_phone`, `lusor_stop_phone`, `lusor_search_apps`, `lusor_list_apps`, `lusor_stop_tasks`. 호출 전에 각 도구의 제공된 스키마를 먼저 확인하고 존재하지 않는 인자를 만들어 내지 마세요.
- **도구 부재 또는 거부 핸드오프:** 필요한 플릿 도구가 없거나 거부되면 중단하고 [app.lusor.ai](https://app.lusor.ai)의 Phones 메뉴로 안내하세요(또는 클라이언트에서 Lusor MCP 서버를 연결하고 로그인하도록 안내).

## 폰 상태 확인 및 명시적 대상 선택 유지

1. `lusor_list_phones`(또는 제공되는 경우 `lusor_fleet_status`)를 호출해 각 기기의 `id`, `name`, `platform`, `type`(`own` 또는 `cloud`), `online`, `status`, `task_id`를 확인하세요. 특정 폰의 상세 정보는 `lusor_get_phone({ phone_id })`로 조회합니다. 기기의 `id`는 `phone_id`를 받는 도구에만 전달하세요.
2. 이미 연결된 폰이 오프라인, 일시 정지, 설정 중, 경로 불가 상태라면 `lusor_check_connection({ phone_id })`(읽기 전용)를 호출하세요. 이미 연결된 폰을 `lusor_connect_phone`으로 다시 페어링하지 마세요.
3. **사용 중이거나 대상이 불명확한 폰을 임의로 바꾸지 않습니다.** 사용자가 선택한 대상 폰을 유지하세요. 조건에 맞는 폰이 여러 대이고 대상이 모호하면 해당 폰 목록(`name`, `platform`, `id`, `status`)을 보여 주고 사용자에게 선택을 요청하세요. 선택한 폰이 사용 중이면 `lusor_agent_status({ phone_id })`로 실행 중인 작업을 확인한 뒤, 기다릴지 아니면 특정 유휴 폰으로 전환할지 사용자에게 물어보세요.
4. **다른 사용자의 작업을 중지하지 않습니다.** 다른 사용자나 워크플로가 소유한 작업에는 `lusor_stop({ id })`(또는 제공되는 경우 `lusor_stop_tasks`)를 호출하지 마세요. 실행 중인 작업을 중지하기 전에는 항상 사용자의 명시적 확인을 받으세요.

## 권한이 있는 클라우드 폰 시작, 중지 및 파괴적 작업 경계

- **기존 iPhone 이용 범위만 허용합니다.** 페어링된 개인 iPhone과 기존 Cloud iPhone은 기존 약관 범위에서만 동작합니다. 시간제 iPhone 시작, 시간제 iPhone 요금 안내, 구매 폴백을 제안하거나 시도하지 마세요.
- **권한이 있는 시간제 Cloud Android 시작 (`lusor_start_phone`, 제공되는 경우에만 사용):** 먼저 권한과 한도를 확인하고(`lusor_account_entitlements`가 제공되는 경우), `lusor_start_phone` 스키마를 점검한 뒤 정확한 프리뷰와 한도를 보여 주고 사용자의 명시적 확인을 기다리세요. 차단되었거나 도구가 없거나 거부되면 구매 폴백이나 사용자 동작 대체 없이 중단하고 [app.lusor.ai](https://app.lusor.ai)로 안내하세요.
- **권한이 있는 클라우드 폰 중지 또는 해제 (`lusor_stop_phone`, 제공되는 경우에만 사용):** 유지해야 하는 작업이 실행 중이지 않은지 확인한 뒤 깔끔하게 중지하거나 해제하세요. `lusor_stop_phone`이 없거나 거부되면 [app.lusor.ai](https://app.lusor.ai)의 Phones 메뉴로 안내하세요.
- **구매 금지 및 시작 또는 중지 요청의 파괴적 도구 우회 금지.** `lusor_add_phone`이나 `lusor_api_call`을 통해 폰 구매를 안내하거나 시작하지 마세요. 클라우드 폰 시작이나 중지를 `lusor_add_phone`, `lusor_remove_phone`, `lusor_wipe_phone`으로 라우팅하지 마세요. 사용자가 기존 클라우드 폰의 삭제나 초기화를 명시적으로 요청했고 해당 API 키 도구가 제공되는 경우에만 필수 2단계 확인 절차를 따르세요(`lusor_remove_phone`은 견적 확인 후 `confirm_preview_id`, `lusor_wipe_phone`은 사용자가 직접 입력한 정확한 `confirm_phone_name`). `lusor_api_call`로 확인 절차를 우회하지 마세요.

## 지원되는 무료 앱 및 불완전한 카탈로그 처리

- `lusor_list_apps` 또는 `lusor_search_apps`는 제공되고 스키마를 확인한 경우에만 호출하세요.
- **불완전한 카탈로그를 명확히 안내합니다:** `lusor_install_app` 없이 `lusor_search_apps`나 `lusor_list_apps`만 제공되는 경우 검색과 목록 조회만 가능하며 카탈로그 설치는 실행할 수 없습니다. 이 제한을 분명히 알리고, `lusor_agent`를 쓸 수 있는 본인 폰이라면 `lusor_agent`를 통한 App Store 또는 Google Play 무료 설치를 제안하고, 그렇지 않으면 [app.lusor.ai](https://app.lusor.ai)로 안내하세요.
- 클라우드 폰에서 `lusor_install_app`이 제공되는 경우 지원되는 무료 카탈로그 앱에 대해 `phone_id`와 `apps`를 전달하고(Cloud iPhone은 호출당 1개 앱, Cloud Android는 최대 24개 앱 지원), 진행 상황은 `lusor_list_app_installs({ phone_id })`로 추적하세요(작업 `id`가 아니라 `batch_id` 또는 `install_id`로 추적). 유료 앱은 절대 구매하지 마세요.

## 진행 추적, 재시도 및 정리

- 각 작업은 반환된 `id`로 추적하고, 시작 결과가 불확실할 때 중복 작업을 시작하지 마세요. 먼저 `lusor_agent_status({ phone_id })`를 확인하세요.
- 사용 중인 폰에서 `lusor_screenshot`이나 `lusor_screen_state`를 폴링하지 말고, 불필요한 동작별 화면 읽기를 추가하지 마세요.
- 끝난 인터랙트 세션은 `lusor_interact_stop({ id })`로 닫으세요. 워크스페이스, 조직, 플랫폼, 기기 차원의 권한 거부를 그대로 존중하고, 원시 오류, 토큰, 서명된 비공개 미디어 URL 없이 결과를 요약하세요.
