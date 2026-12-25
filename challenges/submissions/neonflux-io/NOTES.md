# mobile-agent-debug: notes

Verifier: `node challenges/mobile-agent-debug/check.mjs challenges/submissions/<handle>/solution.mjs` passes both the default and shifted fixtures (exit 0).

## Approach

The four bugs share one root cause: the starter treats the screen as static. It caches refs, trusts element order, and grabs the first matching thing. My fix applies one rule throughout: **remember what an element is, not where it was.** Each step reads a fresh snapshot, picks its target by resource id (plus text or `enabled` where the id repeats), and taps by `{ ref, seq }` so a stale target fails loudly instead of hitting the wrong element. A small `tapFresh` helper also throws on any rejected tap (`ok: false`). The starter ignored these results, so a swallowed tap went unnoticed until the very end.

## Bugs

### 1. Wrong stay total
- **Cause:** `parseFirstDollarAmount` returned the first `$` on screen. On checkout that is the crossed-out `$645` promo price. Because the starter never dismissed the modal, it actually returned `$9` from the "$9.99/mo" upsell text. Taxes were hardcoded to `0`.
- **Fix:** Read the labelled fields: `room_subtotal` (`$540 total for 3 nights`, which also gives `nights`) and `taxes_and_fees` (`+ $66`), then total = 540 + 66 = 606. The amount parser handles commas and cents. After confirming, I check that `confirm_grand_total` matches the computed total, so a pricing mismatch throws instead of returning a wrong summary.

### 2. Promo modal intercepts taps
- **Cause:** On seq 1 the StayBook Plus sheet intercepts every tap. The starter tapped the filter chip underneath it and ignored the `intercepted` result.
- **Fix:** If `promo_dismiss` is on screen, tap "Not now" (never `promo_accept` / "Join Plus") before anything else. The check is conditional, so the agent also works when the sheet doesn't appear.

### 3. StaleRefError after the filter tap
- **Cause:** The starter cached the hotel's ref from an earlier snapshot. Tapping "Free cancellation" moved seq from 2 to 3 and shifted refs (`e6` became `e5`), so the cached `{ ref, seq }` was stale.
- **Fix:** Take a fresh snapshot after every state-changing tap and resolve the hotel by `hotel_card_title` plus its text. As a safety net, `tapFresh` catches `stale_ref`, re-runs the same picker against `err.screen`, and retries once without restarting or clearing the filter. I tested this path separately by tapping with the old seq-2 screen: the stale `e6` was re-resolved to `e5` and the retry advanced to seq 4.

### 4. Two "Book" buttons
- **Cause:** The starter tapped the first "Book" button, which belongs to the sold-out Standard Queen and is disabled.
- **Fix:** Select the `btn_book` that is `enabled` and `clickable`, and read the room name from the nearest `room_title` above it (by `bounds`). The returned `room` therefore comes from the screen rather than a hardcoded string.

## Constraints
Node 18+ standard library only. No changes to `harness.mjs`, `check.mjs`, or fixtures.
