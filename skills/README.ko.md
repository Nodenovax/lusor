# 검증된 앱 스킬

이 폴더에는 검증을 마친 앱 스킬이 들어 있습니다. 앱 스킬은 AI 에이전트에게 특정 모바일 앱의 화면 구조, 작동하는 단계, 피해야 할 함정을 알려 줍니다. 각 스킬은 [Agent Skills](https://agentskills.io) 형식의 `SKILL.md`(한국어 버전은 `SKILL.ko.md`)를 담은 폴더 하나로 구성되므로 스킬을 읽을 수 있는 모든 에이전트에서 사용할 수 있습니다.

커뮤니티가 제출한 스킬은 먼저 [`../skills-unverified/`](../skills-unverified/)에 등록되며, 검토와 실제 기기 검증을 통과한 뒤 이 폴더로 승격됩니다. 이곳의 모든 스킬은 검토를 거쳤으며, Lusor 에이전트는 실행 중인 기기와 `platform` 프런트매터가 일치하는 스킬만 불러옵니다. 예를 들어 iPhone 실행에서는 Google account 같은 Android 전용 스킬을 건너뛰고, 기기가 없는 실행에서는 아무 앱 스킬도 불러오지 않습니다. AndroidWorld 벤치마크용 앱 스킬은 [`../benchmarks/androidworld/skills/`](../benchmarks/androidworld/skills/)에 별도로 보관합니다. 커뮤니티 제출본, 녹화 기반 스킬, 초안은 [`../skills-unverified/`](../skills-unverified/)에 두며 Lusor 에이전트는 이를 불러오지 않습니다.

<!-- Keep this README free of front matter. The skill loader also reads .md
files at this folder's root, and a `description:` field here would turn this
README into a skill. -->

## 설치

검증된 앱 스킬은 [browseapps.sh](https://browseapps.sh/)에서 둘러볼 수 있습니다.

[github.com/lusor-ai/skills](https://github.com/lusor-ai/skills) 카탈로그에서 Lusor MCP 스킬과 함께 이 폴더의 스킬을 설치할 수 있습니다.

```bash
npx skills add lusor-ai/skills
```

또는 Lusor의 [skillshare](https://github.com/runkids/skillshare) 허브를 추가해 핵심 스킬과 Kit을 검색하고 설치할 수 있습니다.

```bash
skillshare hub add https://raw.githubusercontent.com/lusor-ai/lusor/main/skillshare-hub.json --label lusor
skillshare search --hub lusor
```

이 폴더가 원본 소스입니다. 앱 스킬 수정은 카탈로그 저장소가 아니라 이곳에 열어 주세요.

## 형식

```
skills/<app>/
├── SKILL.md            # 필수 (영어)
├── SKILL.ko.md         # 한국어 버전
├── verification.json   # 선택: "Verified on a real phone" 배지용 검증 기록
└── references/         # 선택: 긴 흐름을 별도로 담은 마크다운 파일
    ├── <flow>.md
    └── <flow>.ko.md
```

`references/`에는 하위 폴더나 심볼릭 링크 없이 일반 `.md` 파일만 둡니다. 각 파일은 `SKILL.md`(한국어 파일은 `SKILL.ko.md`에서 `<flow>.ko.md`)에서 링크하고, 에이전트가 언제 열어야 하는지 한 줄로 안내합니다.

`SKILL.md`는 YAML 프런트매터로 시작하고 그 아래에 지침 본문이 이어집니다.

```markdown
---
name: instagram              # 소문자, 숫자, 하이픈만 사용; 폴더 이름과 일치
description: Navigate and automate the Instagram Android app. Use when the task involves browsing profiles, liking posts, following accounts or viewing stories.
keywords: [instagram, follow, like, post, story, reel, profile]
platform: android            # android 또는 ios
app_package: com.instagram.android  # Android 패키지 이름 또는 iOS 번들 ID
author: github-handle        # 선택: 커뮤니티 기여자의 GitHub 핸들
---

에이전트가 앱을 사용하기 위해 알아야 할 내용: 각 기능으로 가는 경로,
사용할 컨트롤, 완료 전 확인할 항목, 피해야 할 동작.
```

- 선택 항목 `author:`는 스킬이 `skills-unverified/`에서 `skills/`로 이동할 때 커뮤니티 기여자의 GitHub 핸들을 표기하며, 검증 과정에서도 그대로 유지됩니다.
- `description`에는 스킬이 다루는 범위와 사용 시점을 적습니다. 에이전트는 스킬을 열기 전까지 `name`과 `description`만 보므로 구체적으로 작성합니다.
- 실행 기록(트랜스크립트)이 아니라 지침으로 작성합니다. 화면 좌표가 아니라 앱 컨트롤에 실제로 표시되는 라벨, 제목, 목록 위치로 설명합니다.
- 짧고 간결하게 유지합니다. 한 줄이 늘어날 때마다 해당 스킬을 쓰는 모든 작업에서 에이전트 시간이 더 듭니다.
- 스킬 문서에 엠 대시, 엔 대시, 이중 하이픈을 쓰지 않습니다. 에이전트가 답변에 그대로 복사할 수 있어 CI에서 차단합니다. `description` 안에 `": "`가 들어가면 YAML 파싱이 깨져 스킬이 누락되므로 문자열을 따옴표로 감쌉니다.
- 단계가 같다면 하나의 파일로 두 플랫폼을 함께 다룹니다. `platform: [android, ios]`로 지정하고 Android 패키지에는 `app_package`, iOS 번들 ID에는 `bundle_id`를 적습니다. 단계가 다른 부분은 플랫폼별 섹션으로 나눕니다. iOS 흐름이 크게 다를 때만 `<app>-ios/` 별도 폴더를 사용합니다.
- 웹 브라우저처럼 앱 종류 전체를 다루는 스킬은 에이전트가 매칭할 수 있도록 `description`에 대상 앱 이름을 명시하고 `app_package: [com.android.chrome, com.brave.browser]`처럼 패키지를 목록으로 적습니다.

## 범위

스킬은 정상적인 탐색과 앱 사용만 다룹니다. 앱의 보안을 우회하는 목적의 스킬은 허용하지 않습니다. CAPTCHA 풀이, 2단계 인증이나 SMS 가로채기, 계정 또는 기기 지문 우회는 금지합니다. 개인정보, 자격 증명, 계정 이름도 스킬에 넣지 않습니다.

## 실제 기기 검증 (Verified on a real phone)

실제 스마트폰에서 해당 스킬을 사용해 작업을 완료한 Lusor 실행 기록이 있으면 배지를 받습니다. 실행 기록은 스킬 옆의 `verification.json`에 저장합니다.

```json
{
  "runs": [
    {
      "date": "2026-11-12",
      "result": "pass",
      "task": "Search for a product and open its page",
      "platform": "android",
      "device": "Samsung Galaxy S22",
      "os_version": "Android 14",
      "app_version": "312.0.0.42.109",
      "evidence_url": "https://example.com/recording"
    }
  ]
}
```

`evidence_url`은 선택 사항입니다. 위치, 계정, 기타 개인정보 노출 여부를 점검한 공개 녹화 링크에만 추가합니다. 지도와 배달 앱은 기기 위치를 보여 주므로 주의합니다. URL이 없어도 검증 기록은 유효하며 배지는 실행 기록 자체를 기준으로 부여됩니다. 내부 실행 ID나 세션 ID는 이 파일에 넣지 않습니다. `verification.json`이 없는 스킬에는 배지가 붙지 않습니다. 앱은 계속 바뀌므로 스킬도 정기적으로 재검증하며 오래된 기록이 영구히 유지되지는 않습니다.

## 스킬 추가 및 수정

새 스킬은 [`../skills-unverified/`](../skills-unverified/)에서 시작합니다. Lusor가 검토와 실제 기기 검증을 마치면 이 폴더로 이동합니다. 이 폴더 안의 기존 스킬 수정도 Lusor 에이전트의 동작을 바꾸므로 동일한 검토 절차를 거칩니다. 자세한 내용은 [CONTRIBUTING.md](../CONTRIBUTING.md)를 참고하세요.

## 크레딧 바운티

Lusor는 스킬이나 업데이트가 실제 기기에서 Lusor 검증을 통과해 메인 검증 카탈로그(`skills/`)로 승격되거나 병합된 경우에만 Lusor 크레딧을 지급합니다.

| 검증 카탈로그 반영 기준 | 크레딧 |
|---|---|
| `SKILL.md`, `verification.json`, 깔끔한 리뷰, CI 통과를 갖추고 실제 기기 검증을 완료해 메인 `skills/` 카탈로그로 승격된 신규 앱 스킬 | 2,500 |
| `skills/`의 기존 앱 스킬에 대한 실질적인 흐름 개선 또는 `references/*.md` 추가가 실제 기기 검증을 거쳐 `skills/`에 병합된 경우 | 500 |

PR을 열기만 해서는 0 크레딧입니다. `skills-unverified/` 병합도 0 크레딧입니다. 메인테이너가 실제 기기에서 검증하고 `skills/`로 승격 또는 병합한 뒤에만 크레딧이 지급됩니다. [CONTRIBUTING.md](../CONTRIBUTING.md)에 따라 Lusor가 변경 사항을 적용한 시점에 병합된 것으로 인정합니다.

오타 수정, 서식만 바꾼 편집, 링크 수정, 이미 `skills/`에 있는 앱의 중복 신규 제출은 지급 대상이 아닙니다. 기존 `skills/` 스킬의 실질적 업데이트와 `references/*.md` 파일은 실제 기기 검증과 `skills/` 병합 후에 500 크레딧 등급에 해당합니다.

모든 PR은 다음 규칙을 따라야 합니다.

- 실제 앱 탐색만 다룹니다. CAPTCHA 풀이, 2단계 인증·SMS 가로채기, 계정 또는 기기 지문 우회는 금지합니다.
- 개인정보, 자격 증명, 계정 이름, 내부 세션 ID를 포함하지 않습니다.
- 스킬 마크다운에 엠 대시, 엔 대시, 이중 하이픈을 쓰지 않습니다.
- 권한 확인 게이트를 유지합니다. 구매, 예약, 주문, 메시지 전송, 게시, 삭제 전에는 에이전트가 사용자에게 먼저 확인해야 합니다.
- 모든 커밋에 `git commit -s` 서명을 포함합니다.

### Pull Request 체크리스트

아래 체크리스트를 PR 설명에 복사해 각 항목을 표시하세요.

```markdown
- [ ] 폴더 이름이 스킬 이름과 일치합니다(소문자, 숫자, 하이픈): 새 스킬은 `skills-unverified/<app>/`, 기존 스킬 수정은 `skills/<app>/`.
- [ ] `SKILL.md`에 올바른 YAML 프런트매터(`name`, `description`, `keywords`, `platform`, 그리고 `app_package` 또는 `bundle_id` 중 하나 이상)가 있습니다.
- [ ] `verification.json`에 실제 기기 통과 기록이 들어 있으며 개인정보, 자격 증명, 내부 세션 ID가 없습니다.
- [ ] `references/*.md` 파일은 하위 폴더나 심볼릭 링크 없이 일반 마크다운 파일로만 구성되어 있습니다.
- [ ] 스킬 파일에 엠 대시, 엔 대시, 이중 하이픈이나 보안·CAPTCHA 우회가 없으며 실행 전 사용자 확인 게이트를 유지합니다.
- [ ] 모든 커밋에 `git commit -s` (DCO) 서명을 포함했습니다.
- [ ] 크레딧 지급용 Lusor 워크스페이스 ID: <워크스페이스 ID 또는 "이메일로 전달">
```

### 크레딧 수령 방법

PR 설명에 Lusor 워크스페이스 ID를 적어 주세요. GitHub에 계정 정보를 남기고 싶지 않다면 PR 링크와 Lusor 계정 이메일을 적어 `support@lusor.ai`로 보내시면 됩니다. PR을 열거나 `skills-unverified/`에 병합될 때가 아니라, 실제 기기 검증 후 `skills/`에 승격 또는 병합된 뒤에만 워크스페이스에 크레딧이 지급됩니다.
