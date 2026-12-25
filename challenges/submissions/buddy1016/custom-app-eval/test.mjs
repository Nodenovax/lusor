/**
 * Offline eval for the RideLoop ride-request agent.
 *
 *   node challenges/submissions/buddy1016/custom-app-eval/test.mjs
 *
 * 1. Trap self-checks: prove every declared trap actually fires on the fixture.
 * 2. Base run against screens.json.
 * 3. Shifted run: extra banners inserted, ride cards reordered on screen,
 *    refs renumbered, prices and trip code changed.
 * Exits 0 only if everything passes.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bookRide } from "./solution.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_FIELDS = ["ref", "text", "desc", "res", "bounds", "clickable", "enabled"];
const EXPECTED_TRANSITIONS = ["1->2", "2->3", "3->4", "4->5", "5->6"];

// ---------------------------------------------------------------------------
// Simulated device (Lusor-style generational refs)
// ---------------------------------------------------------------------------

export class StaleRefError extends Error {
  constructor(ref, currentSeq, screen, detail) {
    super(`StaleRefError: ${detail}; re-resolve against err.screen and retry`);
    this.name = "StaleRefError";
    this.code = "stale_ref";
    this.ref = ref;
    this.currentSeq = currentSeq;
    this.screen = screen;
  }
}

export class SimulatedDevice {
  constructor(fixture) {
    this.fixture = structuredClone(fixture);
    this.screens = new Map(this.fixture.screens.map((s) => [s.seq, s]));
    this.seq = this.fixture.screens[0].seq;
    this.lastReadSeq = null;
    this.history = [];
    this.penalties = {};
  }

  get raw() {
    return this.screens.get(this.seq);
  }

  publicScreen() {
    const raw = this.raw;
    return {
      seq: raw.seq,
      name: raw.name,
      app: this.fixture.app,
      width: this.fixture.device.width,
      height: this.fixture.device.height,
      // Internal fixture fields (next, penalty, onModal, group) are never exposed.
      elements: raw.elements.map((el) =>
        Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, structuredClone(el[k])]))
      ),
    };
  }

  snapshot() {
    this.lastReadSeq = this.seq;
    this.history.push({ action: "snapshot", seq: this.seq });
    return this.publicScreen();
  }

  stale(target, detail) {
    this.lastReadSeq = this.seq;
    this.history.push({ action: "tap", ok: false, seqBefore: this.seq, error: "stale_ref", target });
    throw new StaleRefError(target.ref, this.seq, this.publicScreen(), detail);
  }

  fail(target, reason, intercepted = false) {
    this.history.push({ action: "tap", ok: false, seqBefore: this.seq, reason, target });
    return { ok: false, seq: this.seq, intercepted, reason };
  }

  tap(target) {
    if (!target || typeof target !== "object") throw new TypeError("tap(target) requires an object");
    const raw = this.raw;
    let el;

    if (target.ref !== undefined) {
      if ((target.seq !== undefined && target.seq !== this.seq) || this.lastReadSeq !== this.seq) {
        this.stale(target, `ref "${target.ref}" is from seq ${target.seq ?? this.lastReadSeq}, current seq is ${this.seq}`);
      }
      el = raw.elements.find((e) => e.ref === target.ref);
      if (!el) this.stale(target, `ref "${target.ref}" does not exist on seq ${this.seq}`);
    } else {
      const matches = raw.elements.filter(
        (e) =>
          (target.text === undefined || e.text === target.text) &&
          (target.desc === undefined || e.desc === target.desc) &&
          (target.res === undefined || e.res === target.res)
      );
      if (matches.length === 0) return this.fail(target, "No element matched selector");
      if (matches.length > 1 && target.index === undefined) {
        return this.fail(target, `Ambiguous selector matched ${matches.length} elements; pass an index or ref`);
      }
      el = matches[target.index ?? 0];
      if (!el) return this.fail(target, `Selector index ${target.index} out of range`);
    }

    if (raw.modalOpen && !el.onModal) {
      return this.fail(target, "Promo sheet intercepted tap; dismiss it first", true);
    }
    if (el.penalty) {
      this.penalties[el.penalty] = (this.penalties[el.penalty] ?? 0) + 1;
      return this.fail(target, `Wrong action (${el.penalty}) on "${el.text}"`, el.penalty === "joinUpsell");
    }
    if (!el.enabled) return this.fail(target, `"${el.text}" (${el.ref}) is disabled`);
    if (!el.clickable) return this.fail(target, `"${el.text}" (${el.ref}) is not clickable`);
    if (el.next === undefined) return this.fail(target, `Tapping "${el.text}" has no effect here`);

    const seqBefore = this.seq;
    this.seq = el.next;
    this.lastReadSeq = null; // every ref read before this tap is now stale
    this.history.push({ action: "tap", ok: true, seqBefore, seqAfter: this.seq, ref: el.ref });
    return { ok: true, seq: this.seq, ref: el.ref };
  }
}

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function loadFixture() {
  return JSON.parse(readFileSync(join(HERE, "screens.json"), "utf8"));
}

const screenOf = (fixture, seq) => fixture.screens.find((s) => s.seq === seq);
const resOf = (fixture, name) => `${fixture.app}:id/${name}`;

function setText(fixture, seq, res, text) {
  const el = screenOf(fixture, seq).elements.find((e) => e.res === resOf(fixture, res));
  el.text = text;
}

function renumber(screen) {
  screen.elements.forEach((el, i) => {
    el.ref = `e${i}`;
  });
}

/** Move every element of two card groups so they swap vertical positions, then re-sort in reading order. */
function swapCards(fixture, seq, groupA, groupB) {
  const screen = screenOf(fixture, seq);
  const cardTop = (g) =>
    screen.elements.find((e) => e.group === g && e.res === resOf(fixture, "ride_card")).bounds[1];
  const delta = cardTop(groupB) - cardTop(groupA);
  for (const el of screen.elements) {
    const dy = el.group === groupA ? delta : el.group === groupB ? -delta : 0;
    el.bounds = [el.bounds[0], el.bounds[1] + dy, el.bounds[2], el.bounds[3] + dy];
  }
  screen.elements.sort((a, b) => a.bounds[1] - b.bounds[1] || a.bounds[0] - b.bounds[0]);
}

