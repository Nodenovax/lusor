[English](README.md) | **한국어**

# OpenAI Agents SDK + Lusor

Streamable HTTP MCP(`https://mcp.lusor.ai/mcp`)를 통해 OpenAI Agents SDK 에이전트를 Lusor에 연결하고, 타입이 지정된 `@lusor/sdk` 스크레이프 도구를 함께 사용합니다.

## 사전 준비

- Node 20 이상
- [app.lusor.ai](https://app.lusor.ai)의 **API keys**에서 발급받은 Lusor API 키
- **Phones**에 연결된 휴대폰(직접 페어링한 iPhone 또는 Android 휴대폰, 또는 Lusor Cloud Phone)
- OpenAI API 키(`OPENAI_API_KEY`)

## 실행

```bash
npm install
OPENAI_API_KEY="sk-..." LUSOR_API_KEY="lusor_..." npm start
```

첫 번째 인자로 사용자 지정 작업을 전달하거나, `LUSOR_DEVICE_ID`를 설정해 특정 휴대폰을 대상으로 지정할 수 있습니다:

```bash
OPENAI_API_KEY="sk-..." LUSOR_API_KEY="lusor_..." npm start -- "Read app://settings/general/about and summarize the device info."
```

## 타입 검사

```bash
npm run typecheck
```
