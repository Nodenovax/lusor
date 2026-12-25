---
name: rexphone
description: macOS와 Linux의 Superlogical Rex 안에서 rexphone CLI와 네이티브 ai.lusor.phone 블록 플러그인으로 라이브 Android, iPhone, 에뮬레이터, 시뮬레이터, Lusor Cloud 폰 블록 및 창을 열고, 보고, 제어하고, 스크린샷을 찍고, 포커스하고, 닫습니다. Rex 터미널 안에서 실행 중이며 세션 옆에 폰 화면을 띄우거나 확인해야 할 때 사용합니다.
---

# Rexphone

macOS와 Linux의 Superlogical Rex 안에서 `rexphone`을 사용해 터미널 옆에 라이브 폰 창을 열고 관리합니다. Rex 1.1.0 이상에서는 Kitty Graphics 렌더링, SGR 픽셀 마우스 입력, 호출 가능한 `rex block call` 메서드를 지원하는 네이티브 `ai.lusor.phone` 블록을 엽니다. macOS의 Rex 1.0.x 환경이거나 `--url`을 전달한 경우에는 `RexPhone.app`으로 폴백합니다.

## Rex 세션 감지

창을 열기 전에 `REX_BLOCK`을 확인하세요.

```bash
[ -n "${REX_BLOCK:-}" ]
```

Rex 1.0.2 이상에서는 `REX_SESSION`을 내보내지 않습니다. Rex 세션 감지에 `REX_SESSION`을 의존하지 마세요.

## 에이전트 규칙

- **터미널 포커스 유지.** 에이전트에서 창을 열 때는 키보드 포커스가 터미널에 남도록 항상 `--focus=false` 또는 `--no-focus`를 전달하세요.
- **측면 창 하나를 재사용.** 같은 기기 키의 블록이나 창을 재사용하려면 `--reuse`를 전달하고, 중복 생성 대신 지정된 슬롯 하나를 업데이트하려면 `--reuse=agent`처럼 `--reuse=<key>`를 전달하세요.
- **로컬 작업은 로컬로 유지.** 로컬 작업 중 사용 불가한 로컬 폰이 Lusor Cloud로 자동 전환되지 않도록 `rexphone devices`와 `rexphone open`에 `--local-only`를 전달하세요.
- **스크린샷으로 화면 검사.** `rexphone screenshot /tmp/phone.png`를 실행하거나 `-b <blockId>`를 전달해 PNG를 저장하고 바로 확인하세요.
- **네이티브 블록 직접 제어.** Rex 1.1.0+에서는 모든 `ai.lusor.phone` 블록에 `rex block call -b <blockId> status|screenshot|tap|swipe|type|key|back|home|recent|reload|switch_device`를 직접 호출할 수 있습니다.
- **URL로 클라우드 실행 관찰.** macOS의 `RexPhone.app` 환경에서 `--url <liveViewUrl> --reuse=<key> --focus=false`를 전달하면 재사용 가능한 오버레이 창에 Lusor Cloud Live View를 표시하거나 업데이트할 수 있습니다.

## 명령어

### 폰 탐색

```bash
rexphone devices [--wda-url URL] [--local-only] [--json]
```

로컬 Android 기기, 로컬 iPhone, 페어링된 폰, Lusor Cloud Phone 목록을 조회합니다. 기계 판독 가능한 출력이 필요하면 `--json`을 사용하세요.

### 폰 창 열기 또는 재사용

```bash
rexphone open [flags]
```

