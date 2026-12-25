# Clock (iPhone): create a labeled alarm

Tested on a physical iPhone 12, iOS 27.2.1, the built-in Clock app, English UI, 12 hour time. The phone ran the Lusor iOS runner built from this repo (`apps/ios-wda`, signed with a personal team) over Wi-Fi, driven by `lusor-ai@0.2.4`. Every step went through Lusor direct turns (`interact` in direct mode: openApp, state, tap, fill, swipe) plus the runner's `/inputs/set_value` route, which is what the agent's set_value tool calls. Direct turns have no set_value action. No model-driven Lusor agent run was made, so the skill text itself has not been exercised by the agent.

## Runs

1. 7:30 AM with a test label: created, checked in the list, deleted by swipe and trash.
2. 6:05 AM with a test label, scripted: saved, but my script's row match failed on the thin space (see Traps) and stopped before deleting. I removed the alarm with the same swipe and trash steps.
3. Same flow: my script read the sheet while the keyboard was still opening and missed Done. I tapped Cancel and nothing was saved.
4. Same flow, clean: wheels read back "6 o'clock", "05 minutes", "AM"; the row "6:05 AM, ..." appeared with its Switch at 1; delete removed only that row.

Before and after every run I compared the phone's existing alarms (label and Switch value). They were unchanged each time.

## Observed labels (from `state`)

```text
Alarms list   Button "Edit", Button "Add", tab bar: World Clock, Alarms, Stopwatch, Timers
Sleep row     StaticText "No Alarm", Button "SET UP"
Alarm row     Cell + Switch, desc "6:05<thin space>AM, <label>", Switch value 1 or 0
Add Alarm     Button "Cancel", StaticText "Add Alarm", Button "Done" (identifier Save)
Picker        3 PickerWheel: "12 o'clock" style hour, "17 minutes" style minute, "AM"/"PM"
Repeat        "Repeat, Never", then Buttons Sunday ... Saturday inline
Label         StaticText "Label", TextField with no label, Button "Clear text"
Other rows    Sound, Snooze (Switch), "Snooze Duration, 9 min"
Swiped row    Button "trash"
```

The hour wheel uses a curly apostrophe ("o’clock"); the skill writes a straight one so it stays plain ASCII. Match on the digits.

## Traps

- The Add Alarm sheet's tree still contains the alarm list behind it. An agent that searches the whole tree for a time or label can tap a real alarm through the sheet.
- set_value on a wheel is lenient: "6", "6 o'clock" and "06" all land on 6. Minutes come back zero padded. The wheel's reply and a fresh `state` are the only proof of the value.
- The time in a row label uses U+2009 (thin space) before AM or PM. Plain string comparison against "6:05 AM" fails.
- After Done the list re-sorts by time, so refs read before the save point at different alarms. Reading the tree again (and Lusor's `seq`) prevents stale taps.
- Swipe left shows "trash", not "Delete", and deletes with no confirmation. A text search for "trash" also matches any alarm whose label contains that word.
- Reading the tree right after typing can catch the sheet mid animation.

## Not tested

24 hour time (likely no AM or PM wheel), full swipe delete, delete from Edit mode, repeating alarms, Sound or Snooze changes, other languages, iPad, and a model-driven agent run using this skill.
