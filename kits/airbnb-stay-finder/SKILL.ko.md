---
name: airbnb-stay-finder
description: "목적지, 일정, 인원, 1박 상한가로 Airbnb 숙소를 검색하고, 카드에 표시된 총 숙박 금액과 1박 가격을 구분해 순위별 숙소 목록을 JSON으로 반환합니다."
capabilities: [read]
keywords: [airbnb, travel, stays, price-filter, nightly-rate, ranking, 에어비앤비, 여행, 숙소, 가격 필터, 1박 요금, 순위]
platform: [android, ios]
---

# Airbnb 숙소 검색기

Airbnb 앱에서 목적지, 일정, 인원, 최대 1박 요금으로 숙소를 검색하고 순위별 숙소 목록을 구조화된 JSON으로 반환합니다. Airbnb 모바일 카드는 1박 상한가로 필터링해도 전체 숙박 요금을 표시하는 경우가 많으므로, 러너는 각 카드에 표시된 전체 숙박 요금과 1박 가격을 명확히 분리합니다.

## 권한과 멈추는 조건

- **권한:** `read`
- **멈추는 조건:** 읽기 전용입니다. 명시적으로 요청받지 않는 한 `Reserve`를 탭하거나 예약을 시작하거나 위시리스트에 저장하거나 호스트에게 메시지를 보내지 않습니다.

## 입력값

| 환경 변수 | 필수 여부 | 기본값 | 용도 |
| --- | --- | --- | --- |
| `LUSOR_API_KEY` | 예 | | 워크스페이스 사이드바에서 발급한 Lusor API 키 |
| `LUSOR_DEVICE_ID` | 아니요 | 첫 번째 연결된 폰 | 대상 폰 ID |
| `DESTINATION` | 아니요 | `Alfama, Lisbon` | 검색 목적지 |
| `NIGHTS` | 아니요 | `3` | 숙박 일수 (박) |
| `CHECK_IN` | 아니요 | 다음 예약 가능 주말 | 선택적 체크인 날짜 (`YYYY-MM-DD`) |
| `CHECK_OUT` | 아니요 | `NIGHTS` 기준 자동 계산 | 선택적 체크아웃 날짜 (`YYYY-MM-DD`) |
| `GUESTS` | 아니요 | `2` | 성인 투숙객 수 |
| `MAX_NIGHTLY_USD` | 아니요 | `120` | USD 기준 최대 1박 요금 상한 |
| `MAX_RESULTS` | 아니요 | `5` | 반환할 순위별 숙소 수 |
| `MAX_CREDITS` | 아니요 | `300` | `lusor.agent()`에 전달하는 크레딧 상한 |

## 실행 방법

```bash
npm install
LUSOR_API_KEY="lusor_..." DESTINATION="Alfama, Lisbon" NIGHTS=3 GUESTS=2 MAX_NIGHTLY_USD=120 npm start
```

러너 타입 검사:

```bash
npm run typecheck
```

## 출력

러너는 [`output.schema.json`](output.schema.json)에 맞는 JSON을 검증해 출력합니다. 리스본 알파마(Alfama, Lisbon)에서 실제 폰으로 검증한 실행 결과는 [`sample-output.json`](sample-output.json)에서 확인할 수 있습니다(1위 `Adiça House`: 3박 `$189` / 1박 `$62.93`, 평점 `4.89`, 리뷰 `378`개, `Guest favorite` 포함 총 5개 숙소).

## 명시적 요청 없이 예약하지 않기

- 명시적 요청 없이 `Reserve`, `Request to book`, 또는 모든 결제 조작 요소를 탭하지 마세요.
- 명시적 요청 없이 호스트에게 메시지를 보내거나 위시리스트 하트 아이콘을 탭하지 마세요.
- 검색이 비로그인 읽기 전용 상태를 유지하도록 로그인 시트와 선택적 쿠키 배너는 닫으세요.
