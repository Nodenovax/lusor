[English](README.md) | **한국어**

# 직접 제어

에이전트 없이 Android 휴대폰을 제어합니다. 설정을 열고, 화면의 번호가 매겨진 UI 요소를 읽고, 검색 상자를 탭하고, 여기에 입력한 뒤, 스크린샷을 `screenshot.png`에 저장합니다.

```bash
npm install
LUSOR_API_KEY=lusor_... npm start
```

```text
13 interactive elements on screen:
[1]<LinearLayout id="search_action_bar" />  [45,91][1035,294]
[2]<ScrollView id="main_content_scrollable_container" />  [0,339][1080,2340]
…
Saved screenshot.png
```

동작 방식:

1. `lusor.devices.list()`는 각 휴대폰의 핸들을 반환합니다. 핸들의 `stopApp()`과 `startApp()`은 휴대폰의 메인 화면에서 설정을 엽니다.
2. `state()`는 UI 트리를 반환합니다. 상호작용 가능한 요소에는 `[N]` 번호가 붙으며, `tap({ index: N })`으로 해당 요소를 탭합니다.
3. `type()`은 포커스된 필드에 입력합니다. `clear: true`는 기존 내용을 대체합니다.
4. `screenshot()`은 화면을 PNG 바이트로 반환합니다.

모든 액션은 자체 `Idempotency-Key`를 전송합니다. 네트워크 오류 후 액션을 재시도하려면 같은 키로 다시 전송하세요. Lusor는 다시 동작하지 않고 첫 번째 결과를 반환합니다. 새 키를 사용하거나 예제를 다시 실행하면 다시 탭하고 입력합니다.

본인의 Android 휴대폰과 Lusor Phone에서 동작하며, Lusor Phone에서는 각 호출이 Lusor Phone 분을 사용합니다. iPhone에서는 `screenshot()`을 사용하고 `{ x, y }` 좌표로 탭하세요. 앱 id와 키 코드는 Android 기준입니다.

문서: [Direct phone control](https://docs.lusor.ai/phones/direct-control)
