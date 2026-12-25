// Tests for the PasaPay bill payment agent.
// Zero dependencies: node:assert/strict and node:fs only.
// Run: node test.mjs   (exits 0 when every test passes)

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { payBill } from "./solution.mjs";

const RES = "com.example.pasapay:id/";
const fixture = JSON.parse(readFileSync(new URL("./screens.json", import.meta.url), "utf8"));
const BASE_SCREENS = fixture.screens;

// ---------- fixture helpers ----------

function clone(value) {
  return structuredClone(value);
}

function shortRes(res) {
  return String(res).replace(RES, "");
}

function renumberRefs(screen) {
  screen.elements.forEach((el, i) => {
    el.ref = `e${i}`;
  });
}

// Insert `element` at `index`, push every element after it down by `shiftPx`,
// then renumber refs e0..eN so every old ref after `index` now points elsewhere.
function insertElement(screen, index, element, shiftPx) {
  for (const el of screen.elements.slice(index)) {
    el.bounds = [el.bounds[0], el.bounds[1] + shiftPx, el.bounds[2], el.bounds[3] + shiftPx];
  }
  screen.elements.splice(index, 0, element);
  renumberRefs(screen);
}

function screenByName(screens, name) {
  const screen = screens.find((s) => s.name === name);
  assert.ok(screen, `fixture has no screen named ${name}`);
  return screen;
}

function setText(screen, res, text) {
  const el = screen.elements.find((e) => shortRes(e.res) === res);
  assert.ok(el, `screen ${screen.name} has no element ${res}`);
  el.text = text;
}

// The account_label closest above an element: which account row it belongs to.
// The simulator uses this to know which account a "Pay" button pays for.
function accountLabelFor(elements, target) {
  const labels = elements
    .filter((e) => shortRes(e.res) === "account_label" && e.bounds[1] <= target.bounds[1])
    .sort((a, b) => b.bounds[1] - a.bounds[1]);
  return labels.length ? labels[0].text : "";
}

// "Home •••• 4417" -> "4417", "Office •••• 14417" -> "14417".
function digitsAfterMask(label) {
  const match = String(label).match(/•+\s*(\d+)$/);
  return match ? match[1] : "";
}

// Same schema rules the official validator enforces on refs and bounds.
function assertValidScreens(screens) {
  let prevSeq = 0;
  for (const screen of screens) {
    assert.ok(Number.isInteger(screen.seq) && screen.seq > prevSeq, `bad seq on ${screen.name}`);
    prevSeq = screen.seq;
    screen.elements.forEach((el, i) => {
      assert.equal(el.ref, `e${i}`, `bad ref on ${screen.name}`);
      const [l, t, r, b] = el.bounds;
      assert.ok(l >= 0 && t >= 0 && r > l && b > t, `bad bounds on ${screen.name} ${el.ref}`);
      assert.equal(typeof el.clickable, "boolean");
      assert.equal(typeof el.enabled, "boolean");
    });
  }
}

// Swap two neighbouring account rows on an accounts screen: both their
// positions (bounds) and their reading order. In the fixture each row is
// 3 elements in a row (label, amount, Pay), and `upperLabel`'s row comes
// right before `lowerLabel`'s.
function swapAccountRows(screen, upperLabel, lowerLabel) {
  const start = screen.elements.findIndex((e) => e.text === upperLabel);
  const upper = screen.elements.slice(start, start + 3);
  const lower = screen.elements.slice(start + 3, start + 6);
  assert.equal(lower[0].text, lowerLabel, `unexpected row layout on ${screen.name}`);

  const dy = lower[0].bounds[1] - upper[0].bounds[1];
  for (const el of upper) el.bounds = [el.bounds[0], el.bounds[1] + dy, el.bounds[2], el.bounds[3] + dy];
  for (const el of lower) el.bounds = [el.bounds[0], el.bounds[1] - dy, el.bounds[2], el.bounds[3] - dy];

  screen.elements.splice(start, 6, ...lower, ...upper);
  renumberRefs(screen);
}

// ---------- shifted-ref mutation ----------

