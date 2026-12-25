---
name: vlc-android
description: Open a known local video in VLC for Android, attach a local subtitle file, change playback speed, verify player state, and recover when controls or subtitles are missing.
keywords: [vlc, android, video, subtitles, captions, playback speed, local media]
platform: android
app_package: org.videolan.vlc
author: Ranashamrozkhan
---

# VLC for Android

Read a fresh screen before every tap. Use each ref only with the `seq` that produced it.

## Open a known local video

1. Open only the requested local video through Android's file handoff to VLC. Target package `org.videolan.vlc` when the caller can choose the receiving app.
2. Confirm the VLC player shows the requested title and a plausible duration. Stop on a mismatch.
3. If the controls are hidden, tap the element described as `Video player. Tap to show controls.` Read a fresh screen before continuing.

## Select a local subtitle file

1. With player controls visible, tap `Tracks`.
2. The sheet has separate `Audio` and `Subtitles` sections, and each can have a `More Actions` control. Tap the `More Actions` associated with `Subtitles`, not the earlier Audio action.
3. Tap `Select subtitle file`. Do not use `Download subtitles` when the task is limited to local media.
4. In VLC's file picker, match the requested subtitle by its visible basename. VLC can hide the `.srt` extension.
5. Return to `Tracks` and verify a subtitle row description ends with `Selected`. Do not assume a fixed track number because repeated selection can create another numbered track.

## Set playback speed for this video

1. Show player controls if needed, then tap `advanced options`.
2. Tap `Playback speed`.
3. Keep `THIS VIDEO` selected unless the user explicitly asks to change all videos.
4. Tap the `1.5` preset and verify the current value changes to `1.50x`.

## Recovery

- Hidden controls: tap the labeled video player element, then read a fresh screen.
- Missing subtitle: the picker can show `No media files found, please transfer some files to your device or adjust your preferences.` Do not browse unrelated folders or inspect other filenames. Ask for the requested subtitle to be restored, then reopen `Select subtitle file` and match its basename again.
- Picker navigation: Back can move to a parent folder instead of returning to the player. Stop reading folder contents. Reopen the requested video in VLC and resume from fresh labels.
- Stale ref or failed read: discard old refs and retry a fresh state. Never substitute guessed coordinates.

## Before finishing

- Confirm the player title matches the requested video.
- Confirm one subtitle track is described as selected.
- Confirm playback speed reads `1.50x` under `THIS VIDEO`.
