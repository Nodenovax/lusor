# Custom app eval notes: ReelPass cinema ticket booking (`ihateriella`)

## App and flow

- **App:** ReelPass (`com.example.reelpass`), a fictional cinema ticketing app.
- **Goal:** Book 2 tickets for **The Quiet Orchard** in the **Standard** format, at the earliest showing at or after **7:00 PM** that is not sold out, and return the price breakdown and booking code.
- **Screens (6):** Now showing with a membership sheet → Now showing page 1 → Now showing page 2 → showtimes → order review → booking confirmed.

Expected result on the base fixture:

```json
{ "film": "The Quiet Orchard", "format": "Standard", "showtime": "7:40 PM", "tickets": 2,
  "ticketPriceUsd": 14.5, "subtotalUsd": 29, "feesUsd": 3, "totalUsd": 32, "bookingCode": "RP-7H2K9" }
```

## Failure modes modeled

| Trap | Where | What goes wrong for a naive agent |
| --- | --- | --- |
| `overlay_modal` | seq 1 | The ReelPass Plus sheet intercepts every tap on the list behind it. **Start free trial** is a wrong choice, only **Maybe later** dismisses it. |
| `scroll_pagination` | seq 2 → 3 | The film is not on page 1. Page 1 does list **The Quiet Orchard 2: Harvest**, so a prefix or substring match books the sequel instead of paging. |
| `stale_ref` | seq 2 → 3 | **Show more movies** replaces the list. A ref cached on seq 2 throws `stale_ref` on seq 3, and the same `eN` now points at a different element. |
| `duplicate_label` | seq 3, seq 4 | Every movie card has an identical **Showtimes** button with the same `res` and `desc`. On seq 4, **7:40 PM** appears under both Standard and Luxe Recliner. |
| `disabled_control` | seq 4 | The earliest Standard showing after 7:00 PM (**7:10 PM**) is sold out and disabled. The same time under Luxe Recliner is enabled but is the wrong format. |
| `price_parsing` | seq 5 | `Was $34.00`, `2 × $14.50`, `you save $5.00` and `Plus members pay $26.10` all appear on screen with the real rows. The first dollar figure is the crossed-out price. |

Wrong choices are not dead ends in the fixture. The simulated device rejects them with a reason (`wrong_movie`, `wrong_format`, `wrong_showtime`, `accepted_upsell`) and records them, and the test requires the agent to finish with **zero** rejected taps, so an agent cannot pass by trying buttons until one works.

## Agent strategy

- **Observe, then act.** Each step takes a fresh snapshot and decides what kind of screen it is from what is on it. Nothing assumes a fixed screen order, so the same code handles a run with no sheet or with the film on page 1.
- **Refs live for one snapshot.** A ref is always resolved from the snapshot it is tapped with. If the device still reports `stale_ref`, `tapFresh` resolves the same target again on the screen attached to the error and retries once, rather than restarting.
- **Exact titles.** The film is matched on its whole normalized title, never a prefix or substring.
- **Position resolves duplicates.** Identical buttons are told apart by layout: a **Showtimes** button belongs to the title whose card it sits in, and a time chip belongs to the format header above it. No `index` guessing.
- **Pick by rule, not by label.** Showtimes are parsed to minutes; the agent takes the earliest chip in the right format that is at or after the requested time and is both clickable and enabled.
- **Prices from rows, checked by arithmetic.** Only label/amount pairs on the same row count. The agent works in cents and verifies quantity × unit price = subtotal, subtotal + fees = total, and amount paid on the confirmation = reviewed total. Dollar figures in free text are never read.
- **Stop when unsure.** If the film is not listed, no showing qualifies, the ticket count differs, or the order does not add up, the agent raises `AgentError` before confirming anything.

## Shifted-ref run

`test.mjs` clones `screens.json` and changes it before the second run:

- Inserts a banner under the heading on seq 1, 2 and 3 and an extra fee row on seq 5, renumbering `e0..eN` and moving the bounds of everything below.
- Rewords the sheet's dismiss button from **Maybe later** to **Not now**.
- Changes the goal to 3 tickets for **Tin Comet** in **Luxe Recliner** at or after 6:30 PM, so the correct card, section and chip are all different ones.
- Replaces the showtimes (the sold-out chip is now 6:50 PM, the answer is 8:15 PM) and puts the wanted format in the second section.
- Changes every price (3 x $19.25 = $57.75, two fee rows totalling $6.75, total $64.50), sets the savings figure equal to the ticket price as a distractor, and changes the booking code to `RP-3QX8M`.

The test file also covers:

- Direct checks that the device enforces each trap (interception, stale ref, ambiguous selector, disabled control).
- A short-path run that starts with no sheet and finds the film on page 1 (visits seq 2, 4, 5, 6).
- Four refusal runs: sequel-only title match, no showing late enough, wrong ticket count, and an order that does not add up.
- A unit check of stale-ref recovery in `tapFresh`.

## How to run

```bash
node challenges/submissions/ihateriella/custom-app-eval/test.mjs
node challenges/custom-app-eval/validate.mjs challenges/submissions/ihateriella/custom-app-eval
```

## Data anonymization

All film titles, showtimes, prices, hall numbers and booking codes are fictional. The fixture contains no personal data, accounts or payment details.
