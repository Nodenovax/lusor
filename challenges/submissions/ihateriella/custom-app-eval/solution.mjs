// ReelPass ticket-booking agent (Track 2, custom-app-eval).
// Zero dependencies. Works only from device.snapshot() and device.tap().
//
// The agent never assumes which screen comes next. Each step it takes a fresh
// snapshot, works out what kind of screen it is looking at, and acts on that.
// Element refs are resolved from the snapshot they are used with, and controls
// that share a label are told apart by where they sit on screen.

export class AgentError extends Error {
  constructor(message) {
    super(message);
    this.name = "AgentError";
  }
}

const MAX_STEPS = 12;
const DISMISS_TEXTS = new Set(["maybe later", "not now", "no thanks", "skip", "close", "dismiss"]);
const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?/g;

const norm = (value) => String(value).trim().replace(/\s+/g, " ").toLowerCase();
const resName = (el) => el.res.split("/").pop();
const top = (el) => el.bounds[1];
const midY = (el) => (el.bounds[1] + el.bounds[3]) / 2;
const byRes = (screen, name) => screen.elements.filter((el) => resName(el) === name);
const tappable = (el) => el.clickable && el.enabled;

/** "7:40 PM" -> minutes after midnight, or null when the text is not a clock time. */
export function parseClock(text) {
  const match = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(String(text).trim());
  if (!match) return null;
  const hour = Number(match[1]) % 12;
  const isPm = match[3].toUpperCase() === "P";
  return (hour + (isPm ? 12 : 0)) * 60 + Number(match[2]);
}

/** Every dollar amount in a string, in cents, so sums stay exact. */
export function moneyCents(text) {
  return Array.from(String(text).matchAll(MONEY), (m) => Number(m[1].replace(/,/g, "")) * 100 + Number(m[2] ?? 0));
}

function singleAmount(el, what) {
  const amounts = el ? moneyCents(el.text) : [];
  if (amounts.length !== 1) throw new AgentError(`expected one dollar amount for ${what}`);
  return amounts[0];
}

/**
 * Tap whatever `resolve` finds on the given screen. If the device reports the
 * ref as stale, resolve again on the fresh screen it hands back and retry once,
 * instead of restarting the whole flow.
 */
export function tapFresh(device, screen, resolve) {
  let current = screen;
  for (let attempt = 0; ; attempt += 1) {
    const target = resolve(current);
    if (!target) throw new AgentError(`no target found on screen "${current.name}"`);
    try {
      const result = device.tap({ ref: target.ref, seq: current.seq });
      if (!result.ok) throw new AgentError(`tap on "${target.text}" rejected: ${result.reason}`);
      return result;
    } catch (err) {
      if (err.code !== "stale_ref" || attempt > 0) throw err;
      current = err.screen ?? device.snapshot();
    }
  }
}

/** The control that closes a sheet or dialog, if one is showing. Never the accept button. */
function findOverlayDismiss(screen) {
  return (
    screen.elements.find(
      (el) => tappable(el) && (/(^|_)(dismiss|close|skip)$/.test(resName(el)) || DISMISS_TEXTS.has(norm(el.text)))
    ) ?? null
  );
}

/**
 * Elements grouped under headers by vertical position: a member belongs to the
 * last header that starts at or above its centre line.
 */
function membersUnder(headers, header, members) {
  const ordered = [...headers].sort((a, b) => top(a) - top(b));
  const next = ordered[ordered.indexOf(header) + 1];
  const end = next ? top(next) : Infinity;
  return members.filter((el) => midY(el) >= top(header) && midY(el) < end);
}

/** The "Showtimes" button on the card whose title is exactly the wanted film. */
function findMovieButton(screen, want) {
  const titles = byRes(screen, "movie_title");
  const title = titles.find((el) => norm(el.text) === want.film);
  if (!title) return null;
  const buttons = membersUnder(titles, title, byRes(screen, "btn_showtimes")).filter(tappable);
  if (buttons.length !== 1) throw new AgentError(`expected one Showtimes button for "${title.text}", found ${buttons.length}`);
  return buttons[0];
}

function findNextPage(screen) {
  return byRes(screen, "btn_more_movies").find(tappable) ?? null;
}

/** Earliest bookable showing in the wanted format at or after the wanted time. */
function pickShowtime(screen, want) {
  const shown = byRes(screen, "showtimes_movie_title")[0];
  if (!shown || norm(shown.text) !== want.film) throw new AgentError("showtimes screen is for a different film");

  const headers = byRes(screen, "format_header");
  const header = headers.find((el) => norm(el.text.replace(/\(.*\)/, "")) === want.format);
  if (!header) throw new AgentError(`format "${want.format}" is not offered`);

  const candidates = membersUnder(headers, header, byRes(screen, "showtime_chip"))
    .map((el) => ({ el, minutes: parseClock(el.text) }))
    .filter((c) => c.minutes !== null && c.minutes >= want.notBefore && tappable(c.el))
    .sort((a, b) => a.minutes - b.minutes);
  return candidates[0]?.el ?? null;
}

