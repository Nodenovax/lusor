# Custom app eval notes

**App/flow:** QuickCart (`com.example.quickcart`)

**Goal:** Complete a fictional pickup order from the filtered menu and return the confirmed order code and total.

## Failure modes

- `overlay_modal`: A pickup promo modal blocks the menu. The agent must dismiss it using **“No thanks”** before continuing.
- `stale_ref`: After applying the Dairy-free filter, the Iced Oat Latte reference shifts from `e2` to `e3`.

## Agent strategy

1. Dismiss the promo overlay.
2. Apply the Dairy-free filter.
3. Re-read the updated screen after the filter changes the UI.
4. Find the Iced Oat Latte again using its visible text and fresh reference.
5. Complete the pickup order.
6. Read the confirmation screen for the order code and semantic total.

## Shifted-ref test

The test runs the agent against the base fixture and a mutated fixture. The mutated version inserts an extra banner, renumbers element references, and changes dynamic values such as the item price and confirmation code. The agent must use the updated screen data instead of hardcoding references or values.

All app data is fictional and contains no personal information.
