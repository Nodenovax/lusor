/**
 * StayBook booking agent: solution for the mobile-agent-debug challenge.
 *
 * Every tap resolves its target by a stable selector (resource id + text) on a
 * snapshot of the current screen, never by a ref left over from an earlier one.
 * Prices are read by resource id, so layout and price changes don't break them.
 */

const ID = (name) => `com.staybook.app:id/${name}`;

/** Pull the first dollar amount out of a label like "+ $66 taxes and fees" or "$1,204.50". */
function dollars(text) {
  const match = text?.match(/\$\s*(\d[\d,]*(?:\.\d+)?)/);
  if (!match) throw new Error(`No dollar amount in ${JSON.stringify(text)}`);
  return Number(match[1].replace(/,/g, ""));
}

function findOne(screen, predicate, label) {
  const matches = screen.elements.filter(predicate);
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one ${label} on seq ${screen.seq} (${screen.name}), found ${matches.length}`
    );
  }
  return matches[0];
}

function tapRef(device, screen, predicate, label) {
  const el = findOne(screen, predicate, label);
  const result = device.tap({ ref: el.ref, seq: screen.seq });
  if (!result.ok) throw new Error(`Tap on ${label} was rejected: ${result.reason}`);
  return result;
}

/**
 * Resolve a target on a screen and tap it by snapshot ref (fresh snapshot by
 * default). If the ref goes stale before the tap lands, re-resolve once on the
 * fresh screen carried by the StaleRefError instead of restarting the flow.
 */
function tapWhere(device, predicate, label, screen = device.snapshot()) {
  try {
    return tapRef(device, screen, predicate, label);
  } catch (err) {
    if (err?.code !== "stale_ref") throw err;
    return tapRef(device, err.screen, predicate, label);
  }
}

export function bookStay(device) {
  // Bug 2: the StayBook Plus sheet intercepts taps until it is dismissed.
  // Dismiss with "Not now" (never "Join Plus"), only if the modal is present.
  const first = device.snapshot();
  const isDismiss = (el) => el.res === ID("promo_dismiss");
  if (first.elements.some(isDismiss)) {
    tapWhere(device, isDismiss, '"Not now" on promo sheet', first);
  }

  tapWhere(device, (el) => el.res === ID("chip_free_cancel"), '"Free cancellation" chip');

  // Bug 3: the filter tap advances seq and shifts refs, so the hotel card is
  // re-resolved on the filtered screen rather than reusing the old ref.
  tapWhere(
    device,
    (el) => el.res === ID("hotel_card_title") && el.text === "Harborview Hotel",
    '"Harborview Hotel" card'
  );

  // Bug 4: two "Book" buttons; pick the enabled one, and record which room it
  // belongs to (the nearest room title above it in the tree).
  const rooms = device.snapshot();
  const isAvailableBook = (el) => el.res === ID("btn_book") && el.enabled && el.clickable;
  const bookIdx = rooms.elements.findIndex(isAvailableBook);
  if (bookIdx === -1) throw new Error("No available room to book");
  const roomTitle = rooms.elements
    .slice(0, bookIdx)
    .findLast((el) => el.res === ID("room_title"));
  if (!roomTitle) throw new Error("Could not find the room title for the available Book button");
  tapWhere(device, isAvailableBook, "available room's Book button", rooms);

  // Bug 1: read the 3-night subtotal and the taxes by resource id, not the
  // first "$" on screen (which is the crossed-out promo price).
  const checkout = device.snapshot();
  const hotel = findOne(checkout, (el) => el.res === ID("checkout_hotel"), "checkout hotel").text;
  const subtotalEl = findOne(checkout, (el) => el.res === ID("room_subtotal"), "room subtotal");
  const roomSubtotalUsd = dollars(subtotalEl.text);
  const taxesUsd = dollars(
    findOne(checkout, (el) => el.res === ID("taxes_and_fees"), "taxes and fees").text
  );
  const nightsMatch = subtotalEl.text.match(/for\s+(\d+)\s+nights?/i);
  if (!nightsMatch) throw new Error(`No night count in ${JSON.stringify(subtotalEl.text)}`);
  const nights = Number(nightsMatch[1]);

  tapWhere(device, (el) => el.res === ID("btn_confirm"), '"Confirm booking" button', checkout);

  // Cross-check the confirmation screen against what checkout showed.
  const confirmed = device.snapshot();
  const codeText = findOne(confirmed, (el) => el.res === ID("confirm_code"), "confirmation code").text;
  const confirmationCode = codeText.match(/#\s*([A-Z0-9-]+)/)?.[1];
  if (!confirmationCode) throw new Error(`No confirmation code in ${JSON.stringify(codeText)}`);
  const totalUsd = Math.round((roomSubtotalUsd + taxesUsd) * 100) / 100; // avoid float drift on cents
  const charged = confirmed.elements.find((el) => el.res === ID("confirm_grand_total"));
  if (charged && dollars(charged.text) !== totalUsd) {
    throw new Error(`Charged ${charged.text} but checkout showed $${totalUsd}`);
  }

  return {
    hotel,
    room: roomTitle.text,
    nights,
    roomSubtotalUsd,
    taxesUsd,
    totalUsd,
    confirmationCode,
  };
}
