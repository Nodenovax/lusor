/**
 * RideLoop ride-request agent (Track 2, custom-app-eval).
 *
 * Zero-dependency Node 18+ agent that drives a Lusor-style device:
 *   device.snapshot() -> { seq, app, elements: [{ ref, text, desc, res, bounds, clickable, enabled }] }
 *   device.tap({ ref, seq }) -> { ok, seq, reason? }   (throws StaleRefError, code "stale_ref")
 *
 * Design rules:
 *   - Never cache refs across a state-changing tap: every tap resolves its target
 *     against a fresh snapshot, and a stale-ref error is recovered by re-resolving
 *     against err.screen (no flow restart).
 *   - Identify controls by resource id + exact text, and associate duplicate
 *     buttons with their row by geometric containment, never by list index.
 *   - Read money from semantic elements and cross-check the arithmetic.
 */

export class AgentError extends Error {
  constructor(message) {
    super(message);
    this.name = "AgentError";
  }
}

const MAX_STALE_RETRIES = 2;
const MAX_RIDE_PAGES = 5;
const MAX_OVERLAYS = 3;

const resId = (screen, name) => `${screen.app}:id/${name}`;

function byRes(screen, name) {
  const want = resId(screen, name);
  return screen.elements.filter((el) => el.res === want);
}

function oneByRes(screen, name) {
  const matches = byRes(screen, name);
  if (matches.length !== 1) {
    throw new AgentError(
      `expected exactly one "${name}" on ${screen.name ?? `seq ${screen.seq}`}, found ${matches.length}`
    );
  }
  return matches[0];
}

function contains(outer, inner) {
  const [L, T, R, B] = outer.bounds;
  const [l, t, r, b] = inner.bounds;
  return l >= L && t >= T && r <= R && b <= B;
}

/** "$24.50" / "Total $27.00" -> 2450 / 2700 (integer cents; avoids float drift). */
export function parseCents(text) {
  const match = /\$\s*(\d{1,6})(?:\.(\d{2}))?/.exec(text ?? "");
  if (!match) return null;
  return Number(match[1]) * 100 + Number(match[2] ?? 0);
}

function centsOf(screen, name) {
  const el = oneByRes(screen, name);
  const cents = parseCents(el.text);
  if (cents === null) throw new AgentError(`no dollar amount in "${name}": ${JSON.stringify(el.text)}`);
  return cents;
}

/**
 * Resolve a target on a fresh snapshot and tap it by generational ref.
 * `resolve(screen)` returns the element to tap (or throws AgentError).
 * On StaleRefError the target is re-resolved against err.screen and retried.
 */
function tapResolved(device, label, resolve) {
  let screen = device.snapshot();
  for (let attempt = 0; ; attempt += 1) {
    const el = resolve(screen);
    if (!el.enabled) throw new AgentError(`${label}: "${el.text}" is disabled`);
    try {
      const result = device.tap({ ref: el.ref, seq: screen.seq });
      if (!result.ok) throw new AgentError(`${label}: tap rejected (${result.reason})`);
      if (result.seq === screen.seq) throw new AgentError(`${label}: tap did not change screen state`);
      return result;
    } catch (err) {
      if (err?.code !== "stale_ref" || attempt >= MAX_STALE_RETRIES) throw err;
      screen = err.screen ?? device.snapshot();
    }
  }
}

function dismissOverlays(device) {
  for (let i = 0; i < MAX_OVERLAYS; i += 1) {
    const screen = device.snapshot();
    if (byRes(screen, "promo_dismiss").length === 0) return;
    tapResolved(device, "dismiss promo sheet", (s) => oneByRes(s, "promo_dismiss"));
  }
  throw new AgentError("overlay kept reappearing after dismissal");
}

function findRideCard(screen, rideClass) {
  for (const card of byRes(screen, "ride_card")) {
    const title = byRes(screen, "ride_title").find((t) => contains(card, t));
    if (title && title.text === rideClass) return card; // exact match: "Comfort" !== "Comfort Pet"
  }
  return null;
}

function selectButtonFor(screen, rideClass) {
  const card = findRideCard(screen, rideClass);
  if (!card) throw new AgentError(`ride class "${rideClass}" vanished from screen`);
  const buttons = byRes(screen, "btn_select").filter((b) => contains(card, b));
  if (buttons.length !== 1) {
    throw new AgentError(`expected one Select button inside "${rideClass}" card, found ${buttons.length}`);
  }
  return buttons[0];
}

function chooseRide(device, rideClass) {
  for (let page = 0; page < MAX_RIDE_PAGES; page += 1) {
    const screen = device.snapshot();
    const card = findRideCard(screen, rideClass);
    if (card) {
      const price = byRes(screen, "ride_price").find((p) => contains(card, p));
      const quotedCents = price ? parseCents(price.text) : null;
      tapResolved(device, `select ${rideClass}`, (s) => selectButtonFor(s, rideClass));
      return quotedCents;
    }
    if (byRes(screen, "btn_more_rides").length === 0) {
      throw new AgentError(`ride class "${rideClass}" not offered (no more pages)`);
    }
    tapResolved(device, "next ride page", (s) => oneByRes(s, "btn_more_rides"));
  }
  throw new AgentError(`ride class "${rideClass}" not found within ${MAX_RIDE_PAGES} pages`);
}

export function bookRide(device, { destination = "Harbor Station", rideClass = "Comfort" } = {}) {
  dismissOverlays(device);

  tapResolved(device, `destination ${destination}`, (s) => {
    const place = byRes(s, "saved_place").find((p) => p.text === destination);
    if (!place) throw new AgentError(`saved place "${destination}" not found`);
    return place;
  });

  const quotedCents = chooseRide(device, rideClass);

  // Checkout: ignore strike-through price, per-mile rate and savings; read the semantic fields.
  const checkout = device.snapshot();
  if (!oneByRes(checkout, "confirm_title").text.startsWith(`${rideClass} `)) {
    throw new AgentError(`checkout is for the wrong ride: ${oneByRes(checkout, "confirm_title").text}`);
  }
  const fareCents = centsOf(checkout, "fare_base");
  const feeCents = centsOf(checkout, "fare_fee");
  const totalCents = centsOf(checkout, "fare_total");
  if (fareCents + feeCents !== totalCents) {
    throw new AgentError(`fare ${fareCents} + fee ${feeCents} != total ${totalCents} (cents)`);
  }
  if (quotedCents !== null && quotedCents !== fareCents) {
    throw new AgentError(`quoted fare ${quotedCents} != checkout fare ${fareCents} (cents)`);
  }

  tapResolved(device, "request ride", (s) => oneByRes(s, "btn_request"));

  const confirmed = device.snapshot();
  const codeMatch = /\b([A-Z]{2}-[A-Z0-9]{4,})\b/.exec(oneByRes(confirmed, "trip_code").text);
  if (!codeMatch) throw new AgentError("trip code not found on confirmation screen");
  const chargedCents = centsOf(confirmed, "charged_total");
  if (chargedCents !== totalCents) {
    throw new AgentError(`charged ${chargedCents} != quoted total ${totalCents} (cents)`);
  }

  return {
    destination,
    rideClass,
    fareUsd: fareCents / 100,
    bookingFeeUsd: feeCents / 100,
    totalUsd: totalCents / 100,
    tripCode: codeMatch[1],
  };
}

export default bookRide;
