---
name: tiktok-video-research
description: "특정 주제의 TikTok 영상을 조사해 크리에이터 표시 이름, 캡션, 반응 수치, 광고 여부, 구조화된 핵심 요약을 JSON으로 추출합니다."
capabilities: [read]
keywords: [tiktok, video, research, social, marketing, engagement, takeaways, 틱톡, 영상, 리서치, 소셜, 마케팅, 반응 수치, 핵심 요약]
platform: [android, ios]
---

# TikTok 영상 리서치

TikTok에서 주제를 검색하고 조건에 맞는 영상을 시청하며(광고 게시물과 `Shop` 카드는 건너뜀), 각 크리에이터의 표시 이름, 캡션, 좋아요/댓글/북마크/공유 수, 광고 여부, 핵심 요약을 구조화된 JSON으로 반환합니다.

## 권한과 멈추는 조건

- **권한:** `read`
- **멈추는 조건:** 읽기 전용입니다. 명시적 요청 없이 좋아요, 댓글, 북마크, 크리에이터 팔로우, 또는 `TikTok Shop` 상품 열기를 수행하지 않습니다.

## 입력값

| 환경 변수 | 필수 여부 | 기본값 | 용도 |
| --- | --- | --- | --- |
| `LUSOR_API_KEY` | 예 (Cloud) | | 워크스페이스 사이드바에서 발급한 Lusor API 키 |
| `LUSOR_DEVICE_ID` | 아니요 | 첫 번째 연결된 폰 | 대상 폰 ID |
| `TOPIC` | 아니요 | `startup marketing` | TikTok 검색어 |
| `VIDEO_LIMIT` | 아니요 | `5` | 분석할 비광고 일치 영상 수 |
| `MAX_CREDITS` | 아니요 | `350` | `lusor.agent()`에 전달하는 크레딧 상한 |

## Lusor Cloud에서 실행하기

```bash
npm install
LUSOR_API_KEY="lusor_..." TOPIC="startup marketing" VIDEO_LIMIT=5 npm start
```

러너 타입 검사:

```bash
npm run typecheck
```

## Lusor Cloud 계정 없이 로컬에서 실행하기

본인의 비전 모델과 전사(transcription) 키를 사용해 본인 Android 폰(Wi-Fi `adb connect`, USB `adb`, 또는 Android 에뮬레이터)이나 iPhone(격리 터널 WDA, USB `iproxy`, 또는 iOS 시뮬레이터)에서 TikTok 영상을 크롤링하고 읽을 수 있습니다.

```bash
npx lusor-ai crawl app://tiktok --formats video --limit 5 --prompt "Find startup marketing videos and extract creator display name, caption, engagement counts, and 4 structured takeaways."
```

## 출력

러너는 [`output.schema.json`](output.schema.json)에 맞는 JSON을 검증해 출력합니다. 실제 폰으로 검증한 실행 결과는 [`sample-output.json`](sample-output.json)에서 확인할 수 있습니다(`Adam Startups`, `Marketing 101 For startup founders`, 좋아요 `313`, 댓글 `18`, 북마크 `255`, 공유 `36`, `sponsored: false`, 핵심 요약 4건).

## 명시적 요청 없이 구매, 좋아요, 댓글, 팔로우하지 않기

- 명시적 요청 없이 영상을 두 번 탭하거나 하트를 탭하거나 댓글을 작성하거나 크리에이터를 팔로우하거나 상품 링크를 열지 마세요.
- 일반 영상을 조사할 때는 광고 게시물, `LIVE` 카드, `Shop` 카드를 스와이프해 넘기세요.
- 프로필을 열지 않은 상태에서 `@handle`을 추측하지 말고 피드에 표시된 크리에이터 이름을 `creatorDisplayName`으로 기록하세요.
