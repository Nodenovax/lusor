[English](README.md) | **한국어**

# Claude Agent SDK + Lusor

Claude Agent SDK를 Lusor의 원격 MCP 서버(`https://mcp.lusor.ai/mcp`)와 `@lusor/sdk` 기반의 인프로세스 SDK 도구에 연결합니다.

## 사전 준비

- Node 20 이상
- [app.lusor.ai](https://app.lusor.ai)의 **API keys**에서 발급받은 Lusor API 키
- **Phones**에 연결된 휴대폰 (직접 페어링한 iPhone 또는 Android 휴대폰, 또는 Lusor Cloud Phone)
- Anthropic API 키 (`ANTHROPIC_API_KEY`)

## 실행

```bash
npm install
ANTHROPIC_API_KEY="sk-ant-..." LUSOR_API_KEY="lusor_..." npm start
```

첫 번째 인자로 사용자 지정 프롬프트를 전달하거나, `LUSOR_DEVICE_ID`를 설정해 특정 휴대폰을 지정할 수 있습니다:

```bash
ANTHROPIC_API_KEY="sk-ant-..." LUSOR_API_KEY="lusor_..." npm start -- "Open Settings and report the battery level."
```

## 타입 검사

```bash
npm run typecheck
```
