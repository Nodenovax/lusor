# StayBook debugging notes

## What went wrong

The starter never left the first screen. The StayBook Plus offer blocked the filter tap, and the price parser picked up $9 from the $9.99 membership offer.

## Fixes

1. **Dismiss the offer.** Tap "Not now" before applying "Free cancellation". Check the result of each tap so a rejected action stops the flow immediately.
2. **Refresh the hotel reference.** Applying the filter changes the results and invalidates the previous screen's references. Take a fresh snapshot after each successful tap, then find Harborview Hotel by resource ID and name in the filtered results.
3. **Choose the available room.** Both rooms have a "Book" button, but the first one belongs to the sold-out Standard Queen. Select the only enabled, clickable `btn_book` button. This picks the Deluxe King even if the room order changes.
4. **Calculate the full stay total.** The first checkout price is a crossed-out offer. Read `room_subtotal` and `taxes_and_fees` by resource ID and add them once. After confirmation, compare the sum with `confirm_grand_total` and read the confirmation code from the receipt.

## Verification

Run from the repository root with Python 3.9 or later.

```sh
python challenges/mobile-agent-debug/check.py challenges/submissions/goodstar20/solution.py
```

| Fixture | Room subtotal | Taxes and fees | Total | Result |
| --- | ---: | ---: | ---: | --- |
| Default | $540 | $66 | $606 | Pass |
| Shifted references and prices | $630 | $78 | $708 | Pass |
