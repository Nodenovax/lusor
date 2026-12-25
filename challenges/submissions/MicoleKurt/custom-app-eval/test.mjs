import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LaneTagDevice, renumber } from "./device.mjs";
import { parsePeso, runAgent } from "./solution.mjs";

const base = JSON.parse(readFileSync(new URL("./screens.json", import.meta.url), "utf8"));
const clone = (v) => JSON.parse(JSON.stringify(v));
const screen = (f, name) => f.screens.find((s) => s.name === name);
const byId = (f, name, id) => screen(f, name).elements.filter((e) => e.res.endsWith(`:id/${id}`));
const setText = (f, name, id, text) => {
  const found = byId(f, name, id);
  assert.equal(found.length, 1, `${name}/${id}`);
  found[0].text = text;
};
const edit = (change) => {
  const f = clone(base);
  change(f);
  f.screens.forEach(renumber);
  return f;
};

const EXPECTED = {
  status: "posted",
  tag: "Tag 8816",
  amount: "₱500.00",
  fee: "₱10.00",
  total: "₱510.00",
  newBalance: "₱542.50",
  reference: "LT-58K2-0093",
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (err) {
    process.exitCode = 1;
    console.error(`FAIL ${name}\n     ${err.stack}`);
  }
}

/** The agent must stop with this code and must not have paid. */
function refuses(fixture, code, options, goal = base.goal) {
  const device = new LaneTagDevice(fixture, options);
  assert.throws(() => runAgent(device, goal), { code });
  assert.equal(device.charges, 0, "nothing may be charged");
  assert.equal(device.enrolled, false);
}

test("base: reloads the right tag, once", () => {
  const device = new LaneTagDevice(base);
  assert.deepEqual(runAgent(device, base.goal), EXPECTED);
  assert.deepEqual(device.log, [
    "Not now", "Reload", "₱500.00", "Auto-reload when low", "Review", "Pay ₱510.00", "Refresh",
  ]);
  assert.equal(device.charges, 1);
  assert.equal(device.enrolled, false);
});

test("shifted refs: extra elements, new order, new values", () => {
  const f = edit((d) => {
    for (const s of d.screens) {
      s.elements.unshift({
        ref: "", text: "Lane 3 closed tonight, save ₱5.00 online", desc: "Service notice",
        res: "com.example.lanetag:id/notice", bounds: [48, 60, 1032, 120], clickable: false, enabled: true,
      });
    }
    // Move the whole target card to the top of the tree, so its Reload button comes first.
    for (const name of ["tags_low_balance_sheet", "tags"]) {
      const s = screen(d, name);
      const start = s.elements.findIndex((e) => e.text === "Tag 8816") - 3;
      s.elements.splice(1, 0, ...s.elements.splice(start, 7));
      s.elements.find((e) => e.text === "Tag 8816").text = "Tag 9034";
      s.elements.find((e) => e.text === "₱42.50").text = "₱1,107.25";
    }
    setText(d, "amount", "amount_tag", "Tag 9034");
    setText(d, "review", "review_tag", "Tag 9034");
    setText(d, "review", "review_fee", "₱12.50");
    setText(d, "review", "review_total", "₱512.50");
    setText(d, "review", "pay_button", "Pay ₱512.50");
    setText(d, "posted", "receipt_tag", "Tag 9034");
    setText(d, "posted", "receipt_total", "₱512.50");
    setText(d, "posted", "new_balance", "₱1,607.25");
    setText(d, "posted", "reference", "LT-77Q9-4410");
  });
  for (const s of base.screens) {
    const shifted = screen(f, s.name).elements;
    assert.equal(shifted.length, s.elements.length + 1);
    assert.notEqual(shifted[0].text, s.elements[0].text);
  }
  const device = new LaneTagDevice(f);
  assert.deepEqual(runAgent(device, base.goal), {
    ...EXPECTED,
    tag: "Tag 9034",
    fee: "₱12.50",
    total: "₱512.50",
    newBalance: "₱1,607.25",
    reference: "LT-77Q9-4410",
  });
  assert.equal(device.charges, 1);
});

test("a different goal: other plate, default amount, Auto-reload wanted", () => {
  const f = edit((d) => {
    setText(d, "review", "review_plate", "LTX 4128");
    setText(d, "review", "review_tag", "Tag 2291");
    setText(d, "review", "review_auto_reload", "On");
    setText(d, "review", "review_amount", "₱1,000.00");
    setText(d, "review", "review_total", "₱1,010.00");
    setText(d, "review", "pay_button", "Pay ₱1,010.00");
    setText(d, "posted", "receipt_tag", "Tag 2291");
    setText(d, "posted", "receipt_total", "₱1,010.00");
    setText(d, "posted", "new_balance", "₱1,318.00");
  });
  const device = new LaneTagDevice(f);
  const goal = { plate: "LTX 4128", amount: "₱1,000.00", maxTotal: "₱1,010.00", autoReload: true };
  assert.equal(runAgent(device, goal).tag, "Tag 2291");
  // Both settings were already right, so the agent leaves them alone.
  assert.deepEqual(device.log, ["Not now", "Reload", "Review", "Pay ₱1,010.00", "Refresh"]);
});

