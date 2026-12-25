// Offline test for the ReelPass ticket-booking eval. Zero dependencies.
// Run: node test.mjs   (exits 0 when every check passes)
//
// 1. Trap checks: the simulated device really enforces each failure mode.
// 2. Base run: the agent books against screens.json as written.
// 3. Shifted run: a mutated copy with extra elements, renumbered refs, moved
//    bounds, a different film, format, showtimes, prices and booking code.
// 4. Short-path run: no promo sheet and the film is on the first page.
// 5. Refusal runs: the agent stops instead of booking the wrong thing.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AgentError, bookTickets, moneyCents, parseClock, tapFresh } from "./solution.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = JSON.parse(readFileSync(join(HERE, "screens.json"), "utf8"));
const RES = `${BASE.app}:id/`;
const PUBLIC_FIELDS = ["ref", "text", "desc", "res", "bounds", "clickable", "enabled"];

// ---------------------------------------------------------------------------
// Simulated device
// ---------------------------------------------------------------------------

class StaleRefError extends Error {
  constructor(currentSeq, screen) {
    super(`stale ref: device is on seq ${currentSeq}`);
    this.name = "StaleRefError";
    this.code = "stale_ref";
    this.currentSeq = currentSeq;
    this.current_seq = currentSeq;
    this.screen = screen;
  }
}

/**
 * Plays back a screens.json fixture. Fixture-only fields (`onTap`, `layer`,
 * `modalOpen`) drive the simulation and are never shown to the agent.
 *   onTap.goto  - the tap moves to that seq
 *   onTap.fail  - the tap is a wrong choice; it is rejected and recorded
 */
class SimulatedDevice {
  constructor(fixture, { startSeq } = {}) {
    this.fixture = fixture;
    this.index = startSeq === undefined ? 0 : fixture.screens.findIndex((s) => s.seq === startSeq);
    assert.ok(this.index >= 0, `fixture has no screen with seq ${startSeq}`);
    this.visited = [this.screen.seq];
    this.rejected = [];
  }

  get screen() {
    return this.fixture.screens[this.index];
  }

  snapshot() {
    const { seq, name, elements } = this.screen;
    const { width, height } = this.fixture.device;
    return {
      seq,
      name,
      app: this.fixture.app,
      width,
      height,
      elements: elements.map((el) => Object.fromEntries(PUBLIC_FIELDS.map((key) => [key, structuredClone(el[key])]))),
    };
  }

  reject(reason, extra = {}) {
    this.rejected.push(reason);
    return { ok: false, seq: this.screen.seq, reason, ...extra };
  }

  tap(target) {
    const screen = this.screen;
    let el;
    if (target.ref !== undefined) {
      if (target.seq !== screen.seq) throw new StaleRefError(screen.seq, this.snapshot());
      el = screen.elements.find((candidate) => candidate.ref === target.ref);
      if (!el) return this.reject("no_match");
    } else {
      const matches = screen.elements.filter((candidate) =>
        ["text", "desc", "res"].every((key) => target[key] === undefined || candidate[key] === target[key])
      );
      if (matches.length === 0) return this.reject("no_match");
      if (matches.length > 1 && target.index === undefined) {
        return this.reject("ambiguous_selector", { matches: matches.length });
      }
      el = matches[target.index ?? 0];
      if (!el) return this.reject("no_match");
    }

    if (screen.modalOpen && el.layer !== "sheet") return this.reject("modal_intercept", { intercepted: true });
    if (!el.clickable) return this.reject("not_clickable", { ref: el.ref });
    if (!el.enabled) return this.reject("disabled", { ref: el.ref });
    if (el.onTap?.fail) return this.reject(el.onTap.fail, { ref: el.ref });

    if (el.onTap?.goto !== undefined) {
      this.index = this.fixture.screens.findIndex((s) => s.seq === el.onTap.goto);
      assert.ok(this.index >= 0, `fixture transition to unknown seq ${el.onTap.goto}`);
      this.visited.push(this.screen.seq);
    }
    return { ok: true, seq: this.screen.seq, ref: el.ref };
  }
}

// ---------------------------------------------------------------------------
// Fixture mutation helpers
// ---------------------------------------------------------------------------

const screenBySeq = (fixture, seq) => fixture.screens.find((s) => s.seq === seq);
const find = (screen, res, nth = 0) => screen.elements.filter((el) => el.res === RES + res)[nth];
const renumber = (screen) => screen.elements.forEach((el, i) => (el.ref = `e${i}`));

function make(text, desc, res, bounds, extra = {}) {
  return { ref: "", text, desc, res: RES + res, bounds, clickable: false, enabled: true, ...extra };
}

