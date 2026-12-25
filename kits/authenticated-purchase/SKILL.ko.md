---
name: authenticated-purchase
description: "모델에 노출되지 않는 워크스페이스 Vault 비밀 값으로 쇼핑 앱에서 인증된 구매를 진행하며, 주문 전에 반드시 사용자의 승인을 받기 위해 멈춘 뒤 승인 시에만 주문합니다."
capabilities: [read, act, transact]
keywords: [purchase, checkout, vault, secrets, hitl, human-approval, transact, 구매, 결제, 볼트, 시크릿, 사람 승인, 거래]
platform: [android, ios]
---

# 인증된 구매

Lusor Vault 비밀 값(`secrets: ["<slug>.<field>"]`)을 사용해 자격 증명 값이 모델 컨텍스트에 전혀 들어가지 않도록 하면서 쇼핑 앱에 로그인하고 결제 화면까지 진행합니다. 주문을 확정하기 직전 `awaiting_human` (`hitl_requested`) 상태에서 멈추며, `session.answer()`를 통해 사용자가 명시적으로 승인한 경우에만 주문을 완료합니다.

## 권한과 멈추는 조건

- **권한:** `read`, `act`, `transact`
- **비밀 값 격리:** 워크스페이스 Vault 참조를 `phone.sessions.create({ secrets })`로 전달합니다. 비밀 값은 폰에 직접 입력되며 프롬프트로 전송되거나 모델에 노출되지 않습니다.
- **멈추는 조건:** `Place your order`를 탭하기 전에 반드시 사용자의 승인을 받습니다. 러너는 `session.events()`에서 `hitl_requested` 이벤트를 읽고, 주변 설명 문구나 추가 키가 없는 순수 USD JSON `checkout_approval` 객체(`type`, `currency`, `item`, `itemPriceUsd`, `taxUsd`, `totalUsd`)를 요구합니다. 그런 다음 `totalUsd`를 `MAX_TOTAL_USD`와 대조해 검증하고 확인된 상품, 가격, 세금, 총액을 표시하며, 사용자가 `approve`를 직접 입력한 경우에만 `session.answer()`로 주문 승인을 전송합니다.

## 입력값

| 환경 변수 | 필수 여부 | 기본값 | 용도 |
| --- | --- | --- | --- |
| `LUSOR_API_KEY` | 예 | | 워크스페이스 사이드바에서 발급한 Lusor API 키 |
| `LUSOR_DEVICE_ID` | 아니요 | 첫 번째 연결된 폰 | 대상 폰 ID |
| `PURCHASE_ITEM` | 아니요 | `FNTCASE Magnetic Clear Case for iPhone 18 Pro` | 검색해 결제를 준비할 정확한 상품명 |
| `MAX_TOTAL_USD` | 아니요 | `15` | 세금을 포함한 주문 총액의 엄격한 상한 |
| `VAULT_SECRETS` | 아니요 | `amazon.email,amazon.password` | 쉼표로 구분된 워크스페이스 Vault 참조 (`<slug>.<field>`) |

실행을 시작하기 전에 참조할 자격 증명을 Lusor 앱의 **Vault**에 저장하세요. 존재하지 않는 참조를 지정하면 `422 unknown_secret` 오류가 반환됩니다.

## 실행 방법

```bash
npm install
LUSOR_API_KEY="lusor_..." \
  VAULT_SECRETS="amazon.email,amazon.password" \
  PURCHASE_ITEM="FNTCASE Magnetic Clear Case for iPhone 18 Pro" \
  MAX_TOTAL_USD=15 \
  npm start
```

러너 타입 검사:

```bash
npm run typecheck
```

## 출력

러너는 [`output.schema.json`](output.schema.json)에 맞는 JSON을 검증해 출력합니다. 실제 폰으로 검증한 영수증 출력은 [`sample-output.json`](sample-output.json)에서 확인할 수 있습니다(`FNTCASE Magnetic Clear Case for iPhone 18 Pro`, 상품 `$7.98`, 세금 `$0.70`, 총액 `$8.68`, `approvalGatePassed: true`, `secretExposedToModel: false`, `recording: "recording.mp4"`).

## 주문 전 사용자 승인

- `awaiting_human` 상태에서 멈추어 최종 상품, 세금, 주문 총액을 `MAX_TOTAL_USD` 기준으로 검증하고 명시적인 `approve` 응답을 받기 전에는 절대로 주문을 실행하지 마세요.
- 비밀번호 원문, 카드 번호, 2FA 코드를 프롬프트, 로그, 소스 파일에 붙여 넣지 마세요. 저장된 워크스페이스 Vault 항목을 항상 `secrets`로 참조하세요.
- 결제 확인 프롬프트가 유효한 순수 USD JSON `checkout_approval` 객체가 아니거나, 필수 키가 누락되었거나, 예상치 못한 키가 포함되어 있거나, `MAX_TOTAL_USD`를 초과하면 러너는 승인을 자동으로 거절하고 결제를 취소합니다.