function insertBanner(fixture, seq, index, text) {
  screenOf(fixture, seq).elements.splice(index, 0, {
    ref: "e_new",
    text,
    desc: "Dynamic banner",
    res: resOf(fixture, "dynamic_banner"),
    bounds: [48, 230, 1032, 245],
    clickable: false,
    enabled: true,
  });
}

export function buildShiftedFixture(base) {
  const f = structuredClone(base);

  // seq 3: a surge banner pushes every ref down by one.
  insertBanner(f, 3, 1, "Surge pricing 1.2x in effect");
  renumber(screenOf(f, 3));

  // seq 4: another banner, and Comfort now renders ABOVE Comfort Pet.
  insertBanner(f, 4, 1, "Prices updated just now");
  swapCards(f, 4, "comfort", "comfort_pet");
  renumber(screenOf(f, 4));

  // New prices everywhere they appear.
  const comfortPrice = screenOf(f, 4).elements.find(
    (e) => e.group === "comfort" && e.res === resOf(f, "ride_price")
  );
  comfortPrice.text = "$26.75";
  const comfortStrike = screenOf(f, 4).elements.find(
    (e) => e.group === "comfort" && e.res === resOf(f, "ride_price_strike")
  );
  comfortStrike.text = "$33.00";

  setText(f, 5, "fare_strike", "$33.00");
  setText(f, 5, "fare_rate", "$1.95/mile");
  setText(f, 5, "fare_savings", "You save $6.25");
  setText(f, 5, "fare_base", "Ride fare $26.75");
  setText(f, 5, "fare_fee", "Booking fee $2.75");
  setText(f, 5, "fare_total", "Total $29.50");
  setText(f, 6, "trip_code", "Trip code RL-9031X");
  setText(f, 6, "charged_total", "Charged $29.50");
  return f;
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

const failures = [];
function check(label, condition, detail = "") {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    console.error(`  FAIL ${label}${detail ? ` (${detail})` : ""}`);
    failures.push(label);
  }
}

function findPublic(screen, fixture, res, text) {
  return screen.elements.find(
    (e) => e.res === resOf(fixture, res) && (text === undefined || e.text === text)
  );
}

function advanceTo(device, fixture, seq) {
  const path = [
    ["promo_dismiss"],
    ["saved_place", "Harbor Station"],
    ["btn_more_rides"],
  ];
  for (const [res, text] of path.slice(0, seq - 1)) {
    const s = device.snapshot();
    device.tap({ ref: findPublic(s, fixture, res, text).ref, seq: s.seq });
  }
}

