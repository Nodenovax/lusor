/**
 * Solution for the StayBook mobile-agent debugging challenge (Track 1).
 * Standard library only. Every decision is made from a fresh snapshot, and
 * no ref or seq is cached across a tap.
 */

const HOTEL = "Harborview Hotel";
const BOOK_ROOM_TEXT = "Book";

function findByText(screen, text) {
  return screen.elements.find((el) => el.text === text);
}

function findByRes(screen, suffix) {
  return screen.elements.find((el) => el.res && el.res.endsWith(suffix));
}

function dollars(el, pattern) {
  const m = el && el.text.match(pattern);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

// Tap an element found by a finder run against a fresh snapshot. If the ref
// went stale anyway, resolve again against the screen the error carries.
function tapFresh(device, finder) {
  let screen = device.snapshot();
  for (let attempt = 0; attempt < 3; attempt++) {
    const el = finder(screen);
    if (!el) throw new Error("target not found on seq " + screen.seq);
    try {
      const res = device.tap({ ref: el.ref, seq: screen.seq });
      if (res && res.ok === false) {
        throw new Error("tap rejected: " + (res.reason || "unknown"));
      }
      return res;
    } catch (err) {
      if (err && err.code === "stale_ref") {
        screen = err.screen || device.snapshot();
        continue;
      }
      throw err;
    }
  }
  throw new Error("could not tap after retries");
}

export function bookStay(device) {
  // Bug 2: dismiss the StayBook Plus sheet if it is showing.
  let screen = device.snapshot();
  if (findByText(screen, "Not now")) {
    tapFresh(device, (s) => findByText(s, "Not now"));
  }

  // Bug 3: tap the filter chip, then look the hotel up again on the new screen.
  tapFresh(device, (s) => findByText(s, "Free cancellation"));
  tapFresh(device, (s) => findByText(s, HOTEL));

  // Bug 4: pick the first enabled "Book" button, addressed by its index among
  // all "Book" buttons, so the sold-out one is skipped.
  screen = device.snapshot();
  const books = screen.elements.filter((el) => el.text === BOOK_ROOM_TEXT);
  const index = books.findIndex((el) => el.enabled);
  if (index < 0) throw new Error("no available room");
  const res = device.tap({ text: BOOK_ROOM_TEXT, index });
  if (res && res.ok === false) throw new Error("book rejected: " + res.reason);

  // Bug 1: read the room subtotal and taxes by their resource ids, not the
  // first dollar figure (which is the crossed-out promo price).
  const checkout = device.snapshot();
  const subtotal = dollars(findByRes(checkout, "room_subtotal"), /\$([\d,]+)/);
  const taxes = dollars(findByRes(checkout, "taxes_and_fees"), /\$([\d,]+)/);
  if (subtotal === null || taxes === null) throw new Error("price not found");
  const roomLine = findByRes(checkout, "checkout_room");
  const room = roomLine ? roomLine.text.split(",")[0].trim() : "";
  const nightsMatch = roomLine && roomLine.text.match(/\((\d+) nights?\)/);
  const nights = nightsMatch ? Number(nightsMatch[1]) : 3;

  tapFresh(device, (s) => findByText(s, "Confirm booking"));

  const confirmed = device.snapshot();
  const codeEl = findByRes(confirmed, "confirm_code");
  const codeMatch = codeEl && codeEl.text.match(/#([A-Z0-9-]+)/);

  return {
    hotel: HOTEL,
    room,
    nights,
    roomSubtotalUsd: subtotal,
    taxesUsd: taxes,
    totalUsd: subtotal + taxes,
    confirmationCode: codeMatch ? codeMatch[1] : "",
  };
}