/** Insert elements at a tree index, push everything at or below `fromY` down by `dy`, renumber refs. */
function insert(screen, index, added, fromY, dy) {
  for (const el of screen.elements) {
    if (el.bounds[1] >= fromY) {
      el.bounds[1] += dy;
      el.bounds[3] += dy;
    }
  }
  screen.elements.splice(index, 0, ...added);
  renumber(screen);
}

/** Make `film` the only correct card on the listing screens, going by tree order. */
function retarget(fixture, film) {
  for (const screen of fixture.screens) {
    let title = null;
    for (const el of screen.elements) {
      if (el.res === RES + "movie_title") title = el.text;
      if (el.res === RES + "btn_showtimes") el.onTap = title === film ? { goto: 4 } : { fail: "wrong_movie" };
    }
  }
}

function renameFilm(fixture, from, to) {
  for (const seq of [4, 5, 6]) {
    for (const el of screenBySeq(fixture, seq).elements) {
      if (el.text === from) el.text = to;
    }
  }
}

function buildShifted() {
  const fx = structuredClone(BASE);
  const banner = (text) => make(text, "Announcement banner", "promo_banner", [48, 240, 1032, 330]);

  // Listing screens: a banner under the heading moves every card down and
  // shifts every ref; the sheet's dismiss button is reworded.
  find(screenBySeq(fx, 1), "plus_sheet_dismiss").text = "Not now";
  for (const seq of [1, 2, 3]) insert(screenBySeq(fx, seq), 1, [banner("Midweek deals are live")], 225, 130);
  retarget(fx, "Tin Comet");
  renameFilm(fx, "The Quiet Orchard", "Tin Comet");

  // Showtimes: new times, and the wanted format is now the second section.
  const chip = (text, left, top, extra = {}) =>
    make(text, text, "showtime_chip", [left, top, left + 216, top + 90], { clickable: true, ...extra });
  const s4 = screenBySeq(fx, 4);
  s4.elements = [
    make("Tin Comet", "Selected movie", "showtimes_movie_title", [48, 140, 900, 220]),
    make("Wed, Mar 4", "Selected date", "showtimes_date", [48, 230, 500, 280]),
    make("Late shows added this week", "Announcement banner", "promo_banner", [48, 290, 1032, 340]),
    make("Standard", "Format section", "format_header", [48, 360, 600, 420]),
    chip("5:05 PM", 48, 440, { onTap: { fail: "wrong_format" } }),
    chip("6:50 PM", 288, 440, { onTap: { fail: "wrong_format" } }),
    chip("8:15 PM", 528, 440, { onTap: { fail: "wrong_format" } }),
    make("Luxe Recliner (+$8.00)", "Format section", "format_header", [48, 600, 800, 660]),
    chip("5:05 PM", 48, 680, { onTap: { fail: "wrong_showtime" } }),
    chip("6:50 PM", 288, 680, { desc: "6:50 PM, sold out", enabled: false }),
    chip("8:15 PM", 528, 680, { onTap: { goto: 5 } }),
    chip("10:20 PM", 768, 680, { onTap: { fail: "wrong_showtime" } }),
    make("3 tickets", "Ticket count", "ticket_count", [48, 860, 400, 930]),
  ];
  renumber(s4);

  // Order review: new prices, a second fee row, and a savings figure that
  // happens to equal a believable ticket price.
  const showing = "Wed, Mar 4 · 8:15 PM · Luxe Recliner · Hall 1";
  const s5 = screenBySeq(fx, 5);
  find(s5, "review_showtime").text = showing;
  find(s5, "price_original").text = "Was $72.00";
  find(s5, "line_label", 0).text = "3 x $19.25";
  find(s5, "line_amount", 0).text = "$57.75";
  find(s5, "line_amount", 1).text = "$4.50";
  find(s5, "promo_savings").text = "Midweek deal: you save $19.25";
  find(s5, "plus_teaser").text = "Plus members pay $51.00";
  find(s5, "line_amount", 2).text = "$64.50";
  insert(
    s5,
    s5.elements.indexOf(find(s5, "promo_savings")),
    [
      make("Recliner service fee", "Recliner service fee", "line_label", [48, 780, 700, 840]),
      make("$2.25", "Recliner service fee amount", "line_amount", [800, 780, 1032, 840]),
    ],
    780,
    80
  );

  const s6 = screenBySeq(fx, 6);
  find(s6, "booking_code").text = "RP-3QX8M";
  find(s6, "confirm_showtime").text = showing;
  find(s6, "confirm_total").text = "Total paid $64.50";
  return fx;
}