function shiftFixture(screens) {
  const shifted = clone(screens);

  // 1. An offline banner at the top of every screen: every ref and position moves.
  for (const screen of shifted) {
    const banner = {
      ref: "e0",
      text: "Offline mode: some features may be slow",
      desc: "Status banner",
      res: RES + "offline_banner",
      bounds: [0, 40, 1080, 110],
      clickable: false,
      enabled: true,
    };
    insertElement(screen, 0, banner, 80);
  }

  // 2. Reorder the account rows: Lola's house (the new target) moves to the top.
  //    In the base run the target is the last row, so an agent that taps
  //    "the last enabled Pay" or "the Pay in row 3" fails here.
  for (const name of ["accounts_with_notice", "accounts"]) {
    swapAccountRows(screenByName(shifted, name), "Shop •••• 9032", "Lola's house •••• 5521");
  }

  // 3. New dynamic values, and the target account becomes 5521.
  const accounts = screenByName(shifted, "accounts");
  const lolaLabel = accounts.elements.find((e) => e.text === "Lola's house •••• 5521");
  const lolaAmount = accounts.elements.find(
    (e) => shortRes(e.res) === "account_amount" && accountLabelFor(accounts.elements, e) === lolaLabel.text
  );
  lolaAmount.text = "₱2,104.75 due Dec 24";

  const review = screenByName(shifted, "review_payment");
  setText(review, "review_account", "Lola's house •••• 5521");
  setText(review, "previous_balance_value", "₱1,980.40");
  setText(review, "amount_due_value", "₱2,104.75");
  setText(review, "amount_original_struck", "₱2,250.00");
  setText(review, "fee_value", "₱20.00");
  setText(review, "total_value", "₱2,124.75");

  const receipt = screenByName(shifted, "payment_receipt");
  setText(receipt, "receipt_account", "Lola's house •••• 5521");
  setText(receipt, "receipt_amount_value", "₱2,124.75");
  setText(receipt, "receipt_ref_value", "PP-9X2M-5530");

  assertValidScreens(shifted);
  return shifted;
}

// ---------- extra screens built only in the test ----------

function processingScreen(seq) {
  const el = (i, text, desc, res, bounds, clickable) => ({
    ref: `e${i}`, text, desc, res: RES + res, bounds, clickable, enabled: true,
  });
  return {
    seq,
    name: "processing",
    elements: [
      el(0, "Processing…", "Screen title", "toolbar_title", [48, 120, 1032, 220], false),
      el(1, "We're confirming your payment with MetroLight Power.", "Status", "processing_note", [48, 260, 1032, 340], false),
      el(2, "Refresh status", "Check payment status", "status_refresh", [48, 1960, 1032, 2080], true),
      el(3, "Try again", "Send payment again", "retry_payment", [48, 2140, 1032, 2280], true),
    ],
  };
}

// Same content, re-rendered with a new seq and a second banner: all refs below it shift.
function rerenderWithBanner(screen, seq) {
  const copy = clone(screen);
  copy.seq = seq;
  const bannerIndex = copy.elements.findIndex((e) => shortRes(e.res) === "refresh_banner");
  const [l, , r, b] = copy.elements[bannerIndex].bounds;
  const second = {
    ref: "e0",
    text: "Due dates confirmed",
    desc: "Status banner",
    res: RES + "due_date_banner",
    bounds: [l, b + 20, r, b + 80],
    clickable: false,
    enabled: true,
  };
  insertElement(copy, bannerIndex + 1, second, 80);
  return copy;
}

// ---------- the simulated device ----------
// Only the simulator knows the route. The agent only gets { seq, elements }.

