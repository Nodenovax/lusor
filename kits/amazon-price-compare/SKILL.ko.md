---
name: amazon-price-compare
description: "Amazon 쇼핑 앱에서 상품의 Buy Box 가격, 정가, 평점, 신품 및 중고 판매자 오퍼를 비교하며, 선택적으로 국가별 지역 라우팅을 지원합니다."
capabilities: [read]
keywords: [amazon, price, comparison, buy-box, offers, ecommerce, geo-routing, 아마존, 가격 비교, 바이박스, 판매자 오퍼, 이커머스, 지역 라우팅]
platform: [android, ios]
---

# Amazon 가격 비교

Amazon 모바일 앱에서 상품을 검색해 Buy Box 가격, 정가, 별점, 리뷰 수, 주요 신품 및 중고 판매자 오퍼를 구조화된 JSON으로 추출합니다. 지역별 가격을 확인하려면 Amazon을 열기 전에 Lusor Internet으로 폰의 인터넷 접속 국가를 선택적으로 전환할 수 있습니다.

## 권한과 멈추는 조건

- **권한:** `read` (쇼핑 흐름은 읽기 전용)
- **선택적 폰 네트워크 변경:** `LUSOR_EXIT_COUNTRY`를 설정하면 러너는 지역별 가격 확인을 위해 Amazon을 열기 전에 대상 폰에서 `setInternetLocation`을 호출해 인터넷 접속 국가를 변경합니다. 폰의 현재 네트워크를 그대로 유지하려면 `LUSOR_EXIT_COUNTRY`를 비워 두세요.
- **멈추는 조건:** 읽기 전용 쇼핑 흐름입니다. 명시적 요청 없이 상품을 장바구니에 담거나 `Buy Now`를 탭하거나 결제를 시작하지 않습니다.

## 입력값

| 환경 변수 | 필수 여부 | 기본값 | 용도 |
| --- | --- | --- | --- |
| `LUSOR_API_KEY` | 예 | | 워크스페이스 사이드바에서 발급한 Lusor API 키 |
| `LUSOR_DEVICE_ID` | 아니요 | 첫 번째 연결된 폰 | 대상 폰 ID |
| `PRODUCT_QUERY` | 아니요 | `Sony WH-1000XM5` | 상품 검색어 |
| `LUSOR_EXIT_COUNTRY` | 아니요 | 현재 폰 네트워크 | `setInternetLocation`에 적용할 선택적 2자리 ISO 국가 코드 (예: `us`, `gb`, `de`) |
| `MAX_CREDITS` | 아니요 | `250` | `lusor.agent()`에 전달하는 크레딧 상한 |

## 실행 방법

```bash
npm install
LUSOR_API_KEY="lusor_..." PRODUCT_QUERY="Sony WH-1000XM5" npm start
```

다른 국가 기준으로 가격 확인하기:

```bash
LUSOR_API_KEY="lusor_..." LUSOR_EXIT_COUNTRY="gb" PRODUCT_QUERY="Sony WH-1000XM5" npm start
```

러너 타입 검사:

```bash
npm run typecheck
```

## 출력

러너는 [`output.schema.json`](output.schema.json)에 맞는 JSON을 검증해 출력합니다. `Sony WH-1000XM5`에 대해 실제 폰으로 검증한 실행 결과는 [`sample-output.json`](sample-output.json)에서 확인할 수 있습니다(Buy Box `$248.00`, 정가 `$399.99`, 평점 `4.2`, 평가 `20518`개, `$199.95`부터 시작하는 신품 및 중고 오퍼 4건).

## 명시적 요청 없이 구매하거나 주문하지 않기

- 가격 비교 실행 중 명시적 요청 없이 `Add to Cart`, `Buy Now`, `Checkout`을 탭하지 마세요.
- Amazon이 로그인이나 `Prime` 가입을 요청하면 해당 시트를 닫고 상품 가격과 판매자 오퍼를 계속 읽으세요.
