# Mobile Agent Debug Submission Notes (`InstamedSquared`)

## Summary of Bugs & Fixes

1. **Blocking StayBook Plus Promo Modal (`seq 1`)**
   - **Root cause:** The starter tried to tap `"Free cancellation"` immediately while `modalOpen: true` intercepted all taps to underlying search controls.
   - **Fix:** Check the initial snapshot for the dismissible promo button (`com.staybook.app:id/promo_dismiss` / `"Not now"` with `clickable && enabled`), tap it first without touching `"Join Plus"`, and take a fresh snapshot on `seq 2`.

2. **Stale Generational Ref After Filter Tap (`seq 2 -> seq 3`)**
   - **Root cause:** The starter cached `Harborview Hotel`'s ref from the pre-filter screen and reused it with the old `seq` after tapping `"Free cancellation"`. Changing the filter advances `seq` and shifts element indices (and even further when dynamic banners are inserted in the shifted fixture), triggering `StaleRefError`.
   - **Fix:** Take a fresh `device.snapshot()` after each state-changing tap and dynamically re-resolve `"Harborview Hotel"` by resource ID and text (`com.staybook.app:id/hotel_card_title`). Added `tapResolved()` with in-place `StaleRefError` recovery using `err.screen` so no filter reset or flow restart is ever needed.

3. **Multiple `"Book"` Buttons with Disabled Sold-Out Room (`seq 4`)**
   - **Root cause:** The starter picked the first element matching `text === "Book"` (index `0`, `"Standard Queen"`, which is sold out with `enabled: false`).
   - **Fix:** Filter room action buttons on `clickable && enabled` (matched via `com.staybook.app:id/btn_book` / `"Book"`), selecting the available `"Deluxe King"` button without hardcoding an index or ref.

4. **Incorrect Stay Total Parsed on Checkout (`seq 5`)**
   - **Root cause:** `parseFirstDollarAmount()` grabbed the first `$` string in the UI tree (`$645`, the crossed-out promo price) and left taxes at `0`.
   - **Fix:** Extract `roomSubtotalUsd` from `com.staybook.app:id/room_subtotal` and `taxesUsd` from `com.staybook.app:id/taxes_and_fees` (with semantic text fallbacks), sum `totalUsd = roomSubtotalUsd + taxesUsd`, extract `hotel`, `room`, and `nights` dynamically from the checkout elements, and cross-check `totalUsd` against `com.staybook.app:id/confirm_grand_total` on `seq 6`.

## Verification

- Verified locally with `node challenges/mobile-agent-debug/check.mjs challenges/submissions/InstamedSquared/solution.mjs` — both the default fixture (`$540 + $66 = $606`, `SB-84920`) and the shifted-ref fixture (`$630 + $78 = $708`, `SB-91042`) pass (`ALL CHECKS PASSED`).
