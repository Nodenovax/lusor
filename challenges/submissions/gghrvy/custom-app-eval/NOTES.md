# PasaPay bill payment eval

## App and flow

PasaPay is a fictional Philippine e-wallet. The task: pay the MetroLight Power electricity bill for the saved account ending 4417 and return the reference number. The agent pages through the biller list, picks the exact biller, dismisses a notice without turning on Auto-Pay, taps the right "Pay" among three identical buttons, checks the total on the review screen against a spending cap and a human approval, taps "Pay now" once, and reads the receipt.

## Failure modes modeled

- `scroll_pagination` (seq 1 to 2): the real biller is on page 2, and page 1 has the lookalike "MetroLight Power Co-op". Real biller lists are long and full of similar names.
- `overlay_modal` (seq 3): a "payments post within 24 hours" notice covers the accounts, with "Set up Auto-Pay" as the big button and "Got it" below it. Wallets push upsells inside dialogs like this.
- `stale_ref` (seq 3 to 4): amounts finish loading and an "Amounts updated just now" banner pushes every element down, so the old Pay ref (`e10`) now points at an amount text. Lazy-loaded data does this on real phones.
- `duplicate_label` (seq 4): three account rows each have a button labeled just "Pay". Only the row tells you which account it pays.
- `disabled_control` (seq 4): the "Shop •••• 9032" account is locked and its Pay is disabled. Wallets lock accounts until ID is verified.
- `price_parsing` (seq 5): previous balance, a struck-through original amount, a "₱20 cashback" promo and the wallet balance all sit near the real amount due, fee and total. Review screens are crowded like this.

## Beyond the trap list

- **Spending cap:** the agent refuses if the verified total is over `maxTotalCentavos`, even by ₱0.01.
- **Approval gate:** it stops before "Pay now" and returns a summary (biller, account, amount due, fee, total) unless an approver returns exactly `true`.
- **Exactly-once payment:** only one function can tap "Pay now", guarded by a `paid` flag. If the result is "Processing…", it taps "Refresh status" up to 3 times and never taps "Try again". If it's still processing, it returns `unknown_outcome` and says to check transaction history.
- **Total verification:** amount due + fee must equal the displayed Total, or it refuses.
- **Review verification:** the review screen must show the chosen biller and account, or it refuses before reading any amounts.

The approval gate and spending cap follow the pattern in the repo's `kits/authenticated-purchase` kit.

## Agent strategy

- Fresh `snapshot()` before every decision. No ref is ever cached or hardcoded.
- Biller names match exactly (trimmed), so "MetroLight Power Co-op" never matches.
- Accounts are split into groups top to bottom, each starting at an account label. The agent uses the Pay inside the group whose digits after the "••••" mask equal the target last 4 exactly (so "•••• 14417" is not "4417"), and refuses if that Pay is disabled.
- Prices are read by label row: the value to the right of "Amount due", "Convenience fee" or "Total" on the same row. `res` is only a fallback.
- All money is integer centavos (`parsePeso("₱1,842.50") === 184250`).
- On `StaleRefError`, it takes a new snapshot, finds the same target again by meaning, and retries (at most 2 retries).

## Shifted-ref test

`shiftFixture()` inserts an "Offline mode" banner at the top of every screen, pushes all other elements down 80px and renumbers refs. It moves the new target row ("Lola's house •••• 5521") from the middle to the top, so its position and ref differ from the base target's. It also changes the values: amount due ₱2,104.75, fee ₱20.00, total ₱2,124.75, other numbers on the review screen, reference `PP-9X2M-5530`, and the target account becomes "Lola's house •••• 5521". The shifted run raises the cap to ₱2,500, since ₱2,124.75 is over the default ₱2,000.

The simulator only gives the agent `{ seq, elements }`, throws `StaleRefError` on an old seq, and rejects disabled, blocked or off-route taps. Every test also checks there were no bad taps and the expected number of "Pay now" taps (0 or 1).

1. Base run: paid, `PP-7Q4K-2291`, total 185750, exact tap order
2. Shifted run (account 5521): paid, `PP-9X2M-5530`, total 212475
3. Shifted fixture check: the target row really moved to the top and its Pay ref changed
4. Trap self-check: each of the 6 traps fires in the simulator (lookalike biller rejected, Pay behind the dialog blocked, Auto-Pay rejected, old ref throws `StaleRefError`, three "Pay" buttons, disabled Pay refused, first ₱ on the review screen is not the total)
5. Over the cap (₱1,500): refused
6. Over by one centavo: cap 185749 refused, cap 185750 paid
7. No approver: `needs_approval` with the right summary
8. Approver says no: `declined`
9. Total shown as ₱1,875.50: `refused_total_mismatch`
10. Processing then success: paid, 2 refreshes, 0 "Try again"
11. Processing forever: `unknown_outcome`, 3 refreshes, 0 "Try again"
12. Screen re-renders right before the Pay tap: one stale tap, recovered, paid
13. Target account locked (9032): refused, disabled Pay never tapped
14. Biller missing: `biller_not_found` after paging
15. Review screen shows a different account: `refused_review_mismatch`
16. Another account labeled "•••• 14417" sits above the target: the agent still pays from 4417

I also broke the agent on purpose 13 ways and confirmed at least one test fails each time: prefix biller match, `endsWith` last-4 match, first Pay on screen, last enabled Pay, Pay by row position, first ₱ on screen as the price, no stale retry, `>=` cap check, no total check, no review check, paying with no approver, tapping "Try again", and tapping "Set up Auto-Pay".

## How to run

```bash
cd challenges/submissions/gghrvy/custom-app-eval && node test.mjs
node challenges/custom-app-eval/validate.mjs challenges/submissions/gghrvy/custom-app-eval
```

Node 18+, no dependencies.

## Data

Everything is fictional: PasaPay, MetroLight Power, the accounts, amounts and reference numbers. No personal data.
