/**
 * StayBook booking agent: solution for the mobile-agent-debug challenge.
 *
 * Approach: never carry a ref across a state-changing tap. Each step reads a
 * fresh snapshot, finds its target by stable identity (resource id, plus text
 * where ids repeat), and taps by generational ref so a stale target fails
 * loudly instead of hitting the wrong element. Prices are read from their
 * labelled resource ids, never from "the first $ on screen".
 *
 * Works with a sync device (the offline harness) or an async one (a real
 * phone), since every device call is awaited.
 */

const ID = "com.staybook.app:id/";
const HOTEL = "Harborview Hotel";

/** First element with resource id `res` that passes `test`, or undefined. */
function find(screen, res, test = () => true) {
  return screen.elements.find((el) => el.res === ID + res && test(el));
}

/** Like find(), but throws a readable error when the element is missing. */
function findOne(screen, res) {
  const el = find(screen, res);
  if (!el) throw new Error(`"${res}" not found on ${screen.name} (seq ${screen.seq})`);
  return el;
}

/** Parse the first "$1,234.56"-style amount in `text`. */
function parseUsd(text) {
  const match = /\$\s*([\d,]+(?:\.\d+)?)/.exec(text ?? "");
  if (!match) throw new Error(`No dollar amount in "${text}"`);
  return Number(match[1].replace(/,/g, ""));
}

/** Parse "3 nights" out of text like "$540 total for 3 nights". */
function parseNights(text) {
  const match = /(\d+)\s+nights?/i.exec(text ?? "");
  if (!match) throw new Error(`No night count in "${text}"`);
  return Number(match[1]);
}

/**
 * Tap the element that `pick(screen)` returns, addressed by generational ref.
 *
 * `pick` describes *which* element we want (its identity), not a ref, so if
 * the ref has gone stale we can re-resolve the same element against the fresh
 * screen carried by StaleRefError and retry once, without restarting the flow.
 * Rejected taps (modal intercept, disabled button, ...) throw instead of being
 * silently ignored.
 */
async function tapFresh(device, screen, pick, label) {
  let current = screen;
  for (let attempt = 0; ; attempt += 1) {
    const el = pick(current);
    if (!el) throw new Error(`${label}: not found on ${current.name} (seq ${current.seq})`);
    try {
      const result = await device.tap({ ref: el.ref, seq: current.seq });
      if (!result.ok) {
        throw new Error(`${label}: tap rejected on seq ${current.seq}: ${result.reason}`);
      }
      return result;
    } catch (err) {
      if (err?.code !== "stale_ref" || attempt >= 1) throw err;
      current = err.screen;
    }
  }
}

/** Room name for a "Book" button: the nearest room title at or above it. */
function roomTitleFor(screen, button) {
  if (!button) throw new Error(`No enabled "Book" button on ${screen.name} (seq ${screen.seq})`);
  const top = (el) => el.bounds[1];
  const title = screen.elements
    .filter((el) => el.res === ID + "room_title" && top(el) <= top(button))
    .sort((a, b) => top(b) - top(a))[0];
  if (!title) throw new Error(`No room title found for "Book" button ${button.ref}`);
  return title.text;
}

export async function bookStay(device) {
  // Bug 2: the StayBook Plus sheet swallows every other tap, so dismiss it
  // with "Not now" first (never "Join Plus").
  let screen = await device.snapshot();
  if (find(screen, "promo_dismiss")) {
    await tapFresh(device, screen, (s) => find(s, "promo_dismiss"), 'Promo "Not now"');
    screen = await device.snapshot();
  }

  await tapFresh(device, screen, (s) => find(s, "chip_free_cancel"), "Free cancellation chip");

  // Bug 3: the filter tap advanced seq and shifted refs. Resolve the hotel by
  // identity on a fresh snapshot instead of reusing the ref from before.
  screen = await device.snapshot();
  await tapFresh(
    device,
    screen,
    (s) => find(s, "hotel_card_title", (el) => el.text === HOTEL),
    HOTEL
  );

  // Bug 4: there are two "Book" buttons and the first one is sold out
  // (disabled). Pick the enabled one, and read which room it belongs to.
  screen = await device.snapshot();
  const availableBook = (s) => find(s, "btn_book", (el) => el.enabled && el.clickable);
  const room = roomTitleFor(screen, availableBook(screen));
  await tapFresh(device, screen, availableBook, `Book ${room}`);

  // Bug 1: read the labelled 3-night subtotal and taxes, not the crossed-out
  // promo price or the nightly rate.
  screen = await device.snapshot();
  const subtotalText = findOne(screen, "room_subtotal").text; // "$540 total for 3 nights"
  const roomSubtotalUsd = parseUsd(subtotalText);
  const nights = parseNights(subtotalText);
  const taxesUsd = parseUsd(findOne(screen, "taxes_and_fees").text); // "+ $66 taxes and fees"
  const totalUsd = roomSubtotalUsd + taxesUsd;
  await tapFresh(device, screen, (s) => find(s, "btn_confirm"), "Confirm booking");

  // Read the confirmation, and check the amount charged matches checkout.
  screen = await device.snapshot();
  const confirmationCode = /#\s*([A-Z0-9-]+)/.exec(findOne(screen, "confirm_code").text)?.[1];
  if (!confirmationCode) throw new Error("Could not read the confirmation code");
  const charged = parseUsd(findOne(screen, "confirm_grand_total").text);
  if (charged !== totalUsd) {
    throw new Error(`Charged $${charged} but checkout showed $${roomSubtotalUsd} + $${taxesUsd}`);
  }

  return {
    hotel: HOTEL,
    room,
    nights,
    roomSubtotalUsd,
    taxesUsd,
    totalUsd,
    confirmationCode,
  };
}