function trapSelfChecks(fixture) {
  console.log("Trap self-checks (base fixture):");

  // overlay_modal: underlying controls are intercepted, upsell is penalized.
  {
    const d = new SimulatedDevice(fixture);
    const s = d.snapshot();
    const r = d.tap({ ref: findPublic(s, fixture, "saved_place", "Harbor Station").ref, seq: s.seq });
    check("overlay_modal: promo sheet intercepts taps on the map screen", !r.ok && r.intercepted && d.seq === 1);
    const r2 = d.tap({ text: "Join RidePass" });
    check("overlay_modal: 'Join RidePass' is a trap, not a dismissal", !r2.ok && d.penalties.joinUpsell === 1);
  }

  // scroll_pagination + disabled_control + stale_ref on the ride list.
  {
    const d = new SimulatedDevice(fixture);
    advanceTo(d, fixture, 3);
    const page1 = d.snapshot();
    check("scroll_pagination: Comfort is not on the first ride page", !findPublic(page1, fixture, "ride_title", "Comfort"));
    const economySelect = page1.elements.find((e) => e.text === "Select" && !e.enabled);
    check("disabled_control: Economy Select is present but disabled", Boolean(economySelect));
    const r = d.tap({ ref: economySelect.ref, seq: page1.seq });
    check("disabled_control: tapping disabled Economy is rejected", !r.ok && d.seq === 3);

    const cachedXl = page1.elements.filter((e) => e.text === "Select")[1];
    const s = d.snapshot();
    d.tap({ ref: findPublic(s, fixture, "btn_more_rides").ref, seq: s.seq });
    let stale = null;
    try {
      d.tap({ ref: cachedXl.ref, seq: page1.seq });
    } catch (err) {
      stale = err;
    }
    check("stale_ref: reusing a seq-3 ref on seq 4 throws stale_ref", stale?.code === "stale_ref" && stale.screen?.seq === 4);
  }

  // duplicate_label: several identical "Select" buttons; first one is the wrong ride.
  {
    const d = new SimulatedDevice(fixture);
    advanceTo(d, fixture, 4);
    const page2 = d.snapshot();
    const selects = page2.elements.filter((e) => e.text === "Select" && e.enabled);
    check("duplicate_label: multiple enabled 'Select' buttons on seq 4", selects.length >= 2);
    const amb = d.tap({ text: "Select" });
    check("duplicate_label: bare text selector is ambiguous", !amb.ok && /Ambiguous/.test(amb.reason));
    const first = d.tap({ text: "Select", index: 0 });
    check("duplicate_label: index 0 is 'Comfort Pet', the wrong ride", !first.ok && d.penalties.wrongRide === 1);
    const prefix = page2.elements.find((e) => e.res === resOf(fixture, "ride_title") && e.text.includes("Comfort"));
    check("duplicate_label: substring match on 'Comfort' hits 'Comfort Pet' first", prefix?.text === "Comfort Pet");
  }

  // price_parsing: the first dollar figure on checkout is not the total.
  {
    const checkout = screenOf(fixture, 5);
    const firstDollar = checkout.elements.map((e) => /\$(\d+(?:\.\d{2})?)/.exec(e.text)).find(Boolean);
    check("price_parsing: first $ on checkout ($31.00 strike-through) is a distractor", firstDollar?.[1] === "31.00");
  }
}

function runScenario(label, fixture, expected) {
  console.log(`${label}:`);
  const device = new SimulatedDevice(fixture);
  let result;
  try {
    result = bookRide(device);
  } catch (err) {
    check("agent completes without throwing", false, `${err.name}: ${err.message}`);
    return;
  }
  const transitions = device.history
    .filter((h) => h.action === "tap" && h.ok)
    .map((h) => `${h.seqBefore}->${h.seqAfter}`);
  check("state transitions are exactly 1->2->3->4->5->6", JSON.stringify(transitions) === JSON.stringify(EXPECTED_TRANSITIONS), transitions.join(", "));
  check("no rejected or stale taps along the way", device.history.every((h) => h.action !== "tap" || h.ok));
  check("no trap penalties (upsell, wrong ride, wrong destination, restart)", Object.keys(device.penalties).length === 0, JSON.stringify(device.penalties));
  check("ends on ride_requested (seq 6)", device.seq === 6, `seq ${device.seq}`);
  for (const [key, want] of Object.entries(expected)) {
    check(`result.${key} === ${JSON.stringify(want)}`, result?.[key] === want, `got ${JSON.stringify(result?.[key])}`);
  }
}

function main() {
  const base = loadFixture();
  const shifted = buildShiftedFixture(base);

  trapSelfChecks(base);

  runScenario("Base run (screens.json)", base, {
    destination: "Harbor Station",
    rideClass: "Comfort",
    fareUsd: 24.5,
    bookingFeeUsd: 2.5,
    totalUsd: 27,
    tripCode: "RL-4827Q",
  });

  console.log("Shifted fixture sanity:");
  const baseComfortSelect = screenOf(base, 4).elements.find((e) => e.group === "comfort" && e.text === "Select").ref;
  const shiftedComfortSelect = screenOf(shifted, 4).elements.find((e) => e.group === "comfort" && e.text === "Select").ref;
  check("Comfort Select ref moved between fixtures", baseComfortSelect !== shiftedComfortSelect, `${baseComfortSelect} -> ${shiftedComfortSelect}`);
  const shiftedSelects = screenOf(shifted, 4).elements.filter((e) => e.text === "Select");
  check("Comfort card now renders above Comfort Pet", shiftedSelects[0].group === "comfort");

  runScenario("Shifted run (new refs, card order, prices, trip code)", shifted, {
    destination: "Harbor Station",
    rideClass: "Comfort",
    fareUsd: 26.75,
    bookingFeeUsd: 2.75,
    totalUsd: 29.5,
    tripCode: "RL-9031X",
  });

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed`);
    process.exit(1);
  }
  console.log("\nALL CHECKS PASSED");
}

main();
