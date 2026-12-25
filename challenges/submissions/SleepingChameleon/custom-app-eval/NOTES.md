# Custom app eval notes

## Flow

The user books a ferry trip screen by screen:

1. On screen 1 (`promo`, `seq 1`), close the promotional popup by tapping `com.example.ferry:id/promo_close`.
2. On screen 2 (`trips`, `seq 2`), ignore the disabled 8 AM sold-out trip and tap the enabled 10 AM trip using `com.example.ferry:id/trip_select`.
3. On screen 3 (`fare`, `seq 3`), read the current total from `com.example.ferry:id/fare_total`, then tap `com.example.ferry:id/confirm`.
4. On screen 4 (`booked`, `seq 4`), read the confirmed booking code from `com.example.ferry:id/booking_code` and return it with the total.

## Traps

- Popup: `seq 1` contains only a close control. It must be tapped before the trip screen can be used.
- Sold-out trip: at `seq 2`, the 8 AM `"Select"` control is disabled and must not be tapped. The 10 AM `"Select"` control is the enabled choice.
- Old price: at `seq 3`, `PHP 650` is labeled `"Old price"` and is non-clickable. The actual value to use is `PHP 500` from the element labeled `"Total"`.

## Strategy

Find elements by stable `res` IDs and require `enabled` and, when tapping, `clickable`. Resource IDs identify the intended control or value, while `enabled` prevents attempts on disabled controls. Do not depend on `ref` values: refs are snapshots and can change when elements are inserted or reordered. The solution resolves the current ref from the fresh snapshot only to pass it to `tap`.

For reads, match the exact resource ID (`fare_total` or `booking_code`) rather than parsing the first price or searching by text. This avoids the old-price trap and makes the result independent of display ordering.

## Shifted-ref run

The shifted-ref test runs the same agent twice:

- Run 1 uses the original `screens.json` values and expects code `FB-1234` with total `PHP 500`.
- Run 2 clones every screen, inserts a non-clickable banner element at the start, and reassigns every element's `ref` to `e0`, `e1`, and onward. It also changes the fare total to `PHP 720` and the booking code to `FB-9876`.
- The second run verifies that the agent works after refs shift and expects code `FB-9876` with total `PHP 720`.
