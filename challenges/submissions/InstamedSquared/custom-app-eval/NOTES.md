# Custom App Eval Notes — SkyHop Airlines (`InstamedSquared`)

## App and Flow

- **App:** SkyHop Airlines (`com.example.skyhop`) — fictional airline seat-selection and upgrade flow.
- **Goal:** Dismiss a Priority Pass upsell sheet, apply the `"Extra legroom"` filter, paginate from rows 1–8 to rows 9–16, select the available window seat, confirm the upgrade checkout, and return the confirmed flight, seat, fee breakdown, and confirmation code.

## Failure Modes Modeled

1. `overlay_modal` (`seq 1`): A SkyHop Priority Pass bottom sheet intercepts taps to underlying seat-map controls until `"No thanks"` (`com.example.skyhop:id/upsell_dismiss`) is tapped. Tapping `"Add Priority Pass"` is rejected.
2. `stale_ref` (`seq 2 -> seq 3`): Tapping `"Extra legroom"` updates the seat map, advances `seq`, and shifts `e0..eN` element refs. Reusing a cached ref from `seq 2` throws `StaleRefError` with a fresh `err.screen`.
3. `scroll_pagination` (`seq 3 -> seq 4`): Filtered rows 1–8 contain zero available extra-legroom seats; the agent must detect that no enabled `"Select seat"` control exists on the current page and tap `"Next rows (9-16)"` (`com.example.skyhop:id/btn_next_rows`).
4. `duplicate_label` & `disabled_control` (`seq 4`): Rows 12A (occupied, `enabled: false`) and 12F (available, `enabled: true`) share identical `"Select seat"` button text (`com.example.skyhop:id/btn_select_seat`). Tapping by text without an index fails as ambiguous, and tapping index `0` fails because it is disabled.
5. `price_parsing` (`seq 5`): Checkout displays a crossed-out bundle price (`$119`) and a Wi-Fi add-on distractor (`$15/flight`) ahead of the real seat fee (`$42 seat selection fee`) and taxes (`+ $7 taxes and fees`).

## Agent Strategy

- Dismiss blocking overlays explicitly via semantic dismiss IDs/labels before touching underlying controls.
- Re-snapshot after state-changing transitions and wrap taps in `tapResolved()` with in-place `StaleRefError` recovery using `err.screen`.
- Check for an enabled target seat before paginating, and resolve duplicate labels by requiring `clickable && enabled`.
- Extract prices via semantic resource IDs (`seat_fee`, `seat_taxes`) with text-pattern fallbacks and cross-verify the sum against `confirm_grand_total` on `seq 6`.

## Shifted-Ref Coverage (`test.mjs`)

- Verifies trap enforcement directly (modal interception, `StaleRefError`, ambiguous duplicate label rejection, and disabled control rejection).
- Runs `selectFlightSeat()` on the base fixture (`SH-204`, Seat `12F`, `$42 + $7 = $49`, `SH-48219`) and on a mutated copy that inserts live banners on `seq 3` and `seq 4` (shifting `e0..eN` refs), changes the flight/seat (`SH-518`, Seat `14F`), updates prices (`$58 + $9 = $67`), and updates the confirmation code (`SH-73905`).

## Data Anonymization

- All airline names, flight codes, routes, seat numbers, prices, and confirmation codes in `screens.json` are completely fictional and contain zero personal data.
