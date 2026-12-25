# StayBook debugging notes

The starter stays on the first screen. Its ignored tap failures leave the promo visible, so the price parser reports the first digits of the $9.99 membership fee.

1. **Promo sheet.** Dismiss the sheet using `promo_dismiss` before applying the filter. Check every tap result so a rejected action stops the flow at its source.
2. **Stale hotel ref.** Applying the filter replaces the results. Read a new snapshot after every successful tap and find Harborview Hotel by resource ID and title in the filtered tree.
3. **Duplicate Book buttons.** Require a single enabled, clickable Book control. The sold-out room is still present, and its position is irrelevant.
4. **Stay total.** Read the room subtotal and taxes by resource ID, add them with decimal arithmetic, and check the charged total on the receipt. Read the confirmation code from that same receipt.

Run from the repository root with Python 3.9 or later.

```sh
python3 challenges/mobile-agent-debug/check.py challenges/submissions/MarcEsteban04/solution.py
```

The base stay totals $606 ($540 + $66). The shifted fixture moves the hotel, changes the confirmation code and raises the total to $708 ($630 + $78).
