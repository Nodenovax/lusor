# Google Play release lookup

Tested with Lusor CLI 0.2.5 on a OnePlus 7T running Android 12, English UI, over USB. The task was to read the store listing for VLC for Android by Videolabs. No installation, update, account switch or permission action.

## Reproduction

Open the listing with Android and read the foreground tree:

    adb shell am start -a android.intent.action.VIEW -d 'market://details?id=org.videolan.vlc' -p com.android.vending
    npx lusor-ai interact --direct '{"type":"state"}'

Use the returned session ID for subsequent code turns. Check the title and publisher first. Scroll inside the sheet and inspect the new tree:

    npx lusor-ai interact --id "$ID" --code 'await page.scroll("down"); return await page.snapshot()'

After confirming the visible heading and button, open Details:

    npx lusor-ai interact --id "$ID" --code 'await page.tap({desc:"Learn more About this app"}); return await page.snapshot()'

Repeat the scroll and snapshot turn until both App info rows fit. These commands illustrate the individual checks. The test used bounded code turns with title checks. Refs below are evidence from that run, never selectors to reuse.

## Observations

The initial sheet exposed a zero-size target. On a separate direct turn the screen changed between state and tap. Lusor returned:

    StaleRefError: snapshot ref "e21" is stale because the phone screen changed between turns (current snapshot seq is 2); read the fresh snapshot and retry

After reopening the listing and scrolling, the heading was e22 and the actionable button was e23. A description-based tap opened Details. Four downward scrolls exposed Version but clipped the next row. One more exposed both. Selected fields from the final snapshot:

    ["e24","Version",[68,1041,198,1098]]
    ["e25","3.7.2",[934,1041,1012,1098]]
    ["e27","Updated on",[68,1188,275,1245]]
    ["e28","Oct 14, 2026",[788,1188,1012,1245]]
    ["e39","Offered by",[68,1776,256,1833]]
    ["e40","Videolabs",[839,1776,1012,1833]]
    ["e42","Released on",[68,1923,285,1980]]
    ["e43","Feb 4, 2015",[807,1923,1012,1980]]

I checked the publisher again against Offered by and paired each value by row. The original release date is a convincing distractor. The result describes this device's listing at test time only.
