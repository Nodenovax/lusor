# Google Play Store on Android

Physical Infinix SMART 7 PLUS (X6517), Android 12, Play Store 55.1.11-31, English (US), over wireless adb. Lusor CLI 0.2.5, direct turns only, no model key.

## UI traps seen on the phone

**The first Install button was the wrong app.** Searching `chatgpt` returned a sponsored lookalike above the real app. Selected elements, in tree order:

```text
e15 Sponsored
e18 Open Chat - AI bot app / AceTools Team / Contains ads
e20 Install
e30 ChatGPT / OpenAI / Contains ads
e32 Install
```

A tap on the text `Install` with the default index would target the lookalike. In the screenshot the `Sponsored` label had scrolled under the search bar, so the tree was the better evidence here.

**Search was on screen but not in the tree.** The bottom tabs were visible, yet a tap by label failed and a second read still omitted it:

```text
action_failed: action 1 (tap) failed: selector text="Search" was not found on the screen
```

A raw UI Automator dump did contain Games, Search and You, all with bounds `[0,0][0,0]`. Zero-size nodes give no point to tap, and they were absent from the Lusor tree. Opening `market://search` with `openUrl` avoided the tab.

**A prompt replaced the home page.** The first launch showed only "Want to stay in the loop?" with `Yes, I'm in` and `Not now`.

## Button states checked

| Link | Result |
| :- | :- |
| `details?id=org.thoughtcrime.securesms` | Signal Private Messenger, Signal Foundation, `Install` |
| `search?q=whatsapp` | WhatsApp, `Update` |
| `details?id=com.google.android.youtube` | `Uninstall` and `Update`; the title was missing from the text read |
| `details?id=com.mojang.minecraftpe` | `Buy for ₦550.00`, no `Install` |
| `details?id=com.example.doesnotexist` | `Item not found.` plus a `Play` button for an unrelated game |

## Install run

With the phone owner's approval I installed Fossify Calculator (`org.fossify.math`, Early Access, 3.0 MB), which was not on the phone before.

1. The first `market://details` link landed on the Play home page. Its only `Install` belonged to WPS Office. The title and developer check failed, so nothing was tapped. Opening the link again reached the right page.
2. One tap on the matched ref: `{"type":"tap","ref":"e23","seq":3}` returned `ok: true`.
3. Three seconds later the page showed `Pending…`, `Cancel` and `Open` together. My first draft treated `Open` as success, which this run proved wrong.
4. The phone maker's "Security Scan Passed" screen then covered Google Play. It had `Open` for the calculator and another `Open` for OPay, an unrelated app.
5. Reopening the link showed Fossify Calculator with `Uninstall` and `Open`, and no `Pending…` or `Cancel`. As a separate check, Android's package manager listed version 1.4.0 with installer `com.android.vending`.

## Safety gates

Stop before purchases, sign-in and permissions. Ask before every install. Tap `Install` once and never repeat it on an unclear result. The home page tree also contains the account name and email, so the skill tells the agent not to repeat them.
