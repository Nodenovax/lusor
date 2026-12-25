---
name: apple-clock
description: Create a labeled alarm in the Clock app on iPhone. Use when the task asks to set an alarm for a given time with a label, or to check that an alarm exists. Deletes or changes other alarms only after asking the user.
keywords: [clock, alarm, wake up, label, reminder, iphone]
platform: ios
bundle_id: com.apple.mobiletimer
author: ryankkhalil19
---

# Clock (iPhone): create a labeled alarm

1. Open Clock and select Alarms in the bottom tab bar. Read the list and note every alarm row, so you can show at the end that only yours changed. The Sleep | Wake Up row at the top ("No Alarm", "SET UP") is the Health sleep schedule. Do not tap it.
2. Each alarm appears twice in the tree, as a Cell and a Switch with the same label, such as "6:05 AM, Gym". The Switch value is 1 when on and 0 when off. The time and AM or PM are separated by a thin space, so normalize whitespace before you compare labels. If an alarm with the requested time and label already exists, report it and stop.
3. Tap Add at the top right. The Add Alarm sheet opens, but the alarm list stays in the tree behind it. Act only on the sheet: Cancel, Done, the time picker, Repeat, Label, Sound and Snooze.
4. Set the time with the three picker wheels: hour, minute, AM or PM. They start at the current time. Use set_value on each wheel ("6", "5", "AM"), then read the tree again. The wheels report where they landed, such as "6 o'clock", "05 minutes" and "AM". Continue only when all three match the request.
5. Repeat starts at Never. Tap the day buttons (Sunday to Saturday) only when the task asks for a repeating alarm.
6. The label field is the text field after the "Label" text and has no label of its own. Tap it, use Clear text if it holds text, and type the label. Wait a moment for the keyboard before you read the tree again. Done stays at the top of the sheet.
7. Tap Done. Its identifier is Save. The sheet closes and the list re-sorts by time, so every ref after the new row shifts. Read the tree again and confirm a row that starts with the requested time and label, with its Switch at 1, and every other row unchanged. If the row is missing, wait and read again. Do not tap Add a second time.

## Deleting an alarm
- Ask the user before deleting any alarm, including one you created, unless the task asked for that deletion.
- Swipe the row from right to left. A button labeled "trash" (not "Delete") appears inside the row, and tapping it deletes the alarm at once with no confirmation. Choose the trash button whose vertical center is inside the swiped row, because alarm labels can contain the word "trash" too. Read the list again and confirm only that row is gone.
- Never toggle, edit or delete other alarms to reach yours.
