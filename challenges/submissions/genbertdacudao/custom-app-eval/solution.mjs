// Bright Smile Dental: book the earliest open cleaning with a given dentist.
// Zero dependencies, Node 18+.
//
// makeDevice() simulates the phone from screens.json. runAgent() drives it using only
// what a real UI tree gives you: text, desc, res and bounds. It never reuses a ref
// across a tap, and it never relies on element order.

export class StaleRefError extends Error {}
export class TapBlockedError extends Error {}

/**
 * A small phone simulator.
 * - snapshot() returns the current screen and a version number.
 * - tap(ref, version) fails with StaleRefError if the screen changed since that snapshot.
 * - While a modal is open, taps outside it are intercepted.
 * - Disabled or non-clickable elements can't be tapped.
 * - Taps that lead somewhere outside the scripted flow throw, so a wrong turn fails loudly.
 */
export function makeDevice(fixture) {
  const screens = structuredClone(fixture.screens);
  let screen = screens[0];
  let version = 0;
  const transitions = [screen.name];

  const renumber = (elements) => elements.map((e, i) => ({ ...e, ref: `e${i}` }));

  return {
    transitions,
    snapshot() {
      return { version, screen: screen.name, elements: structuredClone(screen.elements) };
    },
    tap(ref, seenVersion) {
      if (seenVersion !== version) throw new StaleRefError(`stale ref ${ref}: screen changed since snapshot ${seenVersion}`);
      const el = screen.elements.find((e) => e.ref === ref);
      if (!el) throw new StaleRefError(`no element ${ref} on ${screen.name}`);
      if (screen.modalOpen && el.layer !== "modal") throw new TapBlockedError(`tap on "${el.text}" intercepted by an open sheet`);
      if (!el.enabled) throw new TapBlockedError(`"${el.text}" is disabled`);
      if (!el.clickable) throw new TapBlockedError(`"${el.text}" is not clickable`);

      if (el.dismiss) {
        // Closing the sheet removes its elements in place, so every ref after them moves.
        screen.modalOpen = false;
        screen.elements = renumber(screen.elements.filter((e) => e.layer !== "modal"));
        transitions.push(`${screen.name}:sheet_closed`);
      } else if (el.goto) {
        const next = screens.find((s) => s.name === el.goto);
        if (!next) throw new Error(`wrong turn: "${el.text}" (${el.desc}) leads to ${el.goto}, outside this flow`);
        screen = next;
        transitions.push(screen.name);
      }
      version++;
    },
  };
}

// ---------- reading the UI tree ----------

const centerY = (e) => (e.bounds[1] + e.bounds[3]) / 2;
const sameRow = (a, b) => centerY(b) > a.bounds[1] && centerY(b) < a.bounds[3];
const resId = (e) => e.res.split(":id/")[1] ?? e.res;

function parseMoney(text) {
  const m = text.replace(/,/g, "").match(/^(-)?\$(\d+(?:\.\d{1,2})?)$/);
  return m ? Number(m[2]) * (m[1] ? -1 : 1) : undefined;
}

/** Minutes after midnight for "10:30 AM". */
function minutes(time) {
  const m = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return undefined;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(m[2]);
}

function one(list, what) {
  if (list.length !== 1) throw new Error(`expected exactly one ${what}, found ${list.length}`);
  return list[0];
}

/** Tap whatever `pick` chooses on a fresh snapshot. Refs are never carried across taps. */
function tapFresh(device, pick, what) {
  const snap = device.snapshot();
  const target = pick(snap.elements);
  if (!target) throw new Error(`could not find ${what} on ${snap.screen}`);
  device.tap(target.ref, snap.version);
  return target;
}

// ---------- the agent ----------

export function runAgent(device, goal = { service: "Cleaning", dentist: "Dr. Santos", maxDays: 5 }) {
  // 1. Close anything that sits on top of the screen. A sheet's dismiss control is the
  //    one described as dismissing or closing; it is not the "Add card" call to action.
  const blocker = device.snapshot().elements.find((e) => e.clickable && e.enabled && /^(dismiss|close)\b/i.test(e.desc));
  if (blocker) tapFresh(device, (els) => els.find((e) => e.res === blocker.res), "sheet dismiss");

  // 2. Two buttons say "Book a visit". Use the general one, not the one on an offer card.
  tapFresh(
    device,
    (els) => one(els.filter((e) => e.clickable && e.enabled && e.text === "Book a visit" && /any service/i.test(e.desc)), "general booking button"),
    "general booking button",
  );

  // 3. Every row has a "Select" button. Find the service name, then the button on the same row.
  tapFresh(
    device,
    (els) => {
      const name = one(els.filter((e) => resId(e) === "service_name" && e.text.toLowerCase() === goal.service.toLowerCase()), `${goal.service} row`);
      return one(els.filter((e) => e.clickable && e.enabled && e.text === "Select" && sameRow(name, e)), `Select button on the ${goal.service} row`);
    },
    "service select",
  );

  // 4. Take the earliest enabled slot for the dentist. If a day has none, page to the next day.
  //    Booked slots stay visible but disabled, and "Join waitlist" is not a booking.
  let day, slot;
  for (let page = 0; page < goal.maxDays; page++) {
    const snap = device.snapshot();
    day = one(snap.elements.filter((e) => resId(e) === "day_label"), "day label").text;
    const open = snap.elements
      .filter((e) => resId(e) === "slot_button" && e.enabled && e.clickable && e.desc.startsWith(`${goal.dentist},`))
      .sort((a, b) => minutes(a.text) - minutes(b.text));
    if (open.length > 0) {
      slot = open[0].text;
      tapFresh(device, (els) => els.find((e) => resId(e) === "slot_button" && e.text === slot && e.enabled), `slot ${slot}`);
      break;
    }
    tapFresh(device, (els) => els.find((e) => e.clickable && e.enabled && /^show next day$/i.test(e.desc)), "next day");
  }
  if (!slot) throw new Error(`no open slot with ${goal.dentist} in ${goal.maxDays} days`);

  // 5. Several dollar amounts are on screen: a crossed-out list price, the clinic price, an
  //    insurance credit and a promo. The amount due is the value on the "You pay today" row.
  const review = device.snapshot();
  const dueLabel = one(review.elements.filter((e) => e.text === "You pay today"), "amount due label");
  const dueValue = one(review.elements.filter((e) => e !== dueLabel && sameRow(dueLabel, e) && parseMoney(e.text) !== undefined), "amount due value");
  const amountDue = parseMoney(dueValue.text);
  const summary = one(review.elements.filter((e) => resId(e) === "summary_time"), "booked time").text;
  if (!summary.includes(slot)) throw new Error(`review shows "${summary}", expected the ${slot} slot`);

  tapFresh(device, (els) => one(els.filter((e) => e.clickable && e.enabled && e.text === "Confirm booking"), "confirm button"), "confirm");

  // 6. Read the confirmation.
  const done = device.snapshot();
  const code = one(done.elements.filter((e) => e.desc === "Booking code"), "booking code").text;

  return { service: goal.service, dentist: goal.dentist, day, slot, amountDue, code };
}