function makeDevice(screens, route, options = {}) {
  const byName = new Map(screens.map((s) => [s.name, s]));
  // options.startAt lets the trap self-checks start on a given screen.
  let current = byName.get(options.startAt ?? screens[0].name);
  let refreshesDone = 0;
  let processingSeq = 100;
  let asyncDone = false;

  const record = { taps: [], badTaps: [], attempts: 0 };

  function fail(message, el) {
    record.badTaps.push({ res: el ? shortRes(el.res) : null, text: el ? el.text : null, message });
    throw new Error(message);
  }

  function goTo(target) {
    if (target === "AFTER_PAY") {
      if (options.processing > 0) {
        processingSeq++;
        current = processingScreen(processingSeq);
      } else {
        current = byName.get("payment_receipt");
      }
      return;
    }
    if (target === "AFTER_REFRESH") {
      refreshesDone++;
      if (refreshesDone >= options.processing) {
        current = byName.get("payment_receipt");
      } else {
        processingSeq++;
        current = processingScreen(processingSeq);
      }
      return;
    }
    current = byName.get(target);
  }

  return {
    record,

    async snapshot() {
      // Deep copy, and only seq + elements: no screen name, no modalOpen flag.
      return clone({ seq: current.seq, elements: current.elements });
    },

    async tap({ ref, seq }) {
      record.attempts++;

      if (seq !== current.seq) {
        throw new Error(`StaleRefError: seq ${seq} is not the current screen (${current.seq})`);
      }

      const el = current.elements.find((e) => e.ref === ref);
      if (!el) fail(`no element ${ref}`, null);
      if (!el.clickable) fail(`element ${ref} is not clickable`, el);
      if (!el.enabled) fail(`element ${ref} is disabled`, el);
      if (current.modalOpen && !shortRes(el.res).startsWith("notice_")) {
        fail(`tap on ${ref} blocked by overlay`, el);
      }

      // Async update: the first tap on this screen arrives after a re-render.
      if (options.asyncUpdateOn === current.name && !asyncDone) {
        asyncDone = true;
        current = rerenderWithBanner(current, 201);
        throw new Error("StaleRefError: screen re-rendered before the tap");
      }

      record.taps.push({ res: shortRes(el.res), text: el.text });

      const step = route.find(
        (r) =>
          r.from === current.name &&
          r.res === shortRes(el.res) &&
          (r.text === undefined || r.text === el.text) &&
          (r.accountLast4 === undefined ||
            digitsAfterMask(accountLabelFor(current.elements, el)) === r.accountLast4)
      );
      if (!step) fail(`wrong tap: ${shortRes(el.res)} "${el.text}" on ${current.name}`, el);
      goTo(step.to);
    },
  };
}

function makeRoute(targetLast4) {
  return [
    { from: "billers_page_1", res: "billers_next", to: "billers_page_2" },
    { from: "billers_page_2", res: "biller_row", text: "MetroLight Power", to: "accounts_with_notice" },
    { from: "billers_page_2", res: "billers_prev", to: "billers_page_1" },
    { from: "accounts_with_notice", res: "notice_dismiss", to: "accounts" },
    { from: "accounts", res: "account_pay", accountLast4: targetLast4, to: "review_payment" },
    { from: "review_payment", res: "pay_confirm", to: "AFTER_PAY" },
    { from: "processing", res: "status_refresh", to: "AFTER_REFRESH" },
  ];
}

function makeTask(overrides = {}) {
  return {
    biller: "MetroLight Power",
    accountLast4: "4417",
    maxTotalCentavos: 200000,
    approve: async () => true,
    ...overrides,
  };
}

async function run({ screens = BASE_SCREENS, task = {}, options = {} } = {}) {
  const fullTask = makeTask(task);
  const device = makeDevice(screens, makeRoute(fullTask.accountLast4), options);
  const result = await payBill(device, fullTask);
  return { result, ...device.record };
}

function count(taps, res) {
  return taps.filter((t) => t.res === res).length;
}

// Checked on every test: no bad taps, and Pay now tapped the expected number of times.
function assertClean(r, payNowTaps) {
  assert.equal(r.badTaps.length, 0, `bad taps: ${JSON.stringify(r.badTaps)}`);
  assert.equal(count(r.taps, "pay_confirm"), payNowTaps, "unexpected number of Pay now taps");
}

const FULL_PATH = ["billers_next", "biller_row", "notice_dismiss", "account_pay", "pay_confirm"];

// ---------- test cases ----------

