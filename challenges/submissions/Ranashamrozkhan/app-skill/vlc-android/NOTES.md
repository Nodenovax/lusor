# VLC for Android test notes

## Status

Tested on a connected physical Redmi Android device from 2026-12-22 to 2026-12-23. VLC package `org.videolan.vlc` was version 3.7.2. The local tools were `lusor-ai` 0.2.4 in direct mode and Android Debug Bridge 37.0.1. No model turn, cloud phone, recording, or paid credit was used.

The repository was on branch `challenge/vlc-android` with a clean worktree before this submission. A case-insensitive search for `VLC`, `videolan`, and `org.videolan.vlc` found no match in the working tree or locally available branch and remote refs. This verifies the cloned repository state, not any newer pull request that was not fetched.

Only these synthetic files were placed in scope:

- `/sdcard/Download/LusorTest/lusor-vlc-demo.mp4`
- `/sdcard/Download/LusorTest/lusor-vlc-captions.srt`

## Observed results

### Video open

- Opening the exact MP4 with Android's standard VIEW action targeted to VLC succeeded and foregrounded VLC's `VideoPlayerActivity`.
- A fresh Lusor state showed title `lusor-vlc-demo`, duration `0:45`, and the player controls `Tracks`, `Play`, `Aspect ratio`, and `advanced options`.
- Result: pass. The title and duration identified the requested synthetic video.

### Manual subtitle selection

- `Tracks` opened a sheet with separate `Audio` and `Subtitles` headings.
- Both headings had a `More Actions` control. The subtitle action was the later control, after the `Subtitles` heading.
- Its menu exposed `Subtitle delay`, `Select subtitle file`, and `Download subtitles`.
- `Select subtitle file` opened VLC's own `FilePickerActivity` directly on one row labeled `lusor-vlc-captions`; the `.srt` extension was hidden.
- After selection, the Subtitles section changed from `No track` to a selected subtitle track.
- The first selection showed `Subtitle track: Track 1. Selected`. After the recovery run and another selection, VLC showed Track 1 plus `Subtitle track: Track 2. Selected`.
- Result: pass. Verification must use the `Selected` description and must not hard-code Track 1.

### Playback speed

- `advanced options` exposed `Playback speed`.
- The speed sheet showed `THIS VIDEO`, `ALL VIDEOS`, current value `1.00x`, and presets including `1.5`.
- Tapping `1.5` changed the current value to `1.50x` while `THIS VIDEO` remained the active scope.
- Result: pass. The UI value was verified while the video was paused. Timed playback at 1.5x was not measured.

### Hidden controls recovery

- Returning from the subtitle picker hid the player controls.
- The fresh state exposed `Video player. Tap to show controls. Tap the back button to hide them`.
- Tapping that ref restored `Tracks`, `Play`, and `advanced options` on the next state.
- Result: pass.

### Missing subtitle recovery

- The synthetic SRT was temporarily renamed inside `/sdcard/Download/LusorTest/` after checking that the source existed and the scoped backup target did not. No other file was accessed or changed.
- The same subtitle picker then contained zero file rows and showed `No media files found, please transfer some files to your device or adjust your preferences.`
- The SRT was restored to its original exact path without overwriting anything.
- After reopening the video and following the same labeled path, the picker again showed exactly one row labeled `lusor-vlc-captions`. Selecting it produced `Subtitle track: Track 2. Selected` in the final verification state.
- Result: pass. Back from the picker can navigate to a parent folder rather than exit, so the safe recovery is to stop reading folder contents and reopen the requested video.

## CLI and device issues

- `adb` was installed in the standard Android SDK location but was not on the starting PowerShell `PATH`. The test prepended that exact platform-tools directory only for the test process.
- The first VLC app-address launch foregrounded VLC but the CLI state read failed with `adb: The operation was aborted`. Android's UI dumper separately reported that it could not get an idle state on VLC's animated main screen.
- Opening the exact synthetic MP4 with Android's VIEW action and pausing it made fresh Lusor state reads reliable.
- The short video returned to the launcher when it was allowed to finish. That state was discarded as non-VLC evidence.
- One picker Back sequence reached a parent directory. Its unrelated labels were discarded and are not included here. The recovery flow was repeated after a VLC-only cold start.
- The original direct session later held a stale device connection even though ADB had reconnected. A new local direct session read the still-foreground VLC player and completed the final subtitle verification.
- Local interaction IDs, device identifiers, notification text, unrelated filenames, and artifact contents are intentionally omitted.

## Tested scope

- Opening the named synthetic MP4 through Android's file handoff to VLC
- Revealing hidden player controls by their accessibility description
- Opening Tracks and choosing the subtitle section's action
- Selecting the named synthetic SRT in VLC's picker
- Verifying a subtitle track is selected
- Setting speed to 1.5x for this video and verifying `1.50x`
- Observing and recovering from a missing subtitle file
- Recovering from an interrupted CLI device connection with a new direct session

## Not tested

- Browsing VLC's media library or scanning device storage
- Granting VLC storage, notification, or other permissions
- Opening personal media, recent files, messages, notifications, or account data
- Downloading subtitles from the network
- Rendering and visually reading the caption text over a playing frame
- Audio behavior, casting, playlists, background playback, equalizer, or picture in picture
- Applying speed to `ALL VIDEOS`
- Other VLC versions, Android versions, device vendors, or iOS
- Model-driven execution of this skill

## Design decisions

- Match visible labels and fresh snapshot refs because refs changed after every state mutation.
- Pair the later `More Actions` control with the `Subtitles` heading because Audio exposes an identical control.
- Verify subtitle selection by the `Selected` accessibility description because track numbers changed across runs.
- Verify speed by the current value label, not by assuming a preset tap succeeded.
- Treat `THIS VIDEO` as the safe default so a one-off task does not change the user's global VLC behavior.
- Stop when the picker leaves the synthetic folder. This prevents a recovery attempt from exposing unrelated files.
- Keep CLI artifacts in a temporary directory outside the repository and do not commit recordings or binaries.

## AI assistance disclosure

OpenAI Codex assisted with reading the repository instructions, checking local duplicate coverage, running the zero-credit Lusor direct interactions and scoped ADB diagnostics, applying privacy filters to output, interpreting observed UI states, and drafting these files. The contributor must review the wording and the final diff before signing any commit or opening a pull request.
