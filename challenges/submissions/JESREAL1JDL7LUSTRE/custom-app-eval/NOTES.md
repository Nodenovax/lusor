# Custom app eval notes

## App and flow

- App: FreshBasket (`com.example.freshbasket`), a fictional grocery delivery app.
- Flow: Dismiss a FreshBasket Pass upsell sheet, apply the `"Organic"` filter, paginate past out-of-stock substitutes, pick the in-stock Organic Oat Milk substitute from duplicate `"Select"` buttons, check decimal checkout totals without promo distractors, and confirm the order.

## Failure modes modeled

1. `overlay_modal` (`seq 1`): A FreshBasket Pass bottom sheet intercepts taps to underlying controls until `"Maybe later"` (`com.example.freshbasket:id/upsell_dismiss`) is tapped. Tapping `"Start free trial"` is rejected.
2. `stale_ref` (`seq 2` to `seq 3`): Applying the `"Organic"` filter inserts a filter summary banner and `"Clear filters"` control on `seq 3`, advancing `seq` and shifting `e0..eN` refs. Reusing a cached ref throws `StaleRefError` with a fresh `err.screen`.
3. `scroll_pagination` (`seq 3` to `seq 4`): Page 1 (`Showing 1-2 of 4 organic matches`) contains no matching Oat Milk option and both visible `"Select"` buttons are disabled. The agent must tap `"Show more matches"` (`com.example.freshbasket:id/btn_next_page`) to reach page 2.
4. `duplicate_label` and `disabled_control` (`seq 3` and `seq 4`): Every substitute row shares the button text `"Select"` and resource ID `com.example.freshbasket:id/btn_select_sub`. Out-of-stock items set `enabled: false`. On `seq 4`, two enabled `"Select"` buttons exist (`"Organic Cashew Milk, 64 oz"` and `"Organic Unsweetened Oat Milk, 64 oz"`), so checking `enabled` alone is not enough.
5. `price_parsing` (`seq 5`): Checkout places three distractors (`Save $12.00 with FreshBasket Pass`, crossed-out `$48.50`, and `$2.75/unit`) ahead of the real subtotal (`$42.50`), delivery fee (`$4.99`), and service fee and tax (`$3.51`).

## Agent strategy

- Dismiss any blocking upsell sheet before touching underlying controls.
- Re-snapshot after every state-changing tap and wrap taps in `tapResolved`, which catches `err.code === "stale_ref"`, re-resolves on `err.screen`, and retries once.
- Check for a matching substitute on the current page before paginating with `"Show more matches"`.
- Pair each clickable, enabled `"Select"` button to its row title by vertical bounds midpoint (`titleTop - 40 <= btnMidY < nextTitleTop` and `btnMidY - titleTop < 220`), so row order and ref shifts do not change selection.
- Parse USD amounts into integer cents to avoid floating-point drift, sum subtotal, delivery fee, and fees and tax, and compare the sum against `confirm_grand_total` on `seq 6`.

## Shifted-ref coverage

`test.mjs` runs three checks with zero external dependencies:

1. Direct trap enforcement against `SimulatedDevice` for modal interception, upsell rejection, `StaleRefError`, ambiguous selector rejection, disabled button rejection, and wrong-substitute rejection.
2. Base fixture run (`Cedar Market`, `Organic Unsweetened Oat Milk, 64 oz`, `$42.50 + $4.99 + $3.51 = $51.00`, `FB-73914`).
3. Mutated fixture run that inserts dynamic banners on `seq 2`, `seq 3`, `seq 4`, and `seq 5`, renumbers `e0..eN` refs, reorders the `seq 4` rows so Oat Milk moves from row 3 to row 1 with updated `bounds`, and changes store, item name, prices, distractors, and confirmation code (`Harbor Grocers`, `Organic Barista Oat Milk, 64 oz`, `$56.25 + $3.99 + $4.76 = $65.00`, `FB-90428`).

## Data anonymization

All store names, product names, prices, and order codes in `screens.json` are fictional and contain no personal data.
