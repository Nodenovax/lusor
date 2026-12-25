/**
 * StayBook mobile-agent debugging challenge solution.
 *
 * Completes the 3-night Harborview Hotel booking with the Free cancellation
 * filter active, handling the promo modal, stale generational refs, duplicate
 * "Book" controls, and checkout price parsing.
 */

function parseDollarAmount(text, label) {
  const match = String(text ?? "").match(/\$([0-9]+(?:\.[0-9]{1,2})?)/);
  if (!match) {
    throw new Error(`Could not parse dollar amount for ${label} from "${text}"`);
  }
  return Number(match[1]);
}

function tapResolved(device, screen, finder, label) {
  const target = finder(screen);
  if (!target) {
    throw new Error(`Could not find ${label} on screen seq ${screen.seq} (${screen.name})`);
  }

  let res;
  try {
    res = device.tap({ ref: target.ref, seq: screen.seq });
  } catch (err) {
    if (err?.code === "stale_ref" && err.screen) {
      const freshTarget = finder(err.screen);
      if (!freshTarget) {
        throw new Error(
          `Could not re-resolve ${label} on fresh screen seq ${err.screen.seq} (${err.screen.name})`
        );
      }
      res = device.tap({ ref: freshTarget.ref, seq: err.screen.seq });
    } else {
      throw err;
    }
  }

  if (!res?.ok) {
    throw new Error(`Failed to tap ${label}: ${res?.reason ?? "unknown error"}`);
  }
  return res;
}

function isInteractive(el) {
  return Boolean(el.clickable && el.enabled);
}

export function bookStay(device) {
  let screen = device.snapshot();

  // Dismiss the StayBook Plus promotional modal before touching underlying controls.
  const hasPromoDismiss = screen.elements.some(
    (el) =>
      el.res === "com.staybook.app:id/promo_dismiss" ||
      (isInteractive(el) && el.text === "Not now")
  );
  if (hasPromoDismiss) {
    tapResolved(
      device,
      screen,
      (s) =>
        s.elements.find((el) => el.res === "com.staybook.app:id/promo_dismiss") ??
        s.elements.find((el) => isInteractive(el) && el.text === "Not now"),
      "promo modal dismiss button"
    );
    screen = device.snapshot();
  }

  // Apply the Free cancellation filter.
  tapResolved(
    device,
    screen,
    (s) =>
      s.elements.find(
        (el) => el.res === "com.staybook.app:id/chip_free_cancel" && isInteractive(el)
      ) ??
      s.elements.find((el) => isInteractive(el) && el.text === "Free cancellation"),
    "Free cancellation filter chip"
  );

  // Re-snapshot after the filter tap because seq advances and element refs shift.
  screen = device.snapshot();
  tapResolved(
    device,
    screen,
    (s) =>
      s.elements.find(
        (el) =>
          el.res === "com.staybook.app:id/hotel_card_title" &&
          el.text === "Harborview Hotel" &&
          isInteractive(el)
      ) ??
      s.elements.find((el) => isInteractive(el) && el.text === "Harborview Hotel"),
    "Harborview Hotel card"
  );

  // Select the enabled "Book" button instead of the disabled sold-out option.
  const roomsScreen = device.snapshot();
  tapResolved(
    device,
    roomsScreen,
    (s) =>
      s.elements.find(
        (el) => el.res === "com.staybook.app:id/btn_book" && isInteractive(el)
      ) ?? s.elements.find((el) => isInteractive(el) && el.text === "Book"),
    "available room Book button"
  );

  // Parse semantic subtotal and taxes elements, ignoring promo and nightly distractors.
  const checkoutScreen = device.snapshot();
  const roomSubtotalEl =
    checkoutScreen.elements.find((el) => el.res === "com.staybook.app:id/room_subtotal") ??
    checkoutScreen.elements.find((el) => /total for \d+ nights/i.test(el.text));
  const taxesEl =
    checkoutScreen.elements.find((el) => el.res === "com.staybook.app:id/taxes_and_fees") ??
    checkoutScreen.elements.find((el) => /taxes and fees/i.test(el.text));

  if (!roomSubtotalEl) {
    throw new Error("Could not find room subtotal element on checkout screen");
  }
  if (!taxesEl) {
    throw new Error("Could not find taxes and fees element on checkout screen");
  }

  const roomSubtotalUsd = parseDollarAmount(roomSubtotalEl.text, "room subtotal");
  const taxesUsd = parseDollarAmount(taxesEl.text, "taxes and fees");
  const totalUsd = Number((roomSubtotalUsd + taxesUsd).toFixed(2));

  tapResolved(
    device,
    checkoutScreen,
    (s) =>
      s.elements.find(
        (el) => el.res === "com.staybook.app:id/btn_confirm" && isInteractive(el)
      ) ?? s.elements.find((el) => isInteractive(el) && el.text === "Confirm booking"),
    "Confirm booking button"
  );

  const confirmedScreen = device.snapshot();
  const codeEl = confirmedScreen.elements.find(
    (el) => el.res === "com.staybook.app:id/confirm_code"
  );
  const hotelEl = confirmedScreen.elements.find(
    (el) => el.res === "com.staybook.app:id/confirm_hotel"
  );
  const roomEl = confirmedScreen.elements.find(
    (el) => el.res === "com.staybook.app:id/confirm_room"
  );
  const grandTotalEl = confirmedScreen.elements.find(
    (el) => el.res === "com.staybook.app:id/confirm_grand_total"
  );

  const codeMatch = codeEl?.text.match(/#([A-Z0-9-]+)/);
  if (!codeMatch) {
    throw new Error(`Could not parse confirmation code from "${codeEl?.text ?? ""}"`);
  }

  const roomText = roomEl?.text ?? "";
  const roomMatch = roomText.match(/^(.+?),\s*(\d+)\s+nights?$/i);
  if (!roomMatch) {
    throw new Error(`Could not parse room and nights from "${roomText}"`);
  }

  if (grandTotalEl) {
    const confirmedTotalUsd = parseDollarAmount(grandTotalEl.text, "confirmed grand total");
    if (confirmedTotalUsd !== totalUsd) {
      throw new Error(
        `Checkout total ($${totalUsd}) does not match confirmed total ($${confirmedTotalUsd})`
      );
    }
  }

  return {
    hotel: hotelEl?.text ?? "Harborview Hotel",
    room: roomMatch[1],
    nights: Number(roomMatch[2]),
    roomSubtotalUsd,
    taxesUsd,
    totalUsd,
    confirmationCode: codeMatch[1],
  };
}
