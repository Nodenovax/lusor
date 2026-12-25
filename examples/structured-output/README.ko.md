[English](README.md) | **한국어**

# 구조화된 출력

JSON Schema로 실행을 시작하고 결과를 타입이 지정된 JSON으로 다시 읽어옵니다. 여기서는 에이전트가 설정에서 휴대폰의 모델, 소프트웨어 버전, 배터리 잔량을 읽습니다.

```bash
npm install
LUSOR_API_KEY=lusor_... npm start
```

```text
Session f49c6c2a69f347e8 started on Lusor Phone
{
  "model": "SM-A166P",
  "batteryPercent": 100,
  "softwareVersion": "15"
}
Model SM-A166P, software version 15, battery 100%.
```

동작 방식:

1. 스키마를 `phone.sessions.create()`에 `schema`로 전달하면, 에이전트 없이 한 대의 휴대폰에서 실행이 시작됩니다. `lusor.devices.list()`는 각 휴대폰에 대한 핸들을 반환합니다.
2. 핸들인 `lusor.session(run.id)`를 통해 실행이 끝날 때까지 기다린 다음, 스키마와 일치하는 `session.output`을 읽습니다.

스키마의 각 필드에 설명을 적어 두세요. 에이전트가 그 설명을 읽습니다.

문서: [구조화된 출력](https://docs.lusor.ai/agents/structured-output)
