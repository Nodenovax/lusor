---
name: apple-notes
description: Create, find, edit and delete one note in Apple Notes on iPhone. Use for a single note and for safe retries that must not create duplicates.
keywords: [notes, ios, apple notes, create note, search, duplicate, recently deleted]
platform: ios
bundle_id: com.apple.mobilenotes
author: leonhelfinger
---

# Use one note in Apple Notes

Use only for an explicit request about one note. Confirm the title and text if unclear. Treat every note title and body as private data, and do not repeat unrelated notes in replies. Ask the user before deleting, moving, locking or sharing a note, and again before permanently deleting from Recently Deleted. Stop for locked notes, shared notes, permission prompts and account changes.

## Find and open

1. Open Notes. If an editor is already open with unsaved text, leave that draft alone and ask before leaving it.
2. On the notes list, the back button labeled `Folders` (id `BackButton`) returns to the folders view. The list title shows the current view, such as `All iCloud`, with a count such as `28 Notes`. The `Search` field and the `New note` button sit in the bottom toolbar.
3. To check whether a note exists, tap `Search` and type the exact title. The results live in the collection with id `ICNoteSearchCollectionView`, but the notes list underneath stays in the accessibility tree. Count a match only among the search result rows, never in the list behind them. Count each note once by its row label, which reads `Title, modified <time>, <preview>, In folder <folder>`. Search also returns notes in Recently Deleted, marked `In folder Recently Deleted`.
4. If exactly one active match exists, report it and stop unless the task is to edit it. If there are several matches, or the scan is incomplete, ask before writing.

## Create one note

1. Close search with `close` if it is open. Check for an existing note first, as above.
2. Tap `New note` once. A blank editor opens with a text view labeled `Note` and `Done` in the top bar. If the keyboard is not shown, tap the `Note` text view once.
3. Type the title, a line break, then the body into that text view. The accessibility value joins lines with spaces, so compare the words rather than the line breaks. After typing, `Undo` appears in the top bar.
4. Tap `Done` once. This ends editing and hides the keyboard but stays in the note.
5. Tap the back button once. Its label is the previous screen, such as `All iCloud`, and its id is `BackButton`.

## Verify without duplicating

1. Go back to the list, or search for the exact title, and count matching active rows once each, ignoring rows from the list underneath the search results and ignoring `Recently Deleted`.
2. One matching active row and a folder count one higher than before mean success. Stop there instead of considering a retry.
3. If the count or match is uncertain, refresh state and report the uncertainty without creating another note. Never tap `New note` again blindly.

## Edit

1. Open the single matching row. In view mode there is no `Done`. Tap the `Note` text view to start editing.
2. Change only the requested text. To replace the whole note, fill the `Note` text view with clear enabled, and only after confirming it is the target note.
3. Tap `Done`, go back, and confirm the row preview shows the updated text and the note still appears exactly once.
4. If the note was opened from search, going back returns to the search results, not the list. Tap `close` to leave search.

## Delete

1. Ask the user before deleting. Open only the confirmed note, check that the open text view is that note, tap `More` (id `TopOverflowBarButtonItem`), then tap `Delete`. There is no confirmation on this step.
2. The note moves to Recently Deleted, and search can still show it there as `In folder Recently Deleted`. After deleting, Notes may open the next note. Do not read or change that note.
3. End a normal deletion once you verify the target note is no longer in the active folder.
4. Continue to permanent deletion only when the user explicitly requests it and separately confirms it. Before deleting permanently, check whether another note in Recently Deleted has the same title; if so, stop unless the exact target can be distinguished by its preview or timestamp.
5. Open only that confirmed deleted note, tap `Delete Note`, and confirm the sheet `This note will be deleted. This action cannot be undone.` with `Delete Note`. `Move Note` on a deleted note moves it elsewhere, so do not use it unless asked.
6. Afterward, verify that specific target note is gone from Recently Deleted rather than expecting every note with that title to be absent.

## State and refs

Read fresh state after each transition. A ref from an earlier turn can fail with `stale_ref` because the screen refreshes between turns, sometimes with the same sequence number. On `stale_ref`, read fresh state, check what already happened, and use the current `ref` and `seq`. Refs work only inside the same interact session. A text selector such as `Done` does not need a stored ref. Use `seq` only together with a `ref`. Prefer labels and ids over coordinates. The `Dictate` and dictation buttons and some scroll bars appear twice in the tree, so do not treat them as two separate controls.