| 플래그 | 용도 |
|---|---|
| `--mode=auto\|block\|overlay` | 네이티브 `ai.lusor.phone` 블록(`block`), macOS `RexPhone.app`(`overlay`), 또는 자동 선택(`auto`, 기본값)을 지정합니다. |
| `--device KEY\|ID`, `-d` | 폰 키(`adb:<serial>`, `wda:<url>`, `cloud:<id>`), 시리얼, UDID, Lusor 기기 ID, 또는 고유 이름을 지정합니다. |
| `--wda-url URL` | USB `iproxy`, 격리 터널, 또는 시뮬레이터를 통한 로컬 iPhone 러너 URL을 지정합니다. |
| `--url URL` | Lusor Cloud `liveViewUrl` 또는 웹 뷰어 URL을 지정합니다(macOS 오버레이 모드). |
| `--local-only` | 로컬 Android 또는 iPhone 기기만 매칭하고 Lusor Cloud는 건너뜁니다. |
| `--reuse[=KEY]` | `KEY`와 일치하는 기존 블록이나 창을 재사용하며, `KEY`를 생략하면 해석된 기기 키를 기준으로 재사용합니다. |
| `--split=right\|left\|above\|below` | 기준 블록 대비 분할 방향을 지정합니다. 기본값은 `right`입니다. |
| `--ratio PCT` | 분할 비율을 `1`부터 `99`까지 지정합니다. 기본값은 `35`입니다. |
| `--tab` | 분할 대신 새 Rex 탭에 폰을 엽니다. |
| `--title TEXT` | 블록 또는 창 제목을 덮어씁니다. |
| `--focus=true\|false`, `--no-focus` | Rex가 폰 창에 포커스를 옮길지 제어합니다. 기본값은 `true`이며 에이전트는 `--focus=false`를 전달해야 합니다. |
| `-b`, `--block BLOCK` | 분할의 기준 블록 ID입니다. 기본값은 `REX_BLOCK`입니다. |
| `-s`, `--session SESSION` | 대상 Rex 세션 ID입니다. |
| `--json` | 창 메타데이터를 JSON(`blockId`, `mode`, `reuseKey`, `title`, `url`, `visible`)으로 출력합니다. |

예시:

```bash
# 포커스를 빼앗지 않고 현재 터미널 옆에 로컬 폰 열기 또는 재사용
rexphone open --local-only --reuse --focus=false --json

# Rex 1.1.0+ 네이티브 ai.lusor.phone 블록 강제 사용
rexphone open --mode=block --local-only --reuse --focus=false --json

# 특정 Android 기기를 오른쪽 35% 너비로 열기
rexphone open --device adb:emulator-5554 --reuse --split=right --ratio 35 --focus=false

# 격리 터널 또는 USB iproxy를 통해 iPhone 열기
rexphone open --wda-url http://127.0.0.1:8100 --local-only --reuse --focus=false

# macOS 단일 재사용 오버레이 슬롯에서 Lusor Cloud liveViewUrl 시청
rexphone open --url "<liveViewUrl>" --reuse=agent --title "Cloud Run" --focus=false
```

### 창 목록 조회, 포커스, 스크린샷, 닫기

```bash
rexphone ls [--json]
rexphone focus [-b BLOCK] [--json]
rexphone screenshot [-b BLOCK] [PATH.png] [--json]
rexphone close [-b BLOCK] [--json]
```

- `ls`(별칭 `list`)는 열려 있는 네이티브 `ai.lusor.phone` 블록과 `RexPhone.app` 오버레이 창 목록을 출력합니다.
- `focus`는 열려 있는 폰 블록이나 창을 앞으로 가져옵니다.
- `screenshot`(별칭 `shot`)은 폰 화면을 PNG로 저장하고 저장 경로를 출력합니다. `PATH.png`를 생략하면 임시 경로에 저장합니다.
- `close`는 폰 블록이나 오버레이 창을 닫습니다. `-b`에는 전체 `blockId`, `blockId` 접미사, 또는 `reuseKey`를 전달할 수 있습니다. `-b`를 생략하면 첫 번째 열린 창을 닫습니다. 열린 모든 폰 창을 닫으려면 `rexphone ls --json`의 블록 ID를 순회하세요.

```bash
rexphone ls --json | jq -r '.panes[].blockId' | while IFS= read -r id; do rexphone close -b "$id"; done
```

### 네이티브 블록 메서드 (Rex 1.1.0+)