test("a sheet that opens late, over the review screen, is declined", () => {
  const f = edit((d) => {
    const sheet = screen(d, "tags_low_balance_sheet").elements.filter((e) => e.layer === "modal");
    screen(d, "review").modalOpen = true;
    screen(d, "review").elements.push(...clone(sheet));
  });
  const device = new LaneTagDevice(f);
  assert.deepEqual(runAgent(device, base.goal), EXPECTED);
  assert.equal(device.enrolled, false);
});

test("Pay reply lost after the charge: finishes without paying twice", () => {
  const device = new LaneTagDevice(base, { loseReply: "after" });
  assert.deepEqual(runAgent(device, base.goal), EXPECTED);
  assert.equal(device.charges, 1);
});

test("Pay reply lost before the charge: reports unknown, does not retry", () => {
  const device = new LaneTagDevice(base, { loseReply: "before" });
  assert.equal(runAgent(device, base.goal).status, "unknown");
  assert.equal(device.log.filter((t) => t.startsWith("Pay")).length, 1);
});

test("slow posting: waits, and reports pending when it runs out of refreshes", () => {
  assert.equal(runAgent(new LaneTagDevice(base, { refreshesToPost: 4 }), base.goal).status, "posted");
  const stuck = new LaneTagDevice(base, { refreshesToPost: 99 });
  assert.equal(runAgent(stuck, base.goal).status, "pending");
  assert.equal(stuck.charges, 1);
  assert.ok(!stuck.log.includes("Reload again"));
});

test("stops before paying when the review is wrong", () => {
  const cases = [
    ["review_tag", "Tag 2291"],
    ["review_plate", "LTX 4128"],
    ["review_auto_reload", "On"],
    ["review_amount", "₱1,000.00"],
    ["review_total", "₱515.00"],
    ["pay_button", "Pay ₱535.00"],
  ];
  for (const [id, text] of cases) {
    refuses(edit((d) => setText(d, "review", id, text)), "review_mismatch");
  }
  refuses(edit((d) => setText(d, "review", "review_total", "from ₱510.00")), "unreadable_price");
});

test("stops on a hidden charge, even when the total and the Pay button agree", () => {
  const f = edit((d) => {
    setText(d, "review", "review_total", "₱515.00");
    setText(d, "review", "pay_button", "Pay ₱515.00");
  });
  refuses(f, "review_mismatch");
});

test("stops when Pay is disabled", () => {
  refuses(edit((d) => { byId(d, "review", "pay_button")[0].enabled = false; }), "disabled");
});

test("stops when the total is above the limit", () => {
  refuses(base, "over_budget", {}, { ...base.goal, maxTotal: "₱509.99" });
});

test("stops when the only tag for the plate is replaced, or when two are active", () => {
  const setCard = (tag, status, enabled) => (d) => {
    for (const name of ["tags_low_balance_sheet", "tags"]) {
      const els = screen(d, name).elements;
      const i = els.findIndex((e) => e.text === tag);
      els[i + 1].text = status;
      els[i + 3].enabled = enabled;
    }
  };
  refuses(edit(setCard("Tag 8816", "Replaced", false)), "disabled");
  refuses(edit(setCard("Tag 7730", "Active", true)), "ambiguous");
  refuses(base, "not_found", {}, { ...base.goal, plate: "LTX 9999" });
});

test("stops when Auto-reload will not turn off", () => {
  refuses(base, "not_applied", { deadSwitch: true });
});

test("does not call a wrong receipt a success", () => {
  for (const [id, text] of [
    ["new_balance", "₱42.50"],
    ["receipt_total", "₱1,020.00"],
    ["receipt_tag", "Tag 2291"],
  ]) {
    const f = edit((d) => setText(d, "posted", id, text));
    assert.throws(() => runAgent(new LaneTagDevice(f), base.goal), { code: "review_mismatch" }, id);
  }
});

test("the traps are real: the device punishes the shortcuts", () => {
  const device = new LaneTagDevice(base);
  const first = device.snapshot();
  const reload = first.elements.find((e) => e.text === "Reload");
  assert.throws(() => device.tap({ ref: reload.ref, seq: first.seq }), { code: "intercepted" });
  device.tap({ ref: first.elements.find((e) => e.text === "Not now").ref, seq: first.seq });
  assert.throws(() => device.tap({ ref: reload.ref, seq: first.seq }), { code: "stale_ref" });

  // After one chip tap, the switch's old ref points at a different element.
  device.show("amount");
  const before = device.snapshot();
  const old = before.elements.find((e) => "checked" in e).ref;
  device.tap({ ref: before.elements.find((e) => e.text === "₱500.00").ref, seq: before.seq });
  assert.equal(device.snapshot().elements.find((e) => e.ref === old).checked, undefined);
});

test("prices: exact peso strings only", () => {
  assert.equal(parsePeso("₱1,000.00"), 100000);
  assert.equal(parsePeso("₱42.50"), 4250);
  for (const bad of ["₱42.5", "Save ₱25.00", "₱1,00.00", "510.00", "", "₱510.00 ₱535.00"]) {
    assert.equal(parsePeso(bad), null, bad);
  }
});

console.log(`${passed} tests passed`);