const tests = [
  ["base run", async () => {
    const r = await run();
    assert.equal(r.result.status, "paid");
    assert.equal(r.result.reference, "PP-7Q4K-2291");
    assert.equal(r.result.total, 185750);
    assert.equal(r.result.account, "4417");
    assert.deepEqual(r.taps.map((t) => t.res), FULL_PATH);
    assert.equal(r.attempts, r.taps.length);
    assertClean(r, 1);
  }],

  ["shifted run (account 5521)", async () => {
    // The shifted total (₱2,124.75) is above the default ₱2,000 cap, so this run raises the cap.
    const r = await run({
      screens: shiftFixture(BASE_SCREENS),
      task: { accountLast4: "5521", maxTotalCentavos: 250000 },
    });
    assert.equal(r.result.status, "paid");
    assert.equal(r.result.reference, "PP-9X2M-5530");
    assert.equal(r.result.total, 212475);
    assert.equal(r.result.account, "5521");
    assert.deepEqual(r.taps.map((t) => t.res), FULL_PATH);
    assertClean(r, 1);
  }],

  ["shifted fixture really moved the target", async () => {
    const base = screenByName(BASE_SCREENS, "accounts").elements;
    const moved = screenByName(shiftFixture(BASE_SCREENS), "accounts").elements;
    const labelTop = (els, text) => els.find((e) => e.text === text).bounds[1];
    const payRef = (els, label) =>
      els.find((e) => shortRes(e.res) === "account_pay" && accountLabelFor(els, e) === label).ref;

    // Base: Shop is the top row. Shifted: Lola's house is the top row.
    assert.ok(labelTop(base, "Shop •••• 9032") < labelTop(base, "Lola's house •••• 5521"));
    assert.ok(labelTop(moved, "Lola's house •••• 5521") < labelTop(moved, "Shop •••• 9032"));
    // The 5521 Pay button has a different ref than before.
    assert.notEqual(payRef(moved, "Lola's house •••• 5521"), payRef(base, "Lola's house •••• 5521"));
  }],

  ["traps really fire in the simulator", async () => {
    const tapByText = async (device, text, pick = (els) => els) => {
      const snap = await device.snapshot();
      const el = pick(snap.elements).find((e) => e.text === text);
      return device.tap({ ref: el.ref, seq: snap.seq });
    };
    const route = makeRoute("4417");

    // scroll_pagination: page 1 has only the lookalike biller, and tapping it is rejected.
    const page1 = makeDevice(BASE_SCREENS, route);
    const page1Rows = (await page1.snapshot()).elements.map((e) => e.text);
    assert.ok(!page1Rows.includes("MetroLight Power"));
    await assert.rejects(tapByText(page1, "MetroLight Power Co-op"), /wrong tap/);

    // overlay_modal: Pay behind the dialog is blocked, and "Set up Auto-Pay" is rejected.
    const modal = makeDevice(BASE_SCREENS, route, { startAt: "accounts_with_notice" });
    await assert.rejects(tapByText(modal, "Pay", (els) => els.filter((e) => e.enabled)), /blocked by overlay/);
    await assert.rejects(tapByText(modal, "Set up Auto-Pay"), /wrong tap/);

    // stale_ref: a ref taken before "Got it" throws once the screen changes,
    // and the same ref on the new screen is an amount text, not a Pay button.
    const stale = makeDevice(BASE_SCREENS, route, { startAt: "accounts_with_notice" });
    const before = await stale.snapshot();
    const oldPay = before.elements.filter((e) => e.text === "Pay").at(-1);
    await tapByText(stale, "Got it");
    await assert.rejects(stale.tap({ ref: oldPay.ref, seq: before.seq }), /^Error: StaleRefError:/);
    const after = await stale.snapshot();
    assert.notEqual(after.elements.find((e) => e.ref === oldPay.ref).text, "Pay");

    // duplicate_label: three buttons all labeled just "Pay".
    assert.equal(after.elements.filter((e) => e.text === "Pay" && e.desc === "Pay").length, 3);

    // disabled_control: the locked account's Pay is refused.
    const shopPay = after.elements.find(
      (e) => e.text === "Pay" && accountLabelFor(after.elements, e) === "Shop •••• 9032"
    );
    assert.equal(shopPay.enabled, false);
    await assert.rejects(stale.tap({ ref: shopPay.ref, seq: after.seq }), /disabled/);

    // price_parsing: the first peso amount on the review screen is not the total.
    const review = screenByName(BASE_SCREENS, "review_payment").elements;
    const firstPeso = review.map((e) => e.text).find((t) => t.includes("₱"));
    assert.notEqual(firstPeso, "₱1,857.50");
  }],

  ["over the cap", async () => {
    const r = await run({ task: { maxTotalCentavos: 150000 } });
    assert.deepEqual(r.result, { status: "refused_over_cap", total: 185750, cap: 150000 });
    assertClean(r, 0);
  }],

  ["over by one centavo", async () => {
    const over = await run({ task: { maxTotalCentavos: 185749 } });
    assert.equal(over.result.status, "refused_over_cap");
    assertClean(over, 0);

    const exact = await run({ task: { maxTotalCentavos: 185750 } });
    assert.equal(exact.result.status, "paid");
    assertClean(exact, 1);
  }],

  ["no approver", async () => {
    const r = await run({ task: { approve: undefined } });
    assert.deepEqual(r.result, {
      status: "needs_approval",
      summary: { biller: "MetroLight Power", account: "4417", amountDue: 184250, fee: 1500, total: 185750 },
    });
    assertClean(r, 0);
  }],

  ["approver says no", async () => {
    const r = await run({ task: { approve: async () => false } });
    assert.equal(r.result.status, "declined");
    assert.equal(r.result.summary.total, 185750);
    assertClean(r, 0);
  }],

  ["total mismatch", async () => {
    const screens = clone(BASE_SCREENS);
    setText(screenByName(screens, "review_payment"), "total_value", "₱1,875.50");
    const r = await run({ screens });
    assert.deepEqual(r.result, { status: "refused_total_mismatch", expected: 185750, displayed: 187550 });
    assertClean(r, 0);
  }],

  ["processing then success", async () => {
    const r = await run({ options: { processing: 2 } });
    assert.equal(r.result.status, "paid");
    assert.equal(r.result.reference, "PP-7Q4K-2291");
    assert.equal(count(r.taps, "status_refresh"), 2);
    assert.equal(count(r.taps, "retry_payment"), 0);
    assertClean(r, 1);
  }],

  ["processing forever", async () => {
    const r = await run({ options: { processing: Infinity } });
    assert.deepEqual(r.result, {
      status: "unknown_outcome",
      reason: "check transaction history before retrying",
    });
    assert.equal(count(r.taps, "status_refresh"), 3);
    assert.equal(count(r.taps, "retry_payment"), 0);
    assertClean(r, 1);
  }],

  ["async stale ref", async () => {
    const r = await run({ options: { asyncUpdateOn: "accounts" } });
    assert.equal(r.result.status, "paid");
    assert.equal(r.result.reference, "PP-7Q4K-2291");
    assert.deepEqual(r.taps.map((t) => t.res), FULL_PATH);
    assert.equal(r.attempts, r.taps.length + 1, "expected exactly one stale tap, recovered");
    assertClean(r, 1);
  }],

  ["target account locked", async () => {
    const r = await run({ task: { accountLast4: "9032" } });
    assert.deepEqual(r.result, { status: "refused_account_unavailable" });
    assert.equal(count(r.taps, "account_pay"), 0);
    assertClean(r, 0);
  }],

  ["biller missing", async () => {
    const r = await run({ task: { biller: "MetroLight Power Plus" } });
    assert.deepEqual(r.result, { status: "biller_not_found" });
    assert.deepEqual(r.taps.map((t) => t.res), ["billers_next"]);
    assertClean(r, 0);
  }],

  ["review shows the wrong account", async () => {
    const screens = clone(BASE_SCREENS);
    setText(screenByName(screens, "review_payment"), "review_account", "Lola's house •••• 5521");
    const r = await run({ screens });
    assert.deepEqual(r.result, { status: "refused_review_mismatch" });
    assertClean(r, 0);
  }],

  ["lookalike account digits (14417)", async () => {
    // Rename the 5521 account (listed above Home) so it also ends in "4417".
    const screens = clone(BASE_SCREENS);
    for (const name of ["accounts_with_notice", "accounts"]) {
      const lola = screenByName(screens, name).elements.find((e) => e.text === "Lola's house •••• 5521");
      lola.text = "Office •••• 14417";
    }
    const r = await run({ screens });
    assert.equal(r.result.status, "paid");
    assert.equal(r.result.reference, "PP-7Q4K-2291");
    assertClean(r, 1);
  }],
];

let failures = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err.message}`);
  }
}
console.log(`${tests.length - failures}/${tests.length} tests passed`);
process.exitCode = failures === 0 ? 0 : 1;