```bash
rex block call -b <blockId> status '{}'
rex block call -b <blockId> screenshot '{"path":"/tmp/phone.png"}'
rex block call -b <blockId> tap '{"x":0.5,"y":0.5}'
rex block call -b <blockId> swipe '{"start_x":0.5,"start_y":0.8,"end_x":0.5,"end_y":0.2}'
rex block call -b <blockId> type '{"text":"hello"}'
rex block call -b <blockId> key '{"key":"Enter"}'
rex block call -b <blockId> back '{}'
rex block call -b <blockId> home '{}'
rex block call -b <blockId> recent '{}'
rex block call -b <blockId> reload '{}'
rex block call -b <blockId> switch_device '{"device":"adb:emulator-5554","local_only":true}'
```

### 설치 점검

```bash
rexphone doctor [--json]
```

`PATH`, Rex CLI, Node 22 이상, `jq`, 네이티브 `ai.lusor.phone` 플러그인, macOS의 `RexPhone.app`, Rex Lua 설정, 선택적 `adb` 및 `ffmpeg`, 그리고 `LUSOR_API_KEY` 설정 여부를 점검합니다.

## 연결 경로

모든 로컬 및 원격 연결 경로를 지원합니다.

- **USB로 연결된 Android.** USB 디버깅을 켜고 폰을 연결해 `adb devices`에 표시되도록 합니다.
- **Wi-Fi로 연결된 Android.** `adb connect <host>:<port>` 또는 Android 무선 디버깅으로 연결합니다.
- **Android 에뮬레이터.** 임의의 AVD를 실행합니다. 브리지가 로컬 에뮬레이터 gRPC로 스트리밍하고 필요 시 `adb exec-out screencap`으로 폴백합니다.
- **USB로 연결된 iPhone.** Lusor iPhone 러너를 시작하고 `iproxy 8100 8100`으로 8100 포트를 포워딩합니다. H.264 영상은 `iproxy 9302 9302`(또는 ReplayKit Broadcast 실행 중 `9300`)를 포워딩합니다.
- **격리 터널로 연결된 iPhone.** 암호화된 CoreDevice 터널 또는 SSH 루프백 포워딩으로 원격 iPhone 러너에 연결한 뒤 `LUSOR_WDA_URL`을 설정하거나 `--wda-url`을 전달합니다. 러너에 뷰어 인증이 없으므로 공유 Wi-Fi LAN 직접 바인딩은 거부됩니다.
- **iOS 시뮬레이터.** 시뮬레이터에서 Lusor iPhone 러너를 `http://127.0.0.1:8100`으로 실행합니다.
- **페어링된 원격 폰 및 Lusor Cloud Phone.** [Lusor API keys](https://app.lusor.ai/settings/api-keys?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones)에서 발급한 `LUSOR_API_KEY`를 export하거나 [Lusor Phones](https://app.lusor.ai/phones?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones)에서 폰을 추가하세요. `--url`로 여는 모든 `app.lusor.ai` 링크에는 UTM 파라미터가 자동으로 붙습니다.

## 문제 해결

- **네이티브 블록 타입이 없음.** Rex 1.1.0 이상이 설치되어 있고 `~/.config/rex/init.lua`가 `require("rexphone").setup{}`을 불러오는지 확인한 뒤 `rex config reload`를 실행하세요. `rex block types` 목록에 `ai.lusor.phone`이 나오는지 확인합니다.
- **명령어를 찾을 수 없거나 앱이 시작되지 않음.** `rexphone doctor`를 실행하고 `~/.local/bin`이 `PATH`에 포함되어 있는지 확인하세요.
- **로컬 폰이 나타나지 않음.** `rexphone devices --local-only --json`을 실행하세요. Android는 `adb devices`에서 `device` 상태가 표시되는지, iPhone이나 시뮬레이터는 `curl http://127.0.0.1:8100/status`가 응답하는지 확인하세요.
- **클라우드 폰이 실패하거나 보이지 않음.** 셸에 `LUSOR_API_KEY`가 export되어 있는지 확인하세요. API가 키를 거부하면 [Lusor API keys](https://app.lusor.ai/settings/api-keys?utm_source=rex&utm_medium=integration&utm_campaign=lusor-phones)에서 새 키를 발급하세요.
- **창이 잘못된 위치에 열림.** 셸에 `REX_BLOCK`이 설정되어 있는지 확인하거나 `-b <blockId>`를 명시적으로 전달하세요.
