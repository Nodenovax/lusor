/**
 * Track 1 solution for the StayBook mobile-agent debugging challenge.
 *
 * Fixes all four failures without relying on hardcoded element refs or totals:
 * 1. Dismisses the blocking StayBook Plus promo modal via "Not now".
 * 2. Refreshes and re-resolves targets after state transitions (with StaleRefError
 *    recovery against err.screen) so shifted generational refs never break taps.
 * 3. Selects the enabled, clickable "Book" button rather than the sold-out index 0.
 * 4. Parses the semantic 3-night room subtotal and taxes (ignoring promo/nightly
 *    distractors) and verifies the total against the confirmation screen.
 */

function parseDollarAmount(text, label) {
  const match = String(text ?? "").match(/\$([\d,]+(?:\.\d+)?)/);
  if (!match) {
    throw new Error(`Could not parse dollar amount for ${label} from "${text}"`);
  }
  return Number(match[1].replaceAll(",", ""));
}

function parseNights(text) {
  const match = String(text ?? "").match(/(\d+)\s+nights?/i);
  if (!match) {
    throw new Error(`Could not parse nights from "${text}"`);
  }
  return Number(match[1]);
}

function findElement(screen, predicate, description) {
  const el = screen.elements.find(predicate);
  if (!el) {
    throw new Error(`Expected element (${description}) not found on seq ${screen.seq} (${screen.name})`);
  }
  return el;
}

/**
 * Taps an element resolved via predicate on the provided snapshot.
 * If the snapshot has gone stale, recovers in-place from err.screen without
 * restarting or clearing filters.
 */
function tapResolved(device, screen, predicate, description) {
  const targetEl = findElement(screen, predicate, description);
  try {
    const result = device.tap({ ref: targetEl.ref, seq: screen.seq });
    if (!result.ok) {
      throw new Error(`Tap rejected for ${description} (${targetEl.ref}): ${result.reason}`);
    }
    return result;
  } catch (err) {
    if (err?.code === "stale_ref" && err.screen) {
      const freshEl = findElement(err.screen, predicate, `${description} after stale_ref recovery`);
      const retry = device.tap({ ref: freshEl.ref, seq: err.screen.seq });
      if (!retry.ok) {
        throw new Error(`Retry tap rejected for ${description} (${freshEl.ref}): ${retry.reason}`);
      }
      return retry;
    }
    throw err;
  }
}

export function bookStay(device) {
  let screen = device.snapshot();

  // Bug 2: Dismiss the StayBook Plus promo overlay before tapping underlying controls.
  const promoDismiss = screen.elements.find(
    (el) =>
      (el.res === "com.staybook.app:id/promo_dismiss" || el.text === "Not now") &&
      el.clickable &&
      el.enabled
  );
  if (promoDismiss) {
    tapResolved(
      device,
      screen,
      (el) =>
        (el.res === "com.staybook.app:id/promo_dismiss" || el.text === "Not now") &&
        el.clickable &&
        el.enabled,
      'promo dismiss ("Not now")'
    );
    screen = device.snapshot();
  }

  // Apply the "Free cancellation" filter chip on seq 2.
  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.staybook.app:id/chip_free_cancel" || el.text === "Free cancellation") &&
      el.clickable &&
      el.enabled,
    '"Free cancellation" filter chip'
  );

  // Bug 3: Re-snapshot after the filter advances seq (2 -> 3) and shifts element refs
  // (including dynamic promo banners in shifted fixtures) instead of reusing cached refs.
  screen = device.snapshot();
  tapResolved(
    device,
    screen,
    (el) =>
      el.res === "com.staybook.app:id/hotel_card_title" &&
      el.text === "Harborview Hotel" &&
      el.clickable &&
      el.enabled,
    '"Harborview Hotel" result card'
  );

  // Bug 4: On seq 4, multiple "Book" buttons exist; skip disabled sold-out rooms
  // and tap the enabled, clickable "Book" button.
  screen = device.snapshot();
  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.staybook.app:id/btn_book" || el.text === "Book") &&
      el.clickable &&
      el.enabled,
    'enabled "Book" button'
  );

  // Bug 1: Parse the 3-night room subtotal and taxes from semantic checkout fields
  // (ignoring the crossed-out promo price and nightly rate).
  screen = device.snapshot();
  const hotelEl = findElement(
    screen,
    (el) => el.res === "com.staybook.app:id/checkout_hotel",
    "checkout hotel name"
  );
  const roomMetaEl = findElement(
    screen,
    (el) => el.res === "com.staybook.app:id/checkout_room",
    "checkout room and nights"
  );
  const subtotalEl = findElement(
    screen,
    (el) =>
      el.res === "com.staybook.app:id/room_subtotal" ||
      /total\s+for\s+\d+\s+nights/i.test(el.text),
    "3-night room subtotal"
  );
  const taxesEl = findElement(
    screen,
    (el) =>
      el.res === "com.staybook.app:id/taxes_and_fees" ||
      /taxes\s+and\s+fees/i.test(el.text),
    "taxes and fees"
  );

  const hotel = hotelEl.text.trim();
  const room = roomMetaEl.text.split(",")[0].trim();
  const nights = parseNights(roomMetaEl.text);
  const roomSubtotalUsd = parseDollarAmount(subtotalEl.text, "room subtotal");
  const taxesUsd = parseDollarAmount(taxesEl.text, "taxes and fees");
  const totalUsd = roomSubtotalUsd + taxesUsd;

  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.staybook.app:id/btn_confirm" || el.text === "Confirm booking") &&
      el.clickable &&
      el.enabled,
    '"Confirm booking" button'
  );

  // Read confirmation screen (seq 6) and cross-check the charged grand total.
  const confirmedScreen = device.snapshot();
  const codeEl = findElement(
    confirmedScreen,
    (el) => el.res === "com.staybook.app:id/confirm_code",
    "confirmation code"
  );
  const codeMatch = codeEl.text.match(/#([A-Z0-9-]+)/);
  if (!codeMatch) {
    throw new Error(`Could not extract confirmation code from "${codeEl.text}"`);
  }

  const grandTotalEl = confirmedScreen.elements.find(
    (el) => el.res === "com.staybook.app:id/confirm_grand_total"
  );
  if (grandTotalEl) {
    const confirmedTotal = parseDollarAmount(grandTotalEl.text, "confirmed grand total");
    if (confirmedTotal !== totalUsd) {
      throw new Error(
        `Checkout total mismatch: computed $${totalUsd} ($${roomSubtotalUsd} + $${taxesUsd}), confirmed screen shows $${confirmedTotal}`
      );
    }
  }

  return {
    hotel,
    room,
    nights,
    roomSubtotalUsd,
    taxesUsd,
    totalUsd,
    confirmationCode: codeMatch[1],
  };
}
