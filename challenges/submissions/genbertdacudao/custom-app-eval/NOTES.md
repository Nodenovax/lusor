# Bright Smile Dental: book a cleaning

## App and flow

- App: Bright Smile Dental (`com.example.brightsmile`), fictional
- Goal: book the earliest open cleaning with Dr. Santos, then return the day, time, amount due today and booking code.

I picked this one because I've built the backend side of it before (an AI voice receptionist that books, reschedules and cancels dental appointments), so I know where these flows trip people up: an insurance prompt in the way, slots that look bookable but aren't, and a review screen full of numbers.

## Failure modes modeled

1. `overlay_modal`: on `seq 1` an "Add your insurance card" sheet is open. Taps on anything underneath it are intercepted until "Not now" is tapped. "Add card" is also clickable, so the agent has to pick the dismiss control, not just the first button in the sheet.
2. `stale_ref`: closing the sheet removes its four elements in place, so every ref on the home screen moves (`Book a visit` goes from `e8` to `e4`). The simulator also versions each snapshot, and any tap with an older snapshot's ref fails.
3. `duplicate_label`: the home screen has two "Book a visit" buttons. The first belongs to a whitening offer card and leads off the flow. On `seq 2` every service row has its own "Select".
4. `disabled_control`: every Tuesday slot is booked (`enabled: false`) but still on screen, next to an enabled "Join waitlist" button that isn't a booking.
5. `scroll_pagination`: the first open slot only appears after "Next day". Wednesday also gains a banner that shifts the slot refs again.
6. `price_parsing`: the review screen shows a crossed-out list price ($150), the clinic price ($120), an insurance credit (-$90), a promo ("Save $20 …") and the real amount due ($30).

## Agent approach

- Take a fresh snapshot before every tap and pick the target from it. No ref is kept across a tap.
- Close a sheet through the control described as dismiss/close.
- Pick between duplicate labels by meaning or position: the booking button whose description says "any service", and the "Select" whose bounds sit on the same row as the service name.
- Only consider slots that are enabled and belong to the dentist, sort them by time, and page with "Next day" (up to a limit) when a day has none.
- Read the amount due from the value on the "You pay today" row, not the first or largest dollar amount, and check that the review shows the slot that was picked before confirming.

The simulator throws on a stale ref, a tap under the sheet, a disabled control, and any tap that leaves the scripted flow (whitening offer, waitlist, wrong service), so a wrong move fails the run instead of being skipped.

## Shifted-ref test

`test.mjs` first checks that each trap is real (tap under the sheet, a cached ref after closing it, the offer's "Book a visit", a booked slot). Then it runs the agent twice:

- Base fixture: books Wed 10:30 AM, $30.00 due, code `BSD-4821`, and the expected screen transitions.
- Shifted copy: extra elements are inserted on the home, service, Wednesday and review screens (including a second "Select" and a $0.00 booking fee line), refs are renumbered, the 10:30 slot is now booked, and the prices and code change. The agent has to book 1:00 PM, read $42.50 due and return `BSD-7305`.

`node test.mjs` exits 0 only if every check passes.

## Data

All names, times, prices and codes are made up. No real people, clinics or accounts.
