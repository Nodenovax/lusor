[![Lusor demo: turn mobile apps into agent-ready data and act on a real iPhone](.github/assets/lusor-demo.gif)](https://github.com/user-attachments/assets/de5c5705-5ec2-48ab-b1e8-5ccf006c7cf6) <!-- gif-preview -->

<p align="center">
  <a href="https://docs.lusor.ai"><img src="https://img.shields.io/badge/docs-docs.lusor.ai-111111" alt="Docs"></a>
  <a href="https://www.npmjs.com/package/@lusor/sdk"><img src="https://img.shields.io/npm/v/@lusor/sdk?color=111111&label=%40lusor%2Fsdk" alt="@lusor/sdk on npm"></a>
  <a href="https://www.npmjs.com/package/lusor-ai"><img src="https://img.shields.io/npm/v/lusor-ai?color=111111&label=lusor-ai" alt="lusor-ai on npm"></a>
  <a href="NOTICE"><img src="https://img.shields.io/badge/license-MIT-111111" alt="MIT license"></a>
  <a href="https://github.com/lusor-ai/lusor"><img src="https://img.shields.io/github/stars/lusor-ai/lusor?style=flat&color=111111" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://x.com/lusor_ai"><img src="https://img.shields.io/badge/Follow%20on%20X-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow on X"></a>
  <a href="https://discord.gg/9tET4gQPV4"><img src="https://img.shields.io/badge/Join%20the%20Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Join the Discord"></a>
</p>

[English](README.md) · **한국어**

**Claude, ChatGPT, Cursor, Codex, Grok, Hermes, Pi 같은 AI 클라이언트나 `@lusor/sdk`, `npx lusor-ai` 코드로 실제 iPhone과 Android 앱을 제어하고 데이터를 읽습니다.** 시뮬레이터는 직접 빌드한 앱을 테스트할 때 씁니다. Lusor는 실제 사용자가 쓰는 앱을 다룹니다. iOS 시뮬레이터에는 App Store 설치 앱이나 로그인된 실제 사용자 상태가 없지만, Lusor는 본인 폰이나 클라우드의 Lusor Phone에서 실제 iOS와 Android 앱을 스크랩하고 크롤링하며 조작합니다. 흐름이 정해진 작업은 Playwright 스타일의 결정적 `page.*` 스크립트로 빠르게 실행하고, 화면이 바뀔 때만 AI 에이전트로 전환하며, Android Chrome에는 CDP로 Playwright를 직접 연결할 수 있습니다.

| 시작 방법 | 명령어 또는 URL |
| --- | --- |
| 오픈소스 로컬 CLI (MIT) | `npx lusor-ai` |
| 무료 본인 폰 Remote MCP | `https://mcp.lusor.ai/mcp` |
| Kits 및 App Skills 설치 | `npx skills add lusor-ai/lusor` |

- **MIT 오픈소스 로컬 Android CLI.** Lusor 계정이나 Mac 없이 Wi-Fi (`adb connect` 및 무선 디버깅), USB `adb`, Android 에뮬레이터로 `npx lusor-ai`를 실행합니다.
- **MIT 오픈소스 로컬 iPhone CLI.** Mac과 Xcode에서 Lusor WebDriverAgent 러너를 띄워 격리 터널 (`--wda-url`, 암호화된 CoreDevice 터널 또는 SSH 루프백 포워딩), USB `iproxy`, iOS 시뮬레이터로 본인 iPhone을 제어합니다. 공유 Wi-Fi LAN 바인딩은 거부됩니다.
- **무료 본인 폰 Remote MCP.** `https://mcp.lusor.ai/mcp`로 Claude, ChatGPT, Cursor, Codex, Grok, Hermes, Pi에 본인 iPhone과 Android를 연결합니다. 무료 플랜은 월 포함 크레딧과 플랜 한도를 제공하며(초과 사용 기본 꺼짐), 본인 폰에서는 클라우드 폰 시간이 차감되지 않습니다.
- **개인 iPhone 페어링.** iOS 27에서는 TestFlight 베타 앱으로 PC 없이 Wi-Fi 페어링이 가능하며(Lusor 계정 필요), iOS 17부터 26까지는 Lusor for Mac으로 페어링합니다. Android는 Lusor Launcher로 연결합니다.
- **선택형 전용 클라우드 폰 (Lusor Cloud).** 로컬 기기 없이 호스팅된 미국/클라우드 Android(대당 월 $40)와 Cloud iPhone을 사용할 수 있습니다(Lusor 계정 및 플랜 필요).
- **옵트인 로컬 녹화.** 로컬 CLI는 `--record` 플래그를 넘길 때만 `recording.mp4`와 `steps.json`을 로컬 머신에 저장합니다.
- **AndroidWorld 벤치마크.** 2026년 11월 9일 프로덕션 Lusor 빌드 기준으로 Mobilerun 채점기 116/116, Google 원본 채점기 114/116을 기록했습니다(작업당 중앙값 48.2초, 전체 116개 작업 모델 비용 $2.95). [AndroidWorld 결과 보기](https://lusor.ai/benchmarks/androidworld). 이 저장소의 오픈소스 CLI와 로컬 러너는 별도 벤치마크를 측정하지 않았습니다.

[문서](https://docs.lusor.ai) · [llms.txt](https://docs.lusor.ai/llms.txt) · [실제 폰에서 Playwright 쓰기](https://docs.lusor.ai/playwright) · [도구 비교](#다른-도구와의-비교)

새 릴리스 소식을 받으려면 이 저장소에 Star를 눌러 두세요.

## AI 에이전트로 1분 셋업 (프롬프트 1개)

Claude Code, Codex, Cursor, ChatGPT, Grok, Hermes, OpenCode, Pi에 아래 프롬프트를 그대로 붙여 넣으세요.

```text
내 iPhone 또는 Android에 Lusor를 설정해 줘. https://lusor.ai/agent-onboarding/SKILL.md 문서를 읽고, 로컬 CLI 또는 Lusor MCP로 폰을 연결하는 과정을 안내한 다음, 설정(Settings) 화면을 한 번 읽어 연결을 확인해 줘. 설정 파일을 바꾸거나 크레딧을 쓰기 전에는 먼저 물어봐 줘.
```

전체 안내: [onboarding.md](onboarding.md) · [lusor.ai/agent-onboarding/SKILL.md](https://lusor.ai/agent-onboarding/SKILL.md)

## Pi 런타임 기반 아키텍처

Lusor는 [Pi](https://pi.dev) 코딩 에이전트 런타임 (`@earendil-works/pi-coding-agent`) 위에서 동작합니다. 하나의 공유 `InteractEngine`이 코딩 에이전트, `@lusor/sdk`, `npx lusor-ai`를 결정적 `page.*` 스크립트, 세대별 `{ ref, seq }` 스냅샷 참조, 실제 Android 및 iPhone 드라이버와 연결합니다. 자세한 구조는 [lusor.ai/blog/built-on-pi](https://lusor.ai/blog/built-on-pi)에서 확인할 수 있습니다.

```text
코딩 에이전트 / @lusor/sdk / npx lusor-ai
  -> Pi 에이전트 루프 + InteractEngine
  -> page.* 스크립트 + 세대별 { ref, seq } 스냅샷 참조
  -> Android 드라이버 (Wi-Fi, USB, 에뮬레이터) | iPhone 드라이버 (격리 터널 WDA, USB, 시뮬레이터)
  -> 또는 Lusor Cloud (호스팅 Android/iPhone, Vault, SMS/Agent Mail, Lusor Internet)
```

## 회원가입 없이 본인 폰에서 바로 시작 (로컬 CLI)

Lusor 계정 없이 내 컴퓨터에서 실제 폰을 바로 제어할 수 있습니다. 로컬 제어는 Android의 Wi-Fi (`adb connect` 및 무선 디버깅), USB `adb`, Android 에뮬레이터와 iPhone의 Mac + Xcode WebDriverAgent 격리 터널 (`--wda-url`, 예: 암호화된 CoreDevice 터널 또는 SSH 루프백 포워딩), USB `iproxy`, iOS 시뮬레이터를 모두 지원합니다.

결정적 `--direct`, `--code`, `--code-file` 실행과 `scrape`는 모델 API 키가 필요 없습니다. 자연어 `run`과 `interact --prompt`를 쓸 때만 본인의 모델 키를 설정합니다.

```bash
# 1. 연결된 Android 폰과 iPhone WDA 러너 목록 확인
npx lusor-ai devices

# 2. 모델 키 없이 앱 화면을 Markdown으로 읽기
npx lusor-ai scrape app://settings --formats markdown

# 3. 세대별 { ref, seq } 스냅샷 참조로 화면을 읽고 요소 탭하기
ID=$(npx lusor-ai interact app://settings --direct '[{"type":"state"}]' | jq -r .id)
npx lusor-ai interact --id "$ID" --direct '{"type":"tap","ref":"e2","seq":1}' --formats markdown

# 4. Playwright 스타일 page.* 스크립트 실행 (--code 또는 --code-file)
npx lusor-ai interact --id "$ID" --code 'const snap = await page.snapshot(); return snap.elements.length;'
printf 'const snap = await page.snapshot();\nreturn snap.elements.slice(0, 5).map((e) => e.text);\n' | npx lusor-ai interact --id "$ID" --code-file -
npx lusor-ai interact --id "$ID" --stop
```

`npx lusor-ai devices` 출력 예시:

```json
[
  {
    "serial": "emulator-5554",
    "state": "device",
    "model": "sdk_gphone64_arm64",
    "product": "sdk_gphone64_arm64",
    "device": "emu64a"
  }
]
```

`npx lusor-ai scrape app://settings --formats markdown` 출력 예시:

```json
{
  "status": "completed",
  "markdown": "# Settings\n- **Network & internet**: Mobile, Wi-Fi, hotspot\n- **Connected devices**: Bluetooth, pairing\n- **Apps**: Assistant, recent apps, default apps\n- **Battery**: 100%\n- **Display & touch**: Dark theme, font size, brightness",
  "metadata": {
    "url": "app://settings",
    "sourceURL": "app://settings",
    "title": "Settings",
    "app": "com.android.settings",
    "screensRead": 2,
    "reachedEnd": true,
    "durationMs": 4120
  },
  "error": null
}
```

### Android Chrome CDP (Playwright 연결)

Android 폰에서 실행 중인 Chrome의 DevTools Protocol을 로컬 포트로 포워딩해 Playwright를 그대로 붙일 수 있습니다.

```bash
npx lusor-ai browser
```

## AI 코딩 에이전트 및 MCP 클라이언트 연결

한 줄 명령으로 모든 Lusor Kits와 App Skills를 코딩 에이전트에 설치할 수 있습니다.

```bash
npx skills add lusor-ai/lusor
```

본인 iPhone이나 Android를 Claude, ChatGPT, Cursor, Codex, Grok, Hermes, Pi 같은 AI 앱에 연결하려면 Remote MCP 서버(`https://mcp.lusor.ai/mcp`)를 추가하세요. Lusor 계정으로 OAuth 로그인하므로 AI 앱에 API 키를 넘길 필요가 없습니다. 무료 플랜은 월 포함 크레딧과 플랜 한도를 제공하며(초과 사용 기본 꺼짐), 본인 폰 연결에는 클라우드 폰 시간이 차감되지 않습니다. Pi 사용자는 [`packages/pi`](packages/pi)의 MIT 확장 `@lusor/pi-phone-use`를 직접 설치할 수도 있습니다.

| 클라이언트 | 연결 방법 |
| --- | --- |
| [Claude Code](https://docs.lusor.ai/connect/claude) | `claude mcp add --transport http lusor https://mcp.lusor.ai/mcp` |
| [Codex](https://docs.lusor.ai/connect/codex) | `codex mcp add lusor --url https://mcp.lusor.ai/mcp`, 이어서 `codex mcp login lusor` |
| [Pi](https://docs.lusor.ai/connect/pi) | `pi mcp add lusor --url https://mcp.lusor.ai/mcp`, 이어서 `pi mcp login lusor` (또는 `@lusor/pi-phone-use`) |
| [Hermes](https://docs.lusor.ai/connect/hermes) | `hermes mcp add --url https://mcp.lusor.ai/mcp --auth oauth lusor` |
| [Cursor](https://docs.lusor.ai/connect/cursor) | [Cursor에 Lusor 추가](cursor://anysphere.cursor-deeplink/mcp/install?name=lusor&config=eyJ1cmwiOiJodHRwczovL21jcC5sdXNvci5haS9tY3AifQ==) |
| [Claude](https://docs.lusor.ai/connect/claude), [ChatGPT](https://docs.lusor.ai/connect/chatgpt), [Grok](https://docs.lusor.ai/connect/grok) | 커스텀 커넥터 URL에 `https://mcp.lusor.ai/mcp` 입력 |

문서를 직접 읽는 코딩 에이전트에는 [docs.lusor.ai/llms.txt](https://docs.lusor.ai/llms.txt)와 [AI 에이전트용 문서](https://docs.lusor.ai/connect/for-agents)를 연결하세요.

---

## Lusor Kits와 App Skills

이 저장소는 모바일 자동화 지식을 두 개의 MIT 라이선스 레이어로 나눕니다.

- **App Skills ([`skills/`](skills)).** 개별 앱에서 버튼 위치, 검증된 조작 순서, 피해야 할 함정을 간결하게 정리한 내비게이션 매뉴얼입니다.
- **Lusor Kits ([`kits/`](kits)).** 결정적 `page.*` 스크립트, 화면이 달라졌을 때의 Pi 에이전트 폴백, 선언된 권한과 일시정지 게이트, JSON Schema (`output.schema.json`), 실제 폰 검증 결과 (`sample-output.json`)를 하나로 묶은 실행 가능한 작업 단위입니다.

### 제공되는 Kits

| Kit | 권한 | 일시정지 게이트 | 반환 결과 |
| --- | --- | --- | --- |
| [`mobile-qa-checkout`](kits/mobile-qa-checkout) | `read`, `act` | 명시적 요청 없이는 Finish를 누르기 전 Checkout Overview에서 멈춤 | 품목 목록, 소계, 세금, 총액, `finishVisible`, `finishTapped` |
| [`amazon-price-compare`](kits/amazon-price-compare) | `read` | 읽기 전용. 명시적 요청 없이는 장바구니 담기나 주문 금지 | Buy Box 가격, 정가, 평점, 리뷰 수, 신품/중고 오퍼 순위 |
| [`airbnb-stay-finder`](kits/airbnb-stay-finder) | `read` | 읽기 전용. 명시적 요청 없이는 예약이나 호스트 메시지 금지 | 1박 상한가 이하 숙소 목록, 표시 총액 및 1박 가격 |
| [`tiktok-video-research`](kits/tiktok-video-research) | `read` | 읽기 전용. 명시적 요청 없이는 좋아요, 댓글, 팔로우 금지 | 크리에이터 이름, 캡션, 반응 수치, 광고 여부, 구조화된 요약 |
| [`authenticated-purchase`](kits/authenticated-purchase) | `read`, `act`, `transact` | 주문 전 사람 승인 체크포인트 (`awaiting_human`)에서 멈추고, `approve` 전 러너에서 `MAX_TOTAL_USD` 검증. Vault 비밀번호는 모델에 전달되지 않음 | 영수증 요약, 상품가, 세금, 총액, 승인 상태, 녹화 참조 |

### `@lusor/sdk` 2.1.0의 단계적 실행 (`page.*` + 세대별 `{ ref, seq }`)

먼저 결정적 `page.*` 코드와 세대별 `{ ref, seq }` 스냅샷 참조로 빠르게 실행합니다. 단계 도중 화면이 바뀌면 `StaleRefError`가 잘못된 탭을 막아 주므로 `page.snapshot()`을 다시 읽어 재시도할 수 있습니다. 스크립트가 다루지 못하는 레이아웃 변경이 생기면 같은 세션 ID를 그대로 Pi 에이전트에 넘겨 마무리합니다.

```ts
import Lusor from "@lusor/sdk";

const lusor = new Lusor({ apiKey: process.env.LUSOR_API_KEY! });

const checkoutSchema = {
  type: "object",
  properties: {
    status: { type: "string" },
    itemTotalUsd: { type: "number" },
    taxUsd: { type: "number" },
    totalUsd: { type: "number" },
    finishVisible: { type: "boolean" },
    finishTapped: { type: "boolean" },
  },
  required: ["status", "itemTotalUsd", "taxUsd", "totalUsd", "finishVisible", "finishTapped"],
};

const code = `
  const labelOf = (el) => String(el.text || el.desc || "");
  async function tapRef(pattern) {
    const snap = await page.snapshot();
    const target = snap.elements.find((el) => pattern.test(labelOf(el)));
    if (!target?.ref) throw new Error("Missing element: " + pattern);
    try {
      await page.tap({ ref: target.ref, seq: snap.seq });
    } catch (err) {
      if (!String(err?.message ?? "").startsWith("StaleRefError:")) throw err;
      const fresh = await page.snapshot();
      const updated = fresh.elements.find((el) => pattern.test(labelOf(el)));
      if (!updated?.ref) throw err;
      await page.tap({ ref: updated.ref, seq: fresh.seq });
    }
  }
  await tapRef(/add to cart/i);
  await tapRef(/cart/i);
  await tapRef(/checkout/i);
  const overview = await page.snapshot();
  const finishVisible = overview.elements.some((el) => /finish/i.test(labelOf(el)));
  return JSON.stringify({ status: finishVisible ? "passed_to_overview" : "failed", finishVisible, finishTapped: false });
`;

const turn = await lusor.interact("app://com.swaglabsmobileapp", {
  freshLaunch: true,
  code,
  formats: ["markdown"],
});

try {
  let scriptResult: { status?: string } | null = null;
  if (typeof turn.output === "string") {
    try {
      scriptResult = JSON.parse(turn.output) as { status?: string };
    } catch {
      scriptResult = null;
    }
  }

  if (!turn.success || turn.status !== "completed" || scriptResult?.status !== "passed_to_overview") {
    const fallback = await lusor.interact(turn.id, {
      prompt: "Continue to Checkout Overview, read item totals and tax, and stop before tapping Finish.",
      formats: [{ type: "json", schema: checkoutSchema }],
    });
    console.log(fallback.data?.json);
  } else {
    console.log(scriptResult);
  }
} finally {
  await lusor.stopInteraction(turn.id).catch(() => undefined);
}
```

전체 [`mobile-qa-checkout`](kits/mobile-qa-checkout) Kit 러너의 실제 폰 검증 출력은 [`kits/mobile-qa-checkout/sample-output.json`](kits/mobile-qa-checkout/sample-output.json)에서 볼 수 있습니다.

---

## 선택형 전용 클라우드 폰 (Lusor Cloud)

본인 폰으로 시작하고, 무인 배치 실행이나 반복 스케일링, 해외 현지 환경이 필요할 때 [Lusor Cloud (app.lusor.ai)](https://app.lusor.ai)를 선택해 쓸 수 있습니다.

한국 팀의 미국 및 글로벌 진출 워크플로에도 바로 활용할 수 있습니다.
- **K-뷰티, TikTok Shop, Amazon US 운영 및 리서치:** 미국 전용 Cloud Android(대당 월 $40)와 Cloud iPhone, 미국 현지 IP 프록시, 미국 SMS 번호로 크리에이터 피드, 상품 가격, 리뷰, 광고 소재를 실제 모바일 앱 화면 그대로 수집하고 점검합니다.
- **글로벌 모바일 앱/게임 QA:** 한국 오피스에서 별도 해외 단말기나 해외 유심 없이 미국 현지 IP와 GPS, 타임존이 적용된 실제 Android 및 iPhone 환경에서 결제 흐름과 지역별 UI를 반복 검증합니다.

| 기능 | 제공 내용 |
| --- | --- |
| [**전용 Cloud Android 및 Cloud iPhone**](https://docs.lusor.ai/help/lusor-phones) | 호스팅된 미국/클라우드 Android(대당 월 $40)와 Cloud iPhone 인스턴스. 개인 기기 페어링(iOS TestFlight 베타, Lusor for Mac, Android Lusor Launcher)도 같은 워크스페이스에서 함께 관리합니다. |
| [**Lusor Internet 프록시 및 GPS**](https://docs.lusor.ai/phones/internet-and-static-ip) | 국가, 주, 도시, 가정용/모바일 네트워크, ASN 단위로 폰별 출구 IP를 지정합니다. 요청별/예약 회전 IP, 고정 정적 IP, 직접 가져온 SOCKS5 프록시, [GPS 위치 및 타임존](https://docs.lusor.ai/phones/location-and-timezone) 제어를 지원합니다. |
| [**SMS 전화번호 및 Agent Mail**](https://docs.lusor.ai/phones/phone-numbers-and-email) | 비-VoIP 미국 수신 번호 (`real_sim`), `voip` 번호, Agent Mail 인박스를 제공합니다. 수신 SMS와 이메일을 워크스페이스 API로 바로 읽습니다. |
| [**Vault 및 1Password `secrets`**](https://docs.lusor.ai/agents/answer-the-agent#use-saved-secrets) | Lusor Vault나 1Password 서비스 계정에 자격 증명을 저장하고 `secrets`에 이름만 넘깁니다(예: `["amazon.email", "amazon.password"]`). 비밀번호와 OTP가 폰 입력 필드에 직접 입력되므로 모델 컨텍스트에는 값이 노출되지 않습니다. |
| [**Live View, 리플레이, `awaiting_human`**](https://docs.lusor.ai/phones/live-view) | 플랜과 기기에서 지원하는 경우 보기 전용 `liveViewUrl` 링크로 실행 화면을 실시간 확인하고, 영상 녹화와 단계별 타임라인을 재생합니다. 결제가 필요한 지점 등에서는 `awaiting_human` (`hitl_requested`)으로 일시정지해 `session.answer()`나 Lusor 앱에서 승인할 수 있습니다. |
| [**비용 상한 (`maxCredits`) 및 패스코드 차단**](https://docs.lusor.ai/billing/credits-and-minutes) | `agent()` 호출에 `maxCredits`를 지정해 AI, 클라우드 폰 시간, 녹화 총비용을 제한합니다(`stopReason: "credit_limit_reached"`). 기기 패스코드와 Face ID 프롬프트는 자동으로 거부됩니다. |
| [**App-data API 및 에이전트**](https://docs.lusor.ai/core/overview) | 단일 호출 `agent()`, `scrape()`, `map()`, `crawl()`, `interact()`(code, direct, prompt 턴), JSON Schema 구조화 출력, 영구 이름 지정 에이전트를 제공합니다. 영상 앱 `search()`는 활성화된 워크스페이스에서 사용할 수 있습니다. |

### Cloud SDK 빠른 시작

[app.lusor.ai](https://app.lusor.ai)의 **API keys**에서 키를 발급하고 **Phones**에서 폰을 연결한 뒤 `@lusor/sdk`를 설치합니다.

```bash
npm install @lusor/sdk
export LUSOR_API_KEY="lusor_..."
```

```ts
import Lusor from "@lusor/sdk";

const lusor = new Lusor({ apiKey: process.env.LUSOR_API_KEY! });

const task = await lusor.agent({
  prompt: "Open Settings, open About, and read the OS version and model.",
  maxCredits: 100,
  schema: {
    type: "object",
    properties: {
      version: { type: "string" },
      model: { type: "string" },
    },
    required: ["version", "model"],
  },
});

console.log(task.status, task.data, task.recordingUrl);
```

자세한 SDK API(`scrape()`, `map()`, `crawl()`, `interact()`, `lusor.device(id)`, `agents.create`, Vault `secrets`)는 [`packages/sdk/README.md`](packages/sdk/README.md)와 [`examples`](examples), [`kits`](kits)에서 확인할 수 있습니다.

---

## 다른 도구와의 비교

| 프레임워크 | 에이전트 런타임 및 결정적 SDK | Playwright 스타일 `page.*` 및 참조 (Android + iOS) | 앱 데이터 및 영상 추출 | 주 용도 |
| --- | --- | --- | --- | --- |
| **Lusor** | 지원. Pi 런타임과 `@lusor/pi-phone-use`, 같은 `InteractEngine` 기반의 결정적 `--code` / `--direct` 및 `@lusor/sdk`. | 지원. Android와 iOS 모두에서 `page.getByText`, `page.getByLabel`, `page.getByTestId`, `page.snapshot()`, `StaleRefError` 기반 세대별 `{ ref, seq }` 제공. | 지원. 로컬 `scrape`, `crawl`, `--formats video`(iPhone ReplayKit H.264 및 앱 오디오, Android 영상 클립). `--cloud`에서 `map` 및 영상 앱 `search()` 추가. | 모바일 앱 데이터 추출 및 폐쇄 루프 에이전트 자동화 |
| **Callstack `agent-device`** | 미지원. 디바이스 드라이버 CLI, MCP 서버, Node 클라이언트 제공(에이전트 런타임 및 codemode 없음). | 부분 지원. `@e2` 접근성 참조와 `--settle` diff 제공, Playwright `page.*` 대신 독자 Node API 사용. | 미지원. `scrape`, `crawl`, `map`, 영상/오디오 추출 없음. | 코딩 에이전트 QA, React Native 디버깅, CI 검증 |
| **Mobilerun (`droidrun/mobilerun`)** | 부분 지원. 커스텀 Python 에이전트 확장과 원시 좌표 JSONL 매크로 리플레이 제공. | 미지원. 독자 Python 호출(`phone.tap_text()`, `agent.do()`)과 원시 좌표 리플레이. | 부분 지원. 프롬프트 기반 Pydantic `output=` 추출 지원. `scrape`, `crawl`, `map`, 영상 추출 없음. | 범용 모바일 에이전트 및 클라우드 폰 플릿 |
| **Mobile Next `mobile-mcp`** | 미지원. 경량 MCP 서버와 터미널 미러링 제공(에이전트 런타임 및 결정적 SDK 없음). | 미지원. 좌표 클릭과 요소 참조 중심, Playwright `page.*` API 없음. | 부분 지원. 화면 녹화, 로그, 크래시 리포트 지원. `scrape`, `crawl`, `map`, 구조화 앱 데이터 추출 없음. | 실기기 및 시뮬레이터용 최소 MCP 브리지 |
| **Midscene.js** | 미지원. 비전 기반 YAML/JS E2E 테스트 러너(접근성 트리 미사용). | 모바일 미지원. 웹에서는 Playwright를 감싸지만 모바일은 스크린샷 기반 `act`, `tap`, `query` 사용. | 부분 지원. `query()`로 현재 화면 1장 읽기 가능. `scrape`, `crawl`, `map`, 영상 추출 없음. | 비전 기반 E2E UI 테스트 |
| **Minitap `mobile-use`** | 미지원. Docker 기반 Python LangGraph 에이전트 루프(결정적 SDK 없음). | 미지원. 자연어 CLI 프롬프트 인터페이스. | 부분 지원. 프롬프트 기반 `--output-description` JSON 출력. `scrape`, `crawl`, `map`, 영상 추출 없음. | 자연어 모바일 작업 에이전트 |

---

## 오픈소스 vs Lusor Cloud

| 영역 | 이 저장소의 오픈소스 (MIT, AGPL-3.0, BSD-3-Clause) | Lusor Cloud ([app.lusor.ai](https://app.lusor.ai)) |
| --- | --- | --- |
| CLI, SDK, Kits | `npx lusor-ai` CLI (MIT), `@lusor/sdk` (MIT), Python `lusor` SDK (MIT), `@lusor/pi-phone-use` (MIT), `kits/` (MIT), `skills/` (MIT), `examples/` (MIT) | 호스팅 Lusor API 및 Remote MCP 서버 (`https://mcp.lusor.ai/mcp`) |
| 기기 연결 | 로컬 Android Wi-Fi (`adb connect` 및 무선 디버깅), USB `adb`, Android 에뮬레이터. 로컬 iPhone 격리 터널 WDA (`--wda-url`), USB `iproxy`, iOS 시뮬레이터. `--cloud` 클라이언트 | 호스팅 Cloud Android 및 Cloud iPhone 플릿, Xcode 없는 개인 기기 페어링(TestFlight iPhone 앱, Lusor for Mac, Lusor Launcher) |
| 화면 읽기 및 크롤링 | 로컬 UI 트리 읽기 (`--read tree`), BYOK `--read hybrid` 및 `--read screen`, 멀티페이지 로컬 크롤 (`packages/local`), 중립 기본 화면 판별기 | 튜닝된 하이브리드 및 비전 화면 읽기, `map` 앱 인덱스, 영상 앱 `search` |
| 영상 및 녹화 | 로컬 `recording.mp4` 및 `steps.json` (`--record`), iPhone ReplayKit H.264 및 앱 오디오 스트림, 단일 폰 BYOK `scrape`, `crawl`, `interact --formats video` | 호스팅 WebRTC Live View, 호스팅 리플레이, 멀티 폰 실시간 영상 스크래핑 |
| 보안, 메시징, 네트워킹 | 로컬 Android Chrome Playwright CDP (`lusor browser`), Rex 폰 패널 (`lusor rex`) | Lusor Vault 및 1Password `secrets`, 비-VoIP 미국 SMS 번호, Agent Mail, Lusor Internet(지역/회전/고정 IP, BYOP SOCKS5), GPS 제어, `maxCredits`, 워크스페이스 과금 |

---

## 로컬 실행 상세 (Android 및 iPhone)

### 요구 사항

- **런타임:** Node 22.19 이상 또는 [Bun](https://bun.sh). Bun 환경에서는 `bunx --bun lusor-ai`를 사용하고, 전역 설치는 `npm install -g lusor-ai`로 `lusor` 명령을 추가합니다.
- **Android:** `PATH`에 `adb`가 있어야 하며, Wi-Fi (`adb connect` 또는 무선 디버깅), USB `adb`, Android 에뮬레이터 중 어떤 방식이든 연결할 수 있습니다.
- **iPhone:** Mac과 Xcode에서 [`apps/ios-wda`](apps/ios-wda)의 Lusor WebDriverAgent 러너를 빌드해 격리 터널 (`--wda-url`, 암호화된 CoreDevice 터널 또는 SSH 루프백 포워딩), USB `iproxy`, 또는 iOS 시뮬레이터로 연결합니다.
- **모델 키 (에이전트 실행 시):** `run`과 `interact --prompt`에만 필요합니다. 기본 모델은 `deepseek/deepseek-flash` (`DEEPSEEK_API_KEY`)이며, `--model anthropic/claude-sonnet-4-6`과 `ANTHROPIC_API_KEY`처럼 다른 공급자를 지정할 수 있습니다.

```bash
export DEEPSEEK_API_KEY="sk-..."

# 에이전트 작업을 실행하고 로컬에 recording.mp4와 steps.json 저장
npx lusor-ai run "Open Settings and tell me which Android version this phone runs." --record

# UI 트리와 스크린샷을 본인 비전 모델에 함께 전달 (--read hybrid)
export ANTHROPIC_API_KEY="sk-ant-..."
npx lusor-ai run "Which colour is the Settings icon?" --read hybrid --model anthropic/claude-sonnet-4-6

# 앱 페이지를 Markdown과 스크린샷으로 저장
npx lusor-ai scrape app://settings --read hybrid --formats markdown,screenshot

# Settings와 하위 페이지를 최대 3페이지까지 크롤링
npx lusor-ai crawl app://settings --limit 3

# 본인 비전 모델과 Whisper 호환 전사 API로 TikTok 영상 5개 분석
export OPENAI_API_KEY="sk-..."
npx lusor-ai crawl app://tiktok --formats video --limit 5
```

읽기 모드별 동작:
- `--read tree` (로컬 기본값): 실제 UI 트리와 `{ ref, seq }` 스냅샷 참조를 사용합니다.
- `--read hybrid` (BYOK): 실제 UI 트리와 `{ ref, seq }` 참조에 PNG 스크린샷과 미라벨 요소용 `{ x, y }` 좌표를 함께 제공합니다.
- `--read screen` (BYOK): 원시 PNG 스크린샷과 `{ x, y }` 좌표만 사용합니다(파싱된 요소 목록과 참조 없음).

모든 플래그와 `interact --code`, `--code-file`, `--direct`, 영상 스크래핑 옵션은 [`packages/cli/README.md`](packages/cli/README.md)에 정리되어 있습니다.

### iPhone 및 iOS 시뮬레이터 연결

1. Mac과 Xcode에서 [`apps/ios-wda/README.md`](apps/ios-wda/README.md) 절차에 따라 Lusor WebDriverAgent 러너를 빌드하고 `xcodebuild test-without-building`으로 실행합니다.
2. 격리 터널(암호화된 CoreDevice 터널 또는 SSH 루프백 포워딩), USB `iproxy 8100 8100` (libimobiledevice), 또는 iOS 시뮬레이터의 `http://127.0.0.1:8100`으로 러너에 연결합니다. 공유 Wi-Fi LAN 바인딩은 거부됩니다.
3. `--wda-url` 플래그를 넘기거나 `LUSOR_WDA_URL` 환경 변수를 지정합니다.

```bash
export LUSOR_WDA_URL=http://127.0.0.1:8100
npx lusor-ai devices --wda-url "$LUSOR_WDA_URL"
npx lusor-ai run "Open Settings and turn on dark mode" --wda-url "$LUSOR_WDA_URL" --record
npx lusor-ai scrape app://settings
```

`iproxy`로 iPhone 녹화나 `--formats video`를 쓰려면 8100 포트와 함께 9300, 9301, 9302 포트를 포워딩하고 `PATH`에 `ffmpeg`를 설치하세요.

### 저장소 클론 후 직접 실행

```bash
git clone https://github.com/lusor-ai/lusor.git
cd lusor
(cd packages/local && bun install) && (cd apps/agent-service && bun install)
cd apps/agent-service

bun run src/lusor-local.ts devices
bun run src/lusor-local.ts run "Open Settings and tell me which Android version this phone runs."
bun run src/lusor-local.ts crawl app://settings --limit 3
```

---

## 저장소 패키지 구성

| 경로 | 설명 | 라이선스 |
| --- | --- | --- |
| [`packages/cli`](packages/cli) | 로컬 폰 및 `--cloud` 실행을 위한 CLI (`npx lusor-ai`, `bunx --bun lusor-ai`, 전역 `lusor`). | MIT |
| [`packages/local`](packages/local) | 로컬 Android `adb` 드라이버, iPhone WDA 드라이버, UI 트리 리더, `InteractEngine`, 크롤 워커, 로컬 녹화기 (`@lusor/local`). | MIT |
| [`apps/agent-service`](apps/agent-service) | Pi 기반 Lusor 폰 에이전트 러너, 기기 도구, 스크랩/크롤 러너, `lusor-local`. | MIT |
| [`packages/sdk`](packages/sdk) | OpenAPI 스펙 기반 TypeScript 클라이언트 (`@lusor/sdk`). | MIT |
| [`packages/sdk-python`](packages/sdk-python) | 스네이크 케이스 Python 클라이언트 (`lusor`). | MIT |
| [`packages/format`](packages/format) | 화면 요소를 모델용 압축 텍스트로 직렬화하는 패키지 (`@lusor/format`). | MIT |
| [`packages/pi`](packages/pi) | 로컬 CLI와 Lusor Cloud에서 화면 읽기, 크롤링, 영상 검색, 에이전트 실행을 제공하는 [Pi](https://pi.dev) 확장 (`@lusor/pi-phone-use`). | MIT |
| [`apps/ios-wda`](apps/ios-wda) | Appium WebDriverAgent v16.5.0 기반 Lusor WebDriverAgent 러너. | BSD-3-Clause |
| [`apps/shared-adb-lib`](apps/shared-adb-lib) | `apps/ios-wda` 실행 전 명령 필드와 텍스트를 차단 목록으로 검사하는 Rust 라이브러리. | MIT |
| [`kits`](kits) | `SKILL.md`, `@lusor/sdk` 러너, JSON Schema, 검증된 샘플 출력이 포함된 실행형 자동화 작업. | MIT |
| [`skills`](skills) | 앱별 조작 방법을 정리한 Markdown 내비게이션 가이드. | MIT |
| [`skills-unverified`](skills-unverified) | 실제 폰 검증 전 커뮤니티 및 초안 앱 스킬. | MIT |
| [`examples`](examples) | `@lusor/sdk` 2.1.0 기반 TypeScript 실행 예제. | MIT |
| [`integrations/rex`](integrations/rex) | macOS Superlogical Rex 안에서 로컬 Android, iPhone, Lusor Cloud 화면을 보고 제어하는 폰 패널 (`rexphone`). | MIT |
| [`benchmarks/androidworld`](benchmarks/androidworld) | 2026년 11월 9일 AndroidWorld 프로덕션 벤치마크 근거 자료. | MIT |

## 벤치마크 데이터

2026년 11월 9일 AndroidWorld 프로덕션 실행 결과는 모두 공개되어 있어 누구나 검증할 수 있습니다.

- [전체 결과 요약](https://lusor.ai/benchmarks/androidworld) (두 채점기 점수, 소요 시간, 비용)
- [116개 전체 작업 목록](https://lusor.ai/benchmarks/androidworld/tasks) (작업별 결과, 단계, 영상)
- [lusor-ai/androidworld](https://github.com/lusor-ai/androidworld) (평가 방법, 작업별 결과, 단계 데이터)

116/116 점수는 DeepSeek V4.1 Flash (low effort)를 사용한 2026년 11월 9일 프로덕션 Lusor 빌드 측정 결과입니다. 이 저장소의 오픈소스 CLI와 로컬 러너는 별도 릴리스이며 벤치마크 대상이 아닙니다.

## 리소스

- [공식 문서](https://docs.lusor.ai)
- [Pi 기반 아키텍처 블로그](https://lusor.ai/blog/built-on-pi)
- [API 레퍼런스](https://docs.lusor.ai/api-reference/introduction)
- [SDK 변경 이력](packages/sdk/CHANGELOG.md)
- [도움말 센터](https://docs.lusor.ai/help)

## 기여 및 책임 있는 사용

새 Kits와 App Skills 기여를 포함해 이슈와 PR을 환영합니다. 기여 전 [CONTRIBUTING.md](CONTRIBUTING.md)를 확인하고, 보안 취약점 제보는 [SECURITY.md](SECURITY.md)를 참고해 주세요.

Lusor는 본인이 사용할 권한이 있는 계정과 앱에서만 사용해야 하며, 각 앱의 이용약관을 준수해야 합니다. 보안 장치 우회, 요청 제한 우회, 이용약관 위반 목적의 스킬이나 PR은 받지 않습니다.

## 라이선스 및 NOTICE

저장소 루트, `packages/cli`, `packages/local`, `apps/agent-service`, `packages/sdk`, `packages/sdk-python`, `packages/pi`, `packages/format`, `apps/shared-adb-lib`, `integrations/*`, `plugins`, `examples`, `challenges`, `skills`, `kits`, `skills-unverified`, `benchmarks`, `docs`는 **MIT License**로 배포됩니다([LICENSE](LICENSE)). `apps/ios-wda`는 Appium WebDriverAgent 포크로 [`apps/ios-wda/LICENSE`](apps/ios-wda/LICENSE)의 **BSD 3-Clause License**를 따릅니다. 서드파티 코드를 포함한 저장소 전체 라이선스 목록은 [NOTICE](NOTICE)에서 확인할 수 있습니다.

---

[Website](https://lusor.ai) · [Docs](https://docs.lusor.ai) · [Discord](https://discord.gg/9tET4gQPV4) · [X](https://x.com/lusor_ai) · [Privacy](https://lusor.ai/privacy) · [Terms](https://lusor.ai/terms)
