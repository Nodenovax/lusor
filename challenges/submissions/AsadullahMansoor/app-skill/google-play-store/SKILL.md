---
name: google-play-store
description: Read the version and update date of a specific Google Play listing on Android without installing the app.
keywords: [google play, version, updated on, app info, release]
platform: android
app_package: com.android.vending
author: AsadullahMansoor
---

# Check a store release

1. Get the package ID, expected title and publisher. Ask for missing identifiers. Open `market://details?id=<package>` in Google Play. Check both title and publisher in the listing header. Stop on a mismatch, sign-in, account picker or external handoff.
2. The listing may open in a bottom sheet. Scroll inside it until About this app is visible. A tree can include an offscreen arrow with zero bounds. Wait for one visible button described as Learn more About this app beside the heading. Ignore Install, Update, Open and Data safety.
3. Tap by description. On a stale ref, read again and rematch the visible button once. If the sheet closed, reopen the link and verify the header again. Stop if still ambiguous.
4. Confirm the title and Details. Scroll to App info. If only Version fits, scroll a little farther. Match Version and Updated on to the values on their respective rows. Ignore What's new, Released on and device compatibility. Stop on a repeated viewport or after eight scrolls per section.
5. Report the title, store version and update date verbatim. Preserve "Varies with device". Mark missing or conflicting values unknown. Do not infer what is installed or change anything.
