# Notes for mobile-agent-debug (Track 1)

The agent now takes a fresh snapshot before each decision and never keeps a ref or seq across a tap.

1. Wrong stay total. The starter used the first dollar figure on the checkout screen, which is the crossed-out promo price. The fix reads the room subtotal and the taxes from their own resource ids (`room_subtotal`, `taxes_and_fees`) and adds them. Room name and night count are read from the checkout room line.
2. Promo modal. On seq 1 the StayBook Plus sheet swallows taps meant for the search controls. The fix checks for "Not now" first and taps it before anything else.
3. Stale ref after the filter chip. The chip tap moves seq from 2 to 3 and shifts every ref, so the cached hotel ref was dead. The fix looks the hotel up again on a new snapshot after the chip tap. A small helper also retries once on `stale_ref` using the fresh screen the error carries, so the flow does not restart.
4. Two "Book" buttons. The starter tapped the first one, which is the disabled sold-out Standard Queen. The fix finds the index of the first enabled "Book" button and taps it with a `{ text, index }` selector, so the Deluxe King is booked.

Verified with `check.mjs`: both the default and the shifted fixture pass.
