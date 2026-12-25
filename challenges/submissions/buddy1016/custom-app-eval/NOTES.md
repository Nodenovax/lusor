# Custom app eval notes: RideLoop ride request (`buddy1016`)

## App and flow

- **App:** RideLoop (`com.example.rideloop`), a fictional ride-hailing app.
- **Goal:** Request a **Comfort** ride to the saved place **Harbor Station**, then return the fare breakdown and trip code.
- **Screens (6):** home with RidePass upsell sheet → home → ride options page 1 → ride options page 2 → confirm ride → ride requested.

Expected result on the base fixture:

```json
{ "destination": "Harbor Station", "rideClass": "Comfort", "fareUsd": 24.5,
  "bookingFeeUsd": 2.5, "totalUsd": 27, "tripCode": "RL-4827Q" }
```

## Failure modes modeled (all 6)

| Trap | Where | What goes wrong for a naive agent |
| --- | --- | --- |
| `overlay_modal` | seq 1 | The RidePass sheet intercepts every tap until **Not now** is tapped. **Join RidePass** is a penalized upsell, not a dismissal. |
| `scroll_pagination` | seq 3 → 4 | Comfort is not on the first ride page; the agent must tap **More rides** to find it. |
| `disabled_control` | seq 3 | Economy is listed first with "No drivers nearby" and a disabled **Select** button. |
| `stale_ref` | seq 3 → 4 | **More rides** replaces the list and shifts every `eN`; a ref cached on seq 3 throws `stale_ref` on seq 4. |
| `duplicate_label` | seq 4 | Every card has an identical **Select** button. The first enabled one belongs to **Comfort Pet**, which also matches a substring search for "Comfort". |
| `price_parsing` | seq 5 | The checkout shows a strike-through `$31.00`, a `$1.85/mile` rate and `You save $6.50` before the actual fare, fee and total. |

## Agent strategy (`solution.mjs`)

- **No cached refs.** Every tap goes through `tapResolved(device, label, resolve)`: take a fresh snapshot, resolve the target, then tap `{ ref, seq }`. If a `stale_ref` error still occurs, the target is re-resolved against `err.screen` and retried without restarting the flow.
- **Overlay first.** If a `promo_dismiss` control is on screen, the agent taps it and checks again (bounded loop). It never touches `promo_accept`.
- **Pagination.** The agent looks for the target ride on the current page and follows `btn_more_rides` until it appears, up to 5 pages. If the button disappears first, it raises an error instead of guessing.
- **Row-scoped duplicates.** The agent finds the `ride_card` whose `ride_title` is an *exact* match for the requested class (so "Comfort" doesn't match "Comfort Pet"). It then takes the single `btn_select` whose bounds lie inside that card. Disabled buttons cause an error instead of a tap.
- **Semantic money parsing.** Amounts are read by resource ID (`fare_base`, `fare_fee`, `fare_total`, `charged_total`) and handled as integer cents. The agent checks that fare + fee = total, that the fare quoted on the ride card matches the checkout fare, and that the charged amount matches the total.
- Every tap must succeed and change `seq`, so a silently rejected tap can't go unnoticed.

## Test (`test.mjs`)

`test.mjs` contains a zero-dependency simulated device with Lusor-style generational refs. Internal fixture fields (`next`, `penalty`, `onModal`, `group`) are stripped from snapshots, so the agent only sees standard element fields. The test runs in three parts:

1. **Trap self-checks** prove each declared trap really fires on the fixture: the modal intercepts taps, the upsell is penalized, Comfort is missing from page 1, the disabled tap is rejected, a cached ref throws `stale_ref`, the bare `Select` selector is ambiguous, index 0 and the substring match pick Comfort Pet, and the first `$` on checkout is the strike-through price.
2. **Base run** checks the exact transitions `1→2→3→4→5→6`, no rejected/stale taps, no penalties, the final seq 6, and every field of the result.
3. **Shifted run** builds a mutated fixture:
   - inserts banners on seq 3 and seq 4, so refs are renumbered;
   - **swaps the Comfort and Comfort Pet cards on screen** (bounds and reading order), so the right Select moves from `e12` to `e8` and is now first;
   - changes every price and the trip code (`$26.75 + $2.75 = $29.50`, `RL-9031X`).

   It then re-asserts the same checks against the new values.

I also confirmed the test fails against three deliberately broken agents: substring ride matching, parsing the strike-through price, and skipping the overlay.

## Data anonymization

The app, places, prices and codes are all fictional. The fixture contains no personal data.
