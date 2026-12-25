[English](README.md) | **한국어**

# 에이전트 실행하기

연결된 휴대폰 중 하나에 에이전트로 작업을 맡기고, 실행이 끝날 때까지 기다린 뒤 에이전트의 답변과 실행 녹화 링크를 출력합니다.

```bash
npm install
LUSOR_API_KEY=lusor_... npm start
LUSOR_API_KEY=lusor_... npm start -- "Open Settings and tell me the battery level."
```

```text
Phone: Lusor Phone (android)
Session d935cb0dcfcdb308 started: Open Settings and tell me the battery level.
Status: completed
Answer: The battery is at 100%, and Settings shows the phone as charged.
Recording: https://…/segment-000.mp4?…
```

동작 방식:

1. 연결된 첫 번째 휴대폰을 선택하거나, `LUSOR_DEVICE_ID`에 지정된 휴대폰을 선택합니다.
2. 휴대폰의 에이전트("SDK example"과 휴대폰 id의 앞부분)를 재사용합니다. 첫 실행 시 생성하며, `lusor.agents.turns.create()`로 작업을 보내고 이때 시작된 실행의 핸들을 반환받습니다. 에이전트는 연결된 휴대폰에서 동작하므로 휴대폰마다 각자의 에이전트를 가집니다. 같은 `Idempotency-Key`로 요청을 다시 보내도 두 번째 실행이 시작되지 않습니다.
3. 실행이 끝날 때까지 실행의 `status()`를 폴링한 다음, `get()`으로 결과를 읽습니다.
4. 에이전트가 질문을 하기 위해 멈추면(`awaiting_human`), 질문을 출력합니다. 실행의 `answer()`로 답하거나 Lusor 앱에서 답할 수 있습니다.
5. 실행의 `recording()`에서 녹화 링크를 출력합니다. 링크는 만료되므로 필요할 때 새로 가져오세요.

문서: [턴 보내기](https://docs.lusor.ai/agents/send-a-turn) · [에이전트에게 답하기](https://docs.lusor.ai/agents/answer-the-agent)
