# StayBook mobile agent debugging notes

## Goal

Complete a 3-night StayBook booking at Harborview Hotel with the Free cancellation filter enabled and return the exact room subtotal, taxes, grand total, and confirmation code.

## Root causes and fixes

### 1. Wrong stay total on checkout

- Root cause: The starter called `parseFirstDollarAmount(checkoutScreen)` and grabbed the first dollar figure on `seq 5`, which is the crossed-out promo price (`$645`). It also returned `taxesUsd: 0` instead of adding taxes and fees.
- Fix: Select the room subtotal element by resource ID `com.staybook.app:id/room_subtotal` (with a text fallback matching `total for N nights`) and the taxes element by `com.staybook.app:id/taxes_and_fees` (with a `taxes and fees` fallback). Sum both values for `totalUsd` and verify the sum against `com.staybook.app:id/confirm_grand_total` on `seq 6`.

### 2. Promotional modal intercepts taps

- Root cause: On `seq 1`, the StayBook Plus sheet intercepts taps to underlying controls until dismissed. The starter ignored the sheet and tapped `"Free cancellation"` directly.
- Fix: Detect the dismiss control (`com.staybook.app:id/promo_dismiss` or an enabled, clickable `"Not now"` button), tap it, and take a fresh `device.snapshot()` before applying filters.

### 3. StaleRefError after tapping the filter chip

- Root cause: The starter cached `Harborview Hotel`'s ref from `seq 2` and reused it after tapping `"Free cancellation"`. That transition advances `seq` to `3` and shifts element refs, triggering `StaleRefError`.
- Fix: Call `device.snapshot()` after every state-changing tap instead of caching refs across transitions. All taps go through `tapResolved`, which also catches `err.code === "stale_ref"`, re-resolves the target against `err.screen`, and retries once with `err.screen.seq` without restarting or clearing the filter.

### 4. Duplicate `"Book"` buttons with a disabled first match

- Root cause: On `seq 4`, both `"Standard Queen"` (sold out, `enabled: false`) and `"Deluxe King"` (available, `enabled: true`) use the label `"Book"` and resource ID `com.staybook.app:id/btn_book`. The starter used `.find((el) => el.text === "Book")`, which returned the disabled button at index `0`.
- Fix: Filter candidates for `clickable === true` and `enabled === true` so the agent selects the available room regardless of button ordering or ref shifts.

## Verification

- Baseline starter check: `node challenges/mobile-agent-debug/check.mjs` fails before the fix.
- Solution check: `node challenges/mobile-agent-debug/check.mjs "challenges/submissions/JESREAL1JDL7LUSTRE/solution.mjs"` passes both the default fixture (`$540 + $66 = $606`, `SB-84920`) and the shifted fixture (`$630 + $78 = $708`, `SB-91042`).
