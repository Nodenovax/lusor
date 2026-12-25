// Runs the agent on the base fixture and on a shifted copy, and checks each trap really bites.
// Exits 0 only if everything passes. Zero dependencies, Node 18+.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeDevice, runAgent, StaleRefError, TapBlockedError } from "./solution.mjs";

const base = JSON.parse(readFileSync(new URL("./screens.json", import.meta.url), "utf8"));
const results = [];

function check(name, fn) {
  try {
    fn();
    results.push(`PASS ${name}`);
  } catch (err) {
    results.push(`FAIL ${name}: ${err.message}`);
  }
}

const refOf = (snap, res) => snap.elements.find((e) => e.res.endsWith(`:id/${res}`)).ref;

// ---------- the traps are real ----------

check("overlay: tapping Book a visit under the open sheet is intercepted", () => {
  const d = makeDevice(base);
  const s = d.snapshot();
  assert.throws(() => d.tap(refOf(s, "primary_book"), s.version), TapBlockedError);
});

check("stale ref: a ref cached before closing the sheet no longer works", () => {
  const d = makeDevice(base);
  const before = d.snapshot();
  const cachedBook = refOf(before, "primary_book");
  d.tap(refOf(before, "insurance_sheet_dismiss"), before.version);
  assert.throws(() => d.tap(cachedBook, before.version), StaleRefError);
  // The same button now has a different ref.
  assert.notEqual(refOf(d.snapshot(), "primary_book"), cachedBook);
});

check("duplicate label: the first 'Book a visit' is the whitening offer, a wrong turn", () => {
  const d = makeDevice(base);
  let s = d.snapshot();
  d.tap(refOf(s, "insurance_sheet_dismiss"), s.version);
  s = d.snapshot();
  const first = s.elements.find((e) => e.text === "Book a visit");
  assert.match(first.desc, /whitening/);
  assert.throws(() => d.tap(first.ref, s.version), /wrong turn/);
});

check("disabled control: booked slots can't be tapped", () => {
  const d = makeDevice(base);
  const tue = base.screens.find((s) => s.name === "slots_tue");
  assert.ok(tue.elements.filter((e) => e.res.endsWith("slot_button")).every((e) => !e.enabled), "every Tuesday slot is booked");
  runUntil(d, "slots_tue");
  const s = d.snapshot();
  const booked = s.elements.find((e) => e.res.endsWith("slot_button"));
  assert.throws(() => d.tap(booked.ref, s.version), TapBlockedError);
});

// ---------- run 1: base fixture ----------

check("base run books 10:30 AM on Wed and reads the real amount due", () => {
  const d = makeDevice(base);
  const out = runAgent(d);
  assert.deepEqual(out, {
    service: "Cleaning",
    dentist: "Dr. Santos",
    day: "Wed, Jan 6",
    slot: "10:30 AM",
    amountDue: 30,
    code: "BSD-4821",
  });
  assert.deepEqual(d.transitions, [
    "home_with_insurance_sheet",
    "home_with_insurance_sheet:sheet_closed",
    "choose_service",
    "slots_tue",
    "slots_wed",
    "review_booking",
    "booking_confirmed",
  ]);
});

// ---------- run 2: shifted refs and new values ----------

const shifted = structuredClone(base);
const screen = (name) => shifted.screens.find((s) => s.name === name);
const byRes = (s, res) => s.elements.find((e) => e.res.endsWith(`:id/${res}`));
const insertAt = (s, index, element) => s.elements.splice(index, 0, element);
const P = "com.example.brightsmile:id/";

// Extra elements ahead of the targets, on every screen the agent acts on.
insertAt(screen("home_with_insurance_sheet"), 1, { text: "Open today until 6 PM", desc: "Clinic hours", res: P + "hours_banner", bounds: [48, 210, 1032, 280], clickable: false, enabled: true });
insertAt(screen("choose_service"), 1, { text: "Prices shown before insurance", desc: "Notice", res: P + "price_notice", bounds: [48, 220, 1032, 300], clickable: false, enabled: true });
insertAt(screen("slots_wed"), 2, { text: "Select", desc: "Select", res: P + "dentist_filter", bounds: [48, 300, 400, 335], clickable: true, enabled: true });
insertAt(screen("review_booking"), 3, { text: "Booking fee", desc: "Label", res: P + "line_label", bounds: [48, 440, 600, 510], clickable: false, enabled: true });
insertAt(screen("review_booking"), 4, { text: "$0.00", desc: "Booking fee", res: P + "line_value", bounds: [700, 440, 1032, 510], clickable: false, enabled: true });

// The 10:30 slot is taken in this run, so the earliest open one is 1:00 PM.
const wed = screen("slots_wed");
const tenThirty = wed.elements.find((e) => e.text === "10:30 AM");
Object.assign(tenThirty, { enabled: false, desc: "Dr. Santos, 10:30 AM, booked" });
delete tenThirty.goto;

// New dynamic values.
byRes(screen("review_booking"), "summary_time").text = "Wed, Jan 6, 1:00 PM";
screen("review_booking").elements.find((e) => e.desc === "Clinic price").text = "$135.00";
screen("review_booking").elements.find((e) => e.desc === "Estimated insurance payment").text = "-$92.50";
screen("review_booking").elements.find((e) => e.desc === "Amount due today").text = "$42.50";
byRes(screen("booking_confirmed"), "booking_code").text = "BSD-7305";
byRes(screen("booking_confirmed"), "booked_time").text = "Wed, Jan 6, 1:00 PM with Dr. Santos";

for (const s of shifted.screens) s.elements = s.elements.map((e, i) => ({ ...e, ref: `e${i}` }));

check("shifted run: refs moved, so the target buttons have new refs", () => {
  const baseBook = byRes(base.screens[0], "primary_book").ref;
  assert.notEqual(byRes(shifted.screens[0], "primary_book").ref, baseBook);
});

check("shifted run books 1:00 PM and reads the new amount due", () => {
  const d = makeDevice(shifted);
  assert.deepEqual(runAgent(d), {
    service: "Cleaning",
    dentist: "Dr. Santos",
    day: "Wed, Jan 6",
    slot: "1:00 PM",
    amountDue: 42.5,
    code: "BSD-7305",
  });
  assert.equal(d.transitions.at(-1), "booking_confirmed");
});

// ---------- report ----------

console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `${failed} check(s) failed` : `All ${results.length} checks passed`);
process.exit(failed ? 1 : 0);

// Walk the happy path by hand until a named screen, re-reading refs after each tap.
function runUntil(d, target) {
  const steps = [
    (s) => s.elements.find((e) => e.res.endsWith(":id/insurance_sheet_dismiss")),
    (s) => s.elements.find((e) => e.res.endsWith(":id/primary_book")),
    (s) => {
      const row = s.elements.find((e) => e.text === "Cleaning");
      return s.elements.find((e) => e.text === "Select" && e.bounds[1] === row.bounds[1]);
    },
  ];
  for (const step of steps) {
    if (d.snapshot().screen === target) return;
    const s = d.snapshot();
    d.tap(step(s).ref, s.version);
  }
  assert.equal(d.snapshot().screen, target);
}