function buildShortPath() {
  const fx = structuredClone(BASE);
  retarget(fx, "Midnight Kiln");
  renameFilm(fx, "The Quiet Orchard", "Midnight Kiln");
  return fx;
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

const results = [];
function check(label, fn) {
  try {
    fn();
    results.push(true);
    console.log(`PASS: ${label}`);
  } catch (err) {
    results.push(false);
    console.error(`FAIL: ${label}\n  ${String(err.message).split("\n").join("\n  ")}`);
  }
}

function runAgent(fixture, goal, expected, path, options) {
  const device = new SimulatedDevice(fixture, options);
  const summary = bookTickets(device, goal);
  assert.deepEqual(summary, expected);
  assert.deepEqual(device.visited, path, "screens visited");
  assert.deepEqual(device.rejected, [], "the agent must not make a single rejected tap");
}

function refuses(fixture, goal, pattern, options) {
  const device = new SimulatedDevice(fixture, options);
  assert.throws(() => bookTickets(device, goal), (err) => err instanceof AgentError && pattern.test(err.message));
  assert.deepEqual(device.rejected, [], "the agent must stop without a rejected tap");
  assert.notEqual(device.screen.name, "booking_confirmed");
}

check("helpers: clock and money parsing", () => {
  assert.equal(parseClock("12:05 AM"), 5);
  assert.equal(parseClock("12:00 PM"), 720);
  assert.equal(parseClock("7:40 PM"), 1180);
  assert.equal(parseClock("Standard"), null);
  assert.deepEqual(moneyCents("Was $1,034.00, now $29"), [103400, 2900]);
});

check("fixture: every declared trap is present in the base screens", () => {
  const s2 = screenBySeq(BASE, 2);
  const s3 = screenBySeq(BASE, 3);
  const s4 = screenBySeq(BASE, 4);
  const s5 = screenBySeq(BASE, 5);
  // scroll_pagination: the film is absent from page 1, and a sequel sits there as a near miss.
  assert.ok(!s2.elements.some((el) => el.text === BASE.goal.film));
  assert.ok(s2.elements.some((el) => el.text.startsWith(BASE.goal.film)));
  // duplicate_label: three identical Showtimes buttons; the same time in two formats.
  assert.equal(s3.elements.filter((el) => el.text === "Showtimes").length, 3);
  assert.equal(s4.elements.filter((el) => el.text === "7:40 PM").length, 2);
  // disabled_control: the earliest matching Standard showing is sold out.
  assert.equal(find(s4, "showtime_chip", 1).enabled, false);
  // price_parsing: the first dollar figure on screen is not the total.
  const amounts = s5.elements.flatMap((el) => moneyCents(el.text));
  assert.equal(amounts[0], 3400);
  assert.ok(new Set(amounts).size >= 6);
});

check("trap overlay_modal: sheet intercepts taps, accepting the offer is penalised", () => {
  const device = new SimulatedDevice(structuredClone(BASE));
  const blocked = device.tap({ res: RES + "btn_more_movies" });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.intercepted, true);
  assert.equal(device.tap({ text: "Start free trial" }).reason, "accepted_upsell");
  assert.equal(device.tap({ text: "Maybe later" }).seq, 2);
});

check("trap stale_ref: a ref cached before paging throws with the fresh screen", () => {
  const device = new SimulatedDevice(structuredClone(BASE), { startSeq: 2 });
  const before = device.snapshot();
  const cached = before.elements.filter((el) => el.text === "Showtimes")[1];
  device.tap({ text: "Show more movies" });
  assert.throws(
    () => device.tap({ ref: cached.ref, seq: before.seq }),
    (err) => err.code === "stale_ref" && err.currentSeq === 3 && err.screen.seq === 3
  );
  const fresh = device.snapshot().elements.find((el) => el.ref === cached.ref);
  assert.notEqual(fresh.text, cached.text, "the same ref now points at a different element");
});

check("trap duplicate_label: bare selectors are ambiguous, first match is the wrong film", () => {
  const device = new SimulatedDevice(structuredClone(BASE), { startSeq: 3 });
  assert.equal(device.tap({ text: "Showtimes" }).reason, "ambiguous_selector");
  assert.equal(device.tap({ text: "Showtimes", index: 0 }).reason, "wrong_movie");
  const onSequel = new SimulatedDevice(structuredClone(BASE), { startSeq: 2 });
  assert.equal(onSequel.tap({ text: "Showtimes", index: 1 }).reason, "wrong_movie");
});