/**
 * Read the order from its label/amount rows and check it adds up. Amounts in
 * free text (crossed-out price, savings, member teaser) are never part of a row,
 * so they are ignored.
 */
function readOrder(screen, want, showtime) {
  const movie = byRes(screen, "review_movie")[0];
  const showing = norm(byRes(screen, "review_showtime")[0]?.text ?? "");
  if (!movie || norm(movie.text) !== want.film) throw new AgentError("order is for a different film");
  if (!showing.includes(norm(showtime)) || !showing.includes(want.format)) {
    throw new AgentError("order is for a different showing");
  }

  const amounts = byRes(screen, "line_amount");
  const rows = byRes(screen, "line_label").map((label) => {
    const amount = amounts.find((a) => midY(a) >= label.bounds[1] && midY(a) <= label.bounds[3]);
    return { label: label.text.trim(), cents: singleAmount(amount, `"${label.text}"`) };
  });

  const total = rows.find((row) => norm(row.label) === "total");
  const tickets = rows
    .map((row) => ({ row, match: /^(\d+)\s*[×x]\s*(\$.+)$/i.exec(row.label) }))
    .find((entry) => entry.match);
  if (!total || !tickets) throw new AgentError("order summary is missing the ticket or total row");

  const quantity = Number(tickets.match[1]);
  const unitCents = singleAmount({ text: tickets.match[2] }, "ticket price");
  const feeCents = rows
    .filter((row) => row !== total && row !== tickets.row)
    .reduce((sum, row) => sum + row.cents, 0);

  if (quantity !== want.tickets) throw new AgentError(`order has ${quantity} tickets, wanted ${want.tickets}`);
  if (quantity * unitCents !== tickets.row.cents) throw new AgentError("ticket subtotal does not match quantity x price");
  if (tickets.row.cents + feeCents !== total.cents) throw new AgentError("order rows do not add up to the total");

  return { quantity, unitCents, subtotalCents: tickets.row.cents, feeCents, totalCents: total.cents };
}

/**
 * Book tickets on the device and return the confirmed booking.
 * goal: { film, format, notBefore: "7:00 PM", tickets }
 */
export function bookTickets(device, goal) {
  const want = {
    film: norm(goal.film),
    format: norm(goal.format),
    notBefore: parseClock(goal.notBefore),
    tickets: goal.tickets,
  };
  if (want.notBefore === null) throw new AgentError(`cannot read time "${goal.notBefore}"`);

  let showtime = null;
  let order = null;

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const screen = device.snapshot();

    if (findOverlayDismiss(screen)) {
      tapFresh(device, screen, findOverlayDismiss);
    } else if (byRes(screen, "booking_code").length > 0) {
      if (!order) throw new AgentError("reached confirmation without reviewing the order");
      const paid = singleAmount(byRes(screen, "confirm_total")[0], "amount paid");
      if (paid !== order.totalCents) throw new AgentError("amount paid differs from the reviewed total");
      return {
        film: goal.film,
        format: goal.format,
        showtime,
        tickets: order.quantity,
        ticketPriceUsd: order.unitCents / 100,
        subtotalUsd: order.subtotalCents / 100,
        feesUsd: order.feeCents / 100,
        totalUsd: order.totalCents / 100,
        bookingCode: byRes(screen, "booking_code")[0].text.trim(),
      };
    } else if (byRes(screen, "btn_confirm").length > 0) {
      if (!showtime) throw new AgentError("reached order review without choosing a showing");
      order = readOrder(screen, want, showtime);
      tapFresh(device, screen, (s) => byRes(s, "btn_confirm").find(tappable));
    } else if (byRes(screen, "showtime_chip").length > 0) {
      tapFresh(device, screen, (s) => {
        const chip = pickShowtime(s, want);
        if (!chip) throw new AgentError(`no ${goal.format} showing available at or after ${goal.notBefore}`);
        showtime = chip.text.trim();
        return chip;
      });
    } else if (byRes(screen, "movie_title").length > 0) {
      tapFresh(device, screen, (s) => {
        const target = findMovieButton(s, want) ?? findNextPage(s);
        if (!target) throw new AgentError(`"${goal.film}" is not in the listings`);
        return target;
      });
    } else {
      throw new AgentError(`unrecognised screen "${screen.name}"`);
    }
  }
  throw new AgentError(`gave up after ${MAX_STEPS} steps`);
}

export default bookTickets;
