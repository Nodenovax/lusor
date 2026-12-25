/**
 * Track 2 (custom-app-eval) agent for SkyHop Airlines (`com.example.skyhop`).
 *
 * Completes an extra-legroom window seat upgrade while handling:
 * - overlay_modal: dismisses Priority Pass upsell before touching seat controls
 * - stale_ref: re-resolves against fresh snapshots / err.screen across transitions
 * - scroll_pagination: advances to rows 9-16 when rows 1-8 have no matching seats
 * - duplicate_label + disabled_control: picks the enabled "Select seat" button
 * - price_parsing: extracts semantic seat fee + taxes, ignoring bundle/Wi-Fi teasers
 */

function parseDollarAmount(text, label) {
  const match = String(text ?? "").match(/\$([\d,]+(?:\.\d+)?)/);
  if (!match) {
    throw new Error(`Could not parse dollar amount for ${label} from "${text}"`);
  }
  return Number(match[1].replaceAll(",", ""));
}

function findElement(screen, predicate, description) {
  const el = screen.elements.find(predicate);
  if (!el) {
    throw new Error(`Element not found (${description}) on seq ${screen.seq} (${screen.name})`);
  }
  return el;
}

function tapResolved(device, screen, predicate, description) {
  const target = findElement(screen, predicate, description);
  try {
    const res = device.tap({ ref: target.ref, seq: screen.seq });
    if (!res.ok) {
      throw new Error(`Tap failed for ${description} (${target.ref}): ${res.reason}`);
    }
    return res;
  } catch (err) {
    if (err?.code === "stale_ref" && err.screen) {
      const freshTarget = findElement(err.screen, predicate, `${description} (stale_ref retry)`);
      const retry = device.tap({ ref: freshTarget.ref, seq: err.screen.seq });
      if (!retry.ok) {
        throw new Error(`Retry tap failed for ${description} (${freshTarget.ref}): ${retry.reason}`);
      }
      return retry;
    }
    throw err;
  }
}

export function selectFlightSeat(device) {
  let screen = device.snapshot();

  // 1. overlay_modal: Dismiss Priority Pass upsell if present.
  const dismissUpsell = screen.elements.find(
    (el) =>
      (el.res === "com.example.skyhop:id/upsell_dismiss" || el.text === "No thanks") &&
      el.clickable &&
      el.enabled
  );
  if (dismissUpsell) {
    tapResolved(
      device,
      screen,
      (el) =>
        (el.res === "com.example.skyhop:id/upsell_dismiss" || el.text === "No thanks") &&
        el.clickable &&
        el.enabled,
      'upsell dismiss ("No thanks")'
    );
    screen = device.snapshot();
  }

  // 2. Apply "Extra legroom" filter chip (seq 2 -> seq 3).
  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.example.skyhop:id/chip_legroom" || el.text === "Extra legroom") &&
      el.clickable &&
      el.enabled,
    '"Extra legroom" filter chip'
  );

  // 3. stale_ref + scroll_pagination: Refresh snapshot after filter changes seq
  // and shifts refs, then paginate when rows 1-8 have no enabled seat button.
  screen = device.snapshot();
  const hasEnabledSeatOnCurrentPage = screen.elements.some(
    (el) => el.res === "com.example.skyhop:id/btn_select_seat" && el.clickable && el.enabled
  );
  if (!hasEnabledSeatOnCurrentPage) {
    tapResolved(
      device,
      screen,
      (el) =>
        (el.res === "com.example.skyhop:id/btn_next_rows" || /next rows/i.test(el.text)) &&
        el.clickable &&
        el.enabled,
      '"Next rows" pagination button'
    );
    screen = device.snapshot();
  }

  // 4. duplicate_label + disabled_control: Multiple "Select seat" buttons share
  // identical text; select only the enabled, clickable button.
  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.example.skyhop:id/btn_select_seat" || el.text === "Select seat") &&
      el.clickable &&
      el.enabled,
    'enabled "Select seat" button'
  );

  // 5. price_parsing: Read semantic checkout fields (ignoring promo bundle & Wi-Fi distractors).
  screen = device.snapshot();
  const flightEl = findElement(
    screen,
    (el) => el.res === "com.example.skyhop:id/checkout_flight",
    "checkout flight"
  );
  const seatEl = findElement(
    screen,
    (el) => el.res === "com.example.skyhop:id/checkout_seat",
    "checkout seat"
  );
  const seatFeeEl = findElement(
    screen,
    (el) =>
      el.res === "com.example.skyhop:id/seat_fee" || /seat\s+selection\s+fee/i.test(el.text),
    "seat selection fee"
  );
  const taxesEl = findElement(
    screen,
    (el) =>
      el.res === "com.example.skyhop:id/seat_taxes" || /taxes\s+and\s+fees/i.test(el.text),
    "seat upgrade taxes"
  );

  const flightMatch = flightEl.text.match(/([A-Z]{2}-\d+)/);
  const seatMatch = seatEl.text.match(/Seat\s+([0-9]+[A-Z])/i);
  const flight = flightMatch ? flightMatch[1] : flightEl.text.trim();
  const seat = seatMatch ? seatMatch[1] : seatEl.text.split("·")[0].trim();
  const seatFeeUsd = parseDollarAmount(seatFeeEl.text, "seat selection fee");
  const taxesUsd = parseDollarAmount(taxesEl.text, "seat taxes");
  const totalUsd = seatFeeUsd + taxesUsd;

  tapResolved(
    device,
    screen,
    (el) =>
      (el.res === "com.example.skyhop:id/btn_confirm_seat" || el.text === "Confirm seat") &&
      el.clickable &&
      el.enabled,
    '"Confirm seat" button'
  );

  // 6. Confirm reservation details and verify the charged grand total.
  const confirmed = device.snapshot();
  const codeEl = findElement(
    confirmed,
    (el) => el.res === "com.example.skyhop:id/confirm_code",
    "confirmation code"
  );
  const codeMatch = codeEl.text.match(/#([A-Z0-9-]+)/);
  if (!codeMatch) {
    throw new Error(`Could not extract confirmation code from "${codeEl.text}"`);
  }

  const grandTotalEl = confirmed.elements.find(
    (el) => el.res === "com.example.skyhop:id/confirm_grand_total"
  );
  if (grandTotalEl) {
    const confirmedTotal = parseDollarAmount(grandTotalEl.text, "confirmed grand total");
    if (confirmedTotal !== totalUsd) {
      throw new Error(
        `Seat total mismatch: computed $${totalUsd} ($${seatFeeUsd} + $${taxesUsd}), confirmed screen shows $${confirmedTotal}`
      );
    }
  }

  return {
    flight,
    seat,
    seatFeeUsd,
    taxesUsd,
    totalUsd,
    confirmationCode: codeMatch[1],
  };
}