check("trap disabled_control: sold-out chip is rejected, other format is a wrong choice", () => {
  const device = new SimulatedDevice(structuredClone(BASE), { startSeq: 4 });
  assert.equal(device.tap({ text: "7:10 PM", index: 0 }).reason, "disabled");
  assert.equal(device.tap({ text: "7:10 PM", index: 1 }).reason, "wrong_format");
  assert.equal(device.tap({ text: "7:40 PM" }).reason, "ambiguous_selector");
  assert.equal(device.tap({ text: "4:15 PM" }).reason, "wrong_showtime");
});

check("tapFresh: recovers from a stale ref using the screen on the error", () => {
  const taps = [];
  const moved = { seq: 8, name: "moved", elements: [{ ref: "e0", text: "Banner" }, { ref: "e1", text: "Go" }] };
  const flaky = {
    tap(target) {
      taps.push(target);
      if (target.seq !== moved.seq) throw new StaleRefError(moved.seq, moved);
      return { ok: true, seq: moved.seq };
    },
  };
  const old = { seq: 7, name: "old", elements: [{ ref: "e0", text: "Go" }] };
  tapFresh(flaky, old, (screen) => screen.elements.find((el) => el.text === "Go"));
  assert.deepEqual(taps, [{ ref: "e0", seq: 7 }, { ref: "e1", seq: 8 }]);
});

check("agent: base fixture ($29.00 + $3.00 = $32.00, RP-7H2K9)", () => {
  runAgent(
    structuredClone(BASE),
    BASE.goal,
    {
      film: "The Quiet Orchard",
      format: "Standard",
      showtime: "7:40 PM",
      tickets: 2,
      ticketPriceUsd: 14.5,
      subtotalUsd: 29,
      feesUsd: 3,
      totalUsd: 32,
      bookingCode: "RP-7H2K9",
    },
    [1, 2, 3, 4, 5, 6]
  );
});

check("agent: shifted fixture (new refs, film, format, times, prices, code)", () => {
  const shifted = buildShifted();
  // The mutation really moved things: same control, different ref and position.
  const dismissBase = find(screenBySeq(BASE, 1), "plus_sheet_dismiss");
  const dismissShifted = find(screenBySeq(shifted, 1), "plus_sheet_dismiss");
  assert.notEqual(dismissShifted.ref, dismissBase.ref);
  assert.notEqual(dismissShifted.bounds[1], dismissBase.bounds[1]);
  assert.notEqual(find(screenBySeq(shifted, 5), "btn_confirm").ref, find(screenBySeq(BASE, 5), "btn_confirm").ref);

  runAgent(
    shifted,
    { film: "Tin Comet", format: "Luxe Recliner", notBefore: "6:30 PM", tickets: 3 },
    {
      film: "Tin Comet",
      format: "Luxe Recliner",
      showtime: "8:15 PM",
      tickets: 3,
      ticketPriceUsd: 19.25,
      subtotalUsd: 57.75,
      feesUsd: 6.75,
      totalUsd: 64.5,
      bookingCode: "RP-3QX8M",
    },
    [1, 2, 3, 4, 5, 6]
  );
});

check("agent: no promo sheet and film on page 1 (no pagination needed)", () => {
  runAgent(
    buildShortPath(),
    { ...BASE.goal, film: "Midnight Kiln" },
    {
      film: "Midnight Kiln",
      format: "Standard",
      showtime: "7:40 PM",
      tickets: 2,
      ticketPriceUsd: 14.5,
      subtotalUsd: 29,
      feesUsd: 3,
      totalUsd: 32,
      bookingCode: "RP-7H2K9",
    },
    [2, 4, 5, 6],
    { startSeq: 2 }
  );
});

check("agent: refuses a film that only matches a longer title", () => {
  refuses(structuredClone(BASE), { ...BASE.goal, film: "The Quiet Orchard 2" }, /not in the listings/);
});

check("agent: refuses when no showing is late enough", () => {
  refuses(structuredClone(BASE), { ...BASE.goal, notBefore: "10:30 PM" }, /no Standard showing/);
});

check("agent: refuses an order with the wrong ticket count", () => {
  refuses(structuredClone(BASE), { ...BASE.goal, tickets: 4 }, /order has 2 tickets/);
});

check("agent: refuses an order whose rows do not add up", () => {
  const broken = structuredClone(BASE);
  find(screenBySeq(broken, 5), "line_amount", 2).text = "$34.00";
  refuses(broken, BASE.goal, /do not add up/);
});

const failed = results.filter((ok) => !ok).length;
console.log(failed === 0 ? `ALL ${results.length} CHECKS PASSED` : `${failed} of ${results.length} CHECKS FAILED`);
process.exit(failed === 0 ? 0 : 1);
