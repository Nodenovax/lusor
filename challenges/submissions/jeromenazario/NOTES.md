# StayBook agent: debugging notes

`node challenges/mobile-agent-debug/check.mjs challenges/submissions/jeromenazario/solution.mjs` passes both the default and shifted fixtures.

One idea carries the whole fix: **resolve every target on the live screen with a stable selector (resource id, plus text where needed), right before tapping.** A ref is only trusted for the snapshot it came from.

## Bug 1: wrong stay total
**Cause:** `parseFirstDollarAmount` took the first `$` on the screen. In the default fixture that's the promo sheet's `$9.99` (so it returned `9`). On checkout it would be the crossed-out `$645`, then the nightly rate.
**Fix:** read `room_subtotal` and `taxes_and_fees` by resource id, compute `total = subtotal + taxes`, and parse `nights` from the subtotal label. After confirming, the agent checks the result against `confirm_grand_total` and throws on a mismatch, so a wrong total fails loudly instead of being returned.

## Bug 2: promo modal intercepts taps
**Cause:** on seq 1, the StayBook Plus sheet swallows every tap except "Not now". The starter tapped the filter chip underneath and never left seq 1.
**Fix:** if `promo_dismiss` is on screen, tap it ("Not now"). It's matched by resource id, so "Join Plus" can never be hit by accident.

## Bug 3: StaleRefError after the filter tap
**Cause:** the starter cached the Harborview ref from seq 1 and reused it after the screen changed. Refs are scoped to a snapshot. Applying the filter moves the card (`e6` → `e5`), and the shifted fixture inserts a banner that moves it again.
**Fix:** `tapWhere()` takes a fresh snapshot and re-resolves the card by `hotel_card_title` + text. As a backstop, if a ref still goes stale between snapshot and tap, it re-resolves once against `err.screen` and retries. It never clears or re-taps the filter. I tested that backstop by forcing a stale seq-2 screen onto the agent after the filter tap: it caught one `StaleRefError`, recovered, and finished the booking.

## Bug 4: two "Book" buttons
**Cause:** the starter took the first `Book`, which belongs to the sold-out Standard Queen and is disabled.
**Fix:** pick the `btn_book` that is `enabled && clickable`. The room name comes from the nearest `room_title` above that button, so the result reports the room actually booked rather than a hardcoded value.

## Other hardening
- `findOne()` requires exactly one match and throws with the seq and screen name otherwise, so a layout change surfaces as a clear error instead of a wrong tap.
- Every tap checks `result.ok` and throws with the harness's `reason` on rejection.
- Missing values (night count, room title, a price, the confirmation code) throw instead of returning `null`, `0`, or `""`.
- Hotel, room, nights, prices, and the confirmation code are all read from the screens. The only fixed input is the hotel to book.
- Prices with thousands separators or cents (`$1,204.50`) parse correctly.
