# Track 1 notes: ajaxarrow

**Result:** `node challenges/mobile-agent-debug/check.mjs challenges/submissions/ajaxarrow/solution.mjs` passes the default and shifted fixtures. Standard library only; harness, checker and fixtures untouched.

## Strategy

The starter grabs element refs once and reuses them, and it never looks at what `tap()` returns. Both habits break on a real device, where the UI tree is rebuilt after every state change.

My agent works step by step:

1. Snapshot the current screen.
2. Pick the target with a predicate on `res` (plus `text` or `enabled` when the id is shared).
3. Tap it with `{ ref, seq }` from that same snapshot.
4. Treat `ok: false` as an error, and treat `stale_ref` as "pick again on `err.screen`, retry once".

That logic lives in `tapTarget(device, pick, what)`, so each step in `bookStay` reads as one line of intent.

## The four bugs

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 1 | Wrong total | First `$` on the screen wins. With the modal still open that is `$9` from the upsell; on checkout it would be the struck-out `$645`. Taxes hardcoded to 0. | Parse `room_subtotal` and `taxes_and_fees` by id and add them. `nights` comes from the subtotal text. The sum is checked against `confirm_grand_total` after booking. |
| 2 | Taps do nothing on seq 1 | The Plus sheet (`modalOpen`) swallows taps, and the starter ignores `intercepted`. | If `promo_dismiss` is present, tap it first. `promo_accept` is never a candidate. |
| 3 | `StaleRefError` on the hotel tap | The hotel ref was read before the filter tap moved seq 2 to 3 and shifted refs (e6 to e5). | Resolve the hotel on the current snapshot. If a ref is still stale, re-pick on `err.screen` and retry once, without touching the filter. |
| 4 | Sold-out room tapped | First "Book" is the disabled Standard Queen one. | Choose the `btn_book` with `enabled && clickable`, and take the room name from the closest `room_title` above it by `bounds`. |

## Extra check

The stale path does not fire in the normal flow (every step snapshots first), so I forced it: I handed the agent the old seq-2 screen once when it looked for the hotel. Result: one stale error, re-resolved to `e5`, booking finished on seq 6 with the filter kept.
