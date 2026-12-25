# Google Clock: add London, Ontario

Tested on a disposable Pixel 8 emulator running Android 17, Google Clock 9.2 (998285100), English UI. Used ADB and UI Automator. No physical phone or Lusor runtime was used.

## Reproduction

Open Alarms, switch to World Clock and check the empty list. Tap Add city, type London and inspect the result labels. Select London, ON, Canada. Check Locations, restart the app and check again. Repeat the search without selecting a second time.

At each step I used `adb -s emulator-5554 exec-out uiautomator dump /dev/tty`. Selected text and resource ID suffixes from the captured output:

```text
Add alarm fab
World Clock tab_menu_clock

World Clock action_bar_title
No locationsNo locations selected
Add city fab

London, UK city_name
7:51 PM city_time
London, ON, Canada city_name
2:51 PM city_time
London, KY city_name
2:51 PM city_time
London, OH city_name
2:51 PM city_time
```

The Ontario row returned directly to World Clock. The empty state changed to Locations. The saved row showed London, 5 hours behind and 2:51 PM. It survived a cold restart. Searching again still showed London, ON, Canada at 2:52 PM.

## Why the selection matters

Choosing the first result would have saved the UK city. Three results shared the same displayed time, so the full label at selection was the decisive evidence. The saved row alone cannot prove the region. For an existing ambiguous London entry, stop and clarify instead of adding a duplicate. The ambiguous request and no-match branches are safeguards, not separately tested flows.
