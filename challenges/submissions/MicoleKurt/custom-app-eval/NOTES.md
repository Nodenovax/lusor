# LaneTag: reload a toll tag, once

## App and flow

LaneTag (`com.example.lanetag`) is a fictional app for prepaid toll RFID tags. The task: put ₱500.00 on the active tag for plate `LTX 4182`, leave Auto-reload off, spend at most ₱520.00, and return the reference number once the balance has posted.

Six screens: tag list under a low-balance sheet, tag list, amount, review, processing, posted.

The hard part is that several wrong paths look like success. Reloading the replaced tag, leaving Auto-reload on, or stopping at "Payment received" would all end on a friendly screen.

## Failure modes

| Trap | Where | What a careless agent does |
| --- | --- | --- |
| `overlay_modal` | seq 1 | Taps the covered list, or accepts "Turn on Auto-reload" to clear the sheet |
| `duplicate_label` | seq 1, 2 | Taps the first of three "Reload" buttons. Two cards also share the same plate |
| `disabled_control` | seq 1, 2 | Picks the first card for the plate, which is the replaced tag with Reload disabled |
| `stale_ref` | seq 3 | Taps the ₱500.00 chip, then reuses the switch's old ref. The note above disappears, so that ref now points at another control |
| `price_parsing` | seq 3, 4 | Reads the ₱535.00 counter price or the ₱25.00 saving instead of the ₱510.00 total |

Two more that are not in the allowed trap list: Auto-reload is already on when the amount screen opens, and "Reload again" sits under "Refresh" while the payment is processing.

## Agent strategy

- Each `{ ref, seq }` is used for one tap, from the read just before it.
- A Reload button is matched to its tag by the card's bounds, not by list order.
- Settings are read first, changed only if wrong, then read again.
- The review must match the goal (plate, tag, amount, Auto-reload), the total must equal amount plus fee, and the price on the Pay button must equal the total. Any mismatch stops the run before Pay.
- Pay is tapped at most once. If the reply is lost, the agent reads the screen instead of tapping again.
- Success needs status "Posted" and a new balance equal to the old balance plus the amount. Otherwise it returns `pending` or `unknown`.

## Tests

Run `node test.mjs`. `device.mjs` is the simulated phone. It counts charges, so the tests check what happened and not only what the agent returned.

The shifted-ref run adds a notice (with its own price) to the top of every screen, moves the target card to the top of the tree, renumbers every ref, and changes the tag number, balance, fee, total and reference.

Other runs cover a late sheet over the review, a lost Pay reply before and after the charge, slow posting, a switch that will not turn off, two active tags, a hidden charge, and a wrong value in each review and receipt field.

I also removed or broke 23 of the agent's checks one at a time. The tests failed for every one.

## Limits

- The app is invented and was not tested on a real phone. Screens change only when tapped, so animation and loading delays are not modeled.
- The agent knows this app's labels and view ids. A renamed label makes it stop, not guess.
- All plates, tags, prices and references are fictional.
