[English](README.md) | **한국어**

# Mastra + Lusor

Mastra `Agent`를 `@mastra/mcp`를 통해 Lusor의 원격 MCP 서버(`https://mcp.lusor.ai/mcp`)에 연결하고, `@lusor/sdk`를 기반으로 하는 타입 지정된 `@mastra/core` 도구를 함께 사용합니다.

## 사전 준비

- Node 20 이상
- [app.lusor.ai](https://app.lusor.ai)의 **API keys**에서 발급받은 Lusor API 키
- **Phones**에 연결된 휴대폰 (직접 페어링한 iPhone 또는 Android 휴대폰, 또는 Lusor Cloud Phone)
- 기본 `openai/gpt-4o-mini` 모델 라우터 설정을 위한 OpenAI API 키 (`OPENAI_API_KEY`)

## 실행

```bash
npm install
OPENAI_API_KEY="sk-..." LUSOR_API_KEY="lusor_..." npm start
```

첫 번째 인자로 사용자 지정 작업을 전달하거나, `LUSOR_DEVICE_ID`를 설정해 특정 휴대폰을 대상으로 지정할 수 있습니다:

```bash
OPENAI_API_KEY="sk-..." LUSOR_API_KEY="lusor_..." npm start -- "Open Settings and tell me the phone model."
```

## 타입 검사

```bash
npm run typecheck
```
