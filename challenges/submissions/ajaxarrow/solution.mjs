/**
 * StayBook booking agent (Track 1: mobile-agent-debug).
 *
 * Rule used throughout: identify elements by what they are (resource id,
 * text, enabled state), never by a ref cached from an older snapshot.
 */

const RES = "com.staybook.app:id/";

const byRes = (name, extra = () => true) => (el) => el.res === RES + name && extra(el);

function findOne(screen, pick, what) {
  const el = screen.elements.find(pick);
  if (!el) throw new Error(`${what} not found on seq ${screen.seq} (${screen.name})`);
  return el;
}

function parseUsd(text) {
  const match = /\$([0-9][0-9,]*(?:\.[0-9]+)?)/.exec(text ?? "");
  if (!match) throw new Error(`no dollar amount in "${text}"`);
  return Number(match[1].replace(/,/g, ""));
}

// Bug 3: resolve on a fresh snapshot; if the ref still goes stale, re-resolve
// the same element on err.screen and retry once instead of restarting the flow.
function tapTarget(device, pick, what) {
  let screen = device.snapshot();
  for (let attempt = 0; attempt < 2; attempt++) {
    const el = findOne(screen, pick, what);
    try {
      const res = device.tap({ ref: el.ref, seq: screen.seq });
      if (!res.ok) throw new Error(`tap on ${what} rejected: ${res.reason}`);
      return el;
    } catch (err) {
      if (err?.code !== "stale_ref" || attempt > 0) throw err;
      screen = err.screen;
    }
  }
}

export function bookStay(device) {
  // Bug 2: the promo sheet intercepts taps until "Not now" is tapped.
  if (device.snapshot().elements.some(byRes("promo_dismiss"))) {
    tapTarget(device, byRes("promo_dismiss"), '"Not now" on promo sheet');
  }

  tapTarget(device, byRes("chip_free_cancel"), '"Free cancellation" chip');
  const hotel = tapTarget(
    device,
    byRes("hotel_card_title", (el) => el.text === "Harborview Hotel"),
    "Harborview Hotel card",
  );

  // Bug 4: two "Book" buttons; take the enabled one and read its room title
  // (the closest room_title above it) from the screen.
  const rooms = device.snapshot();
  const book = findOne(rooms, byRes("btn_book", (el) => el.enabled && el.clickable), "available Book button");
  const room = rooms.elements
    .filter(byRes("room_title", (el) => el.bounds[1] <= book.bounds[1]))
    .sort((a, b) => b.bounds[1] - a.bounds[1])[0];
  if (!room) throw new Error("room title for the available Book button not found");
  tapTarget(device, (el) => el.ref === book.ref, "available Book button");

  // Bug 1: read the labelled subtotal and taxes, not the first "$" on screen
  // (that is the crossed-out promo price, or the nightly rate).
  const checkout = device.snapshot();
  const subtotalText = findOne(checkout, byRes("room_subtotal"), "room subtotal").text;
  const roomSubtotalUsd = parseUsd(subtotalText);
  const taxesUsd = parseUsd(findOne(checkout, byRes("taxes_and_fees"), "taxes and fees").text);
  const nights = Number(/(\d+)\s+nights?/i.exec(subtotalText)?.[1]);
  const totalUsd = roomSubtotalUsd + taxesUsd;

  tapTarget(device, byRes("btn_confirm"), '"Confirm booking" button');

  const confirmed = device.snapshot();
  const charged = parseUsd(findOne(confirmed, byRes("confirm_grand_total"), "total charged").text);
  if (charged !== totalUsd) {
    throw new Error(`computed total $${totalUsd} does not match charged total $${charged}`);
  }
  const confirmationCode = /#\s*([A-Z0-9-]+)/.exec(
    findOne(confirmed, byRes("confirm_code"), "confirmation code").text,
  )?.[1];
  if (!confirmationCode) throw new Error("confirmation code not found");

  return {
    hotel: hotel.text,
    room: room.text,
    nights,
    roomSubtotalUsd,
    taxesUsd,
    totalUsd,
    confirmationCode,
  };
}
