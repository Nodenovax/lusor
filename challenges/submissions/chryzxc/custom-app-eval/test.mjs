import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { charge } from "./solution.mjs";

const { screens } = JSON.parse(readFileSync(new URL("screens.json", import.meta.url)));
const port = "Bay 7 · CCS";
const path = ["dismiss", "next", "refresh", "select", "start"];

// Only the simulator knows the route. A ref is scoped to one snapshot.
function device(states, connected) {
  const taps = [];
  return {
    taps,
    attempts: 0,
    read() {
      const { seq, elements } = states[taps.length];
      return structuredClone({ seq, elements });
    },
    tap(seq, ref) {
      this.attempts++; // Count even stale or intercepted retries.
      const current = states[taps.length];
      if (seq !== current.seq) throw Error("stale ref");
      const button = current.elements.find(e => e.ref === ref);
      if (!button?.clickable || !button.enabled) throw Error("unavailable control");
      if (current.elements.some(e => e.res === "offer") && button.res !== "dismiss") {
        throw Error("blocked by offer");
      }
      taps.push(button.res);
      assert.equal(button.res, path[taps.length - 1]);
      if (button.res === "select") assert.equal(button.desc, connected);
    },
  };
}

function succeeds(states, connected, cents, session) {
  const phone = device(states, connected);
  assert.deepEqual(charge(phone, connected, 50), { port: connected, cents, session });
  assert.deepEqual(phone.taps, path);
  assert.equal(phone.attempts, path.length);
}

succeeds(screens, port, 43, "VD-82K");
const shifted = structuredClone(screens);
for (const { elements } of shifted) {
  // Swap the two CCS labels: the target is no longer the last Select.
  const other = elements.find(e => e.desc === "Bay 6 · CCS");
  const cable = elements.find(e => e.desc === port);
  if (other && cable) {
    [other.desc, cable.desc] = [cable.desc, other.desc];
    [other.enabled, cable.enabled] = [cable.enabled, other.enabled];
  }
  elements.unshift({ ref: "e0", text: "Online", desc: "", res: "network",
    bounds: [20, 10, 390, 60], clickable: false, enabled: true });
  elements.forEach((e, i) => {
    e.ref = `e${i}`;
    if (e.desc === port) e.desc = "Bay 8 · CCS";
    if (e.res === "port") e.text = "Bay 8 · CCS";
    if (e.res === "rate") e.text = "$0.50/kWh";
    if (e.res === "session") e.text = "VD-19Q";
  });
}
succeeds(shifted, "Bay 8 · CCS", 50, "VD-19Q");

// An error after authorization is not equivalent to preventing the tap.
function rejects(index, resource, change, reason, expectedTaps) {
  const states = structuredClone(screens);
  const elements = states[index].elements;
  change(elements.find(e => e.res === resource), elements);
  const phone = device(states, port);
  assert.throws(() => charge(phone, port, 50), reason);
  assert.deepEqual(phone.taps, path.slice(0, expectedTaps));
  assert.equal(phone.attempts, expectedTaps);
}

rejects(3, "rate", e => e.text = "$0.51/kWh", /budget/, 3);
rejects(3, "select", e => e.desc = port, /ambiguous/, 3);
rejects(3, "select", (_, rows) => rows.find(e => e.desc === port).enabled = false, /unavailable/, 3);
rejects(4, "port", e => e.text = "Bay 7 · NACS", /connector/, 4);
rejects(4, "rate", e => e.text = "$0.44/kWh", /increased/, 4);
rejects(4, "rate", e => e.text = "$0.43/min", /invalid rate/, 4);
rejects(5, "status", e => e.text = "Connecting", /unconfirmed/, 5);
rejects(5, "port", e => e.text = "Bay 6 · CCS", /unconfirmed/, 5);
rejects(5, "rate", e => e.text = "$0.49/kWh", /unconfirmed/, 5);
rejects(5, "session", e => e.text = " ", /unconfirmed/, 5);

rejects(5, "rate", e => e.text = "Pending", /unconfirmed/, 5);

const discounted = structuredClone(screens);
for (const screen of discounted.slice(-2)) {
  screen.elements.find(e => e.res === "rate").text = "$0.39/kWh";
}
succeeds(discounted, port, 39, "VD-82K");

const phone = device(screens, port);
assert.throws(() => phone.tap(1, "e3"), /blocked/);
phone.tap(1, "e6");
phone.tap(2, "e3");
assert.throws(() => phone.tap(3, "e3"), /unavailable/);
phone.tap(3, "e5");
assert.throws(() => phone.tap(3, "e3"), /stale/);
console.log("PASS: base, shifted, refusal and receipt checks, device guards");
