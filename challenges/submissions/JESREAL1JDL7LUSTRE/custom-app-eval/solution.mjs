/**
 * FreshBasket offline mobile-agent evaluation solution.
 *
 * Completes a grocery delivery substitution flow across six snapshots while
 * handling overlay dismissal, stale generational refs, pagination, duplicate
 * "Select" labels with disabled options, and integer-cent price parsing.
 */

const MAX_PAGES = 5;

function parseUsdCents(text, label) {
  const match = String(text ?? "").match(/\$([0-9]+)(?:\.([0-9]{2}))?/);
  if (!match) {
    throw new Error(`Could not parse USD amount for ${label} from "${text}"`);
  }
  const dollars = Number(match[1]);
  const cents = match[2] ? Number(match[2]) : 0;
  return dollars * 100 + cents;
}

function centsToUsd(cents) {
  return Number((cents / 100).toFixed(2));
}

function isInteractive(el) {
  return Boolean(el.clickable && el.enabled);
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

function findMatchingSelectButton(screen, targetKeyword) {
  const needle = targetKeyword.toLowerCase();
  const titles = screen.elements
    .filter((el) => el.res === "com.example.freshbasket:id/sub_title")
    .sort((a, b) => a.bounds[1] - b.bounds[1]);

  const buttons = screen.elements.filter(
    (el) =>
      (el.res === "com.example.freshbasket:id/btn_select_sub" || el.text === "Select") &&
      isInteractive(el)
  );

  const matches = [];
  for (const btn of buttons) {
    const btnMidY = (btn.bounds[1] + btn.bounds[3]) / 2;
    let owner = null;
    for (let i = 0; i < titles.length; i += 1) {
      const titleTop = titles[i].bounds[1];
      const nextTop = i + 1 < titles.length ? titles[i + 1].bounds[1] : Number.POSITIVE_INFINITY;
      if (btnMidY >= titleTop - 40 && btnMidY < nextTop && btnMidY - titleTop < 220) {
        owner = titles[i];
        break;
      }
    }
    if (owner && owner.text.toLowerCase().includes(needle)) {
      matches.push(btn);
    }
  }

  if (matches.length > 1) {
    throw new Error(
      `Expected at most 1 enabled Select button matching "${targetKeyword}" on seq ${screen.seq}, found ${matches.length}`
    );
  }
  return matches[0] ?? null;
}

export function completeSubstitutionOrder(
  device,
  { filterLabel = "Organic", targetKeyword = "Oat Milk" } = {}
) {
  let screen = device.snapshot();

  const hasUpsellDismiss = screen.elements.some(
    (el) =>
      el.res === "com.example.freshbasket:id/upsell_dismiss" ||
      (isInteractive(el) && el.text === "Maybe later")
  );
  if (hasUpsellDismiss) {
    tapResolved(
      device,
      screen,
      (s) =>
        s.elements.find((el) => el.res === "com.example.freshbasket:id/upsell_dismiss") ??
        s.elements.find((el) => isInteractive(el) && el.text === "Maybe later"),
      "upsell dismiss button"
    );
    screen = device.snapshot();
  }

  tapResolved(
    device,
    screen,
    (s) =>
      s.elements.find(
        (el) =>
          isInteractive(el) &&
          (el.res === "com.example.freshbasket:id/chip_organic" || el.text === filterLabel)
      ),
    `${filterLabel} filter chip`
  );

  let selected = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    screen = device.snapshot();
    const matchBtn = findMatchingSelectButton(screen, targetKeyword);
    if (matchBtn) {
      tapResolved(
        device,
        screen,
        (s) => findMatchingSelectButton(s, targetKeyword),
        `enabled Select button for "${targetKeyword}"`
      );
      selected = true;
      break;
    }

    const hasNextPage = screen.elements.some(
      (el) =>
        isInteractive(el) &&
        (el.res === "com.example.freshbasket:id/btn_next_page" ||
          el.text === "Show more matches")
    );
    if (!hasNextPage) {
      throw new Error(
        `No enabled "${targetKeyword}" substitute found and no pagination control on seq ${screen.seq}`
      );
    }

    tapResolved(
      device,
      screen,
      (s) =>
        s.elements.find(
          (el) =>
            isInteractive(el) &&
            (el.res === "com.example.freshbasket:id/btn_next_page" ||
              el.text === "Show more matches")
        ),
      "Show more matches pagination button"
    );
  }

  if (!selected) {
    throw new Error(`Exceeded ${MAX_PAGES} pages without finding "${targetKeyword}"`);
  }

  const checkoutScreen = device.snapshot();
  const subtotalEl = checkoutScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/cart_subtotal"
  );
  const deliveryEl = checkoutScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/delivery_fee"
  );
  const feesTaxEl = checkoutScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/service_fee_tax"
  );

  if (!subtotalEl || !deliveryEl || !feesTaxEl) {
    throw new Error("Missing required checkout fee elements");
  }

  const subtotalCents = parseUsdCents(subtotalEl.text, "items subtotal");
  const deliveryFeeCents = parseUsdCents(deliveryEl.text, "delivery fee");
  const feesAndTaxCents = parseUsdCents(feesTaxEl.text, "service fee and tax");
  const totalCents = subtotalCents + deliveryFeeCents + feesAndTaxCents;

  tapResolved(
    device,
    checkoutScreen,
    (s) =>
      s.elements.find(
        (el) =>
          isInteractive(el) &&
          (el.res === "com.example.freshbasket:id/btn_place_order" || el.text === "Place order")
      ),
    "Place order button"
  );

  const confirmedScreen = device.snapshot();
  const codeEl = confirmedScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/confirm_code"
  );
  const storeEl = confirmedScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/confirm_store"
  );
  const substituteEl = confirmedScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/confirm_substitute"
  );
  const grandTotalEl = confirmedScreen.elements.find(
    (el) => el.res === "com.example.freshbasket:id/confirm_grand_total"
  );

  const codeMatch = codeEl?.text.match(/#([A-Z0-9-]+)/);
  if (!codeMatch) {
    throw new Error(`Could not parse confirmation code from "${codeEl?.text ?? ""}"`);
  }
  if (!storeEl || !substituteEl || !grandTotalEl) {
    throw new Error("Missing required confirmation elements");
  }

  const confirmedTotalCents = parseUsdCents(grandTotalEl.text, "confirmed grand total");
  if (confirmedTotalCents !== totalCents) {
    throw new Error(
      `Checkout total (${centsToUsd(totalCents)}) does not match confirmed total (${centsToUsd(confirmedTotalCents)})`
    );
  }

  return {
    store: storeEl.text,
    substitute: substituteEl.text.replace(/^Substitute:\s*/i, ""),
    subtotalUsd: centsToUsd(subtotalCents),
    deliveryFeeUsd: centsToUsd(deliveryFeeCents),
    feesAndTaxUsd: centsToUsd(feesAndTaxCents),
    totalUsd: centsToUsd(totalCents),
    confirmationCode: codeMatch[1],
  };
}
