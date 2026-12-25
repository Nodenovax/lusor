import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { selectFlightSeat } from "./solution.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(HERE, "screens.json");

class StaleRefError extends Error {
  constructor({ ref, expectedSeq, currentSeq, screen }) {
    super(
      `StaleRefError: ref "${ref}" belonged to seq ${expectedSeq}, current seq is ${currentSeq}`
    );
    this.name = "StaleRefError";
    this.code = "stale_ref";
    this.ref = ref;
    this.expectedSeq = expectedSeq;
    this.currentSeq = currentSeq;
    this.screen = screen;
  }
}

class SkyHopSimulatedDevice {
  constructor(fixture) {
    this._fixture = structuredClone(fixture);
    this._bySeq = new Map(this._fixture.screens.map((s) => [s.seq, s]));
    this.seq = 1;
    this._lastReadSeq = null;
    this._snapshotValid = false;
    this.history = [];
    this.upsellAcceptAttempts = 0;
    this.clearFilterAttempts = 0;
    this.occupiedSeatAttempts = 0;
  }

  _raw() {
    const s = this._bySeq.get(this.seq);
    if (!s) throw new Error(`Missing screen for seq ${this.seq}`);
    return s;
  }

  _cloneScreen() {
    const raw = this._raw();
    return {
      seq: raw.seq,
      name: raw.name,
      app: this._fixture.app,
      width: this._fixture.device.width,
      height: this._fixture.device.height,
      elements: structuredClone(raw.elements),
    };
  }

  snapshot() {
    const screen = this._cloneScreen();
    this._lastReadSeq = this.seq;
    this._snapshotValid = true;
    this.history.push({ action: "snapshot", seqBefore: this.seq, seqAfter: this.seq, ok: true });
    return screen;
  }

  tap(target) {
    const seqBefore = this.seq;
    const raw = this._raw();
    let el = null;

    if (target.ref !== undefined) {
      const expectedSeq = target.seq ?? this._lastReadSeq;
      if (
        (target.seq !== undefined && target.seq !== this.seq) ||
        !this._snapshotValid ||
        this._lastReadSeq !== this.seq
      ) {
        const fresh = this._cloneScreen();
        this._lastReadSeq = this.seq;
        this._snapshotValid = true;
        throw new StaleRefError({ ref: target.ref, expectedSeq, currentSeq: this.seq, screen: fresh });
      }
      el = raw.elements.find((item) => item.ref === target.ref) ?? null;
      if (!el) {
        const fresh = this._cloneScreen();
        this._lastReadSeq = this.seq;
        this._snapshotValid = true;
        throw new StaleRefError({ ref: target.ref, expectedSeq, currentSeq: this.seq, screen: fresh });
      }
    } else {
      const matches = raw.elements.filter((item) => {
        if (target.text !== undefined && item.text !== target.text) return false;
        if (target.desc !== undefined && item.desc !== target.desc) return false;
        if (target.res !== undefined && item.res !== target.res) return false;
        return true;
      });
      if (matches.length === 0) {
        return this._fail(seqBefore, target, null, "No element matched selector");
      }
      if (matches.length > 1 && target.index === undefined) {
        return this._fail(seqBefore, target, null, `Ambiguous selector matched ${matches.length} elements`);
      }
      el = matches[target.index ?? 0];
      if (!el) return this._fail(seqBefore, target, null, "Selector index out of range");
    }

    if (raw.modalOpen) {
      if (el.res === "com.example.skyhop:id/upsell_dismiss") {
        return this._advance(seqBefore, 2, target, el.ref);
      }
      if (el.res === "com.example.skyhop:id/upsell_accept") {
        this.upsellAcceptAttempts += 1;
        return this._fail(seqBefore, target, el.ref, "Tapped Priority Pass upsell instead of dismissing", true);
      }
      return this._fail(seqBefore, target, el.ref, "Upsell modal intercepted tap", true);
    }

    if (!el.enabled) {
      if (el.res === "com.example.skyhop:id/btn_select_seat") this.occupiedSeatAttempts += 1;
      return this._fail(seqBefore, target, el.ref, `Element "${el.text}" (${el.ref}) is disabled`);
    }
    if (!el.clickable) {
      return this._fail(seqBefore, target, el.ref, `Element "${el.text}" (${el.ref}) is not clickable`);
    }

    if (this.seq === 2) {
      if (el.res === "com.example.skyhop:id/chip_legroom") {
        return this._advance(seqBefore, 3, target, el.ref);
      }
      return this._fail(seqBefore, target, el.ref, 'Apply "Extra legroom" filter before continuing');
    }

    if (this.seq === 3) {
      if (el.res === "com.example.skyhop:id/btn_next_rows") {
        return this._advance(seqBefore, 4, target, el.ref);
      }
      if (
        el.res === "com.example.skyhop:id/chip_clear_filters" ||
        el.res === "com.example.skyhop:id/chip_legroom"
      ) {
        this.clearFilterAttempts += 1;
        return this._fail(seqBefore, target, el.ref, "Do not clear or restart the active legroom filter");
      }
      return this._fail(seqBefore, target, el.ref, `Unexpected tap on seq 3: ${el.res}`);
    }

    if (this.seq === 4) {
      if (el.res === "com.example.skyhop:id/btn_select_seat") {
        return this._advance(seqBefore, 5, target, el.ref);
      }
      return this._fail(seqBefore, target, el.ref, 'Tap the enabled "Select seat" button');
    }

    if (this.seq === 5) {
      if (el.res === "com.example.skyhop:id/btn_confirm_seat") {
        return this._advance(seqBefore, 6, target, el.ref);
      }
      return this._fail(seqBefore, target, el.ref, 'Tap "Confirm seat" to finish checkout');
    }

    return this._fail(seqBefore, target, el.ref, "Seat already confirmed on seq 6");
  }

  _advance(seqBefore, nextSeq, target, ref) {
    this.seq = nextSeq;
    this._snapshotValid = false;
    this.history.push({ action: "tap", seqBefore, seqAfter: nextSeq, target, ref, ok: true });
    return { ok: true, seq: nextSeq, ref };
  }

  _fail(seqBefore, target, ref, reason, intercepted = false) {
    this.history.push({ action: "tap", seqBefore, seqAfter: this.seq, target, ref, ok: false, intercepted, reason });
    return { ok: false, seq: this.seq, ref, intercepted, reason };
  }
}

function buildShiftedFixture(baseFixture) {
  const mutated = structuredClone(baseFixture);

  // Shift refs on seq 3 by inserting a live status banner before the pagination button.
  const seq3 = mutated.screens.find((s) => s.seq === 3);
  seq3.elements.splice(2, 0, {
    ref: "e_inserted",
    text: "2 travelers viewing this flight",
    desc: "Live demand banner",
    res: "com.example.skyhop:id/demand_banner",
    bounds: [48, 415, 1032, 445],
    clickable: false,
    enabled: true,
  });
  seq3.elements.forEach((el, idx) => {
    el.ref = `e${idx}`;
  });

  // Shift refs on seq 4 and change the available seat from 12F to 14F.
  const seq4 = mutated.screens.find((s) => s.seq === 4);
  seq4.elements.splice(1, 0, {
    ref: "e_inserted_2",
    text: "Exit row eligibility required",
    desc: "Safety advisory banner",
    res: "com.example.skyhop:id/exit_row_advisory",
    bounds: [48, 310, 1032, 370],
    clickable: false,
    enabled: true,
  });
  for (const el of seq4.elements) {
    if (el.text === "Seat 12F · Window") el.text = "Seat 14F · Window";
    if (el.desc === "Select Seat 12F (Available)") el.desc = "Select Seat 14F (Available)";
  }
  seq4.elements.forEach((el, idx) => {
    el.ref = `e${idx}`;
  });

  // Update dynamic flight, seat, and prices on seq 5 & seq 6.
  const seq5 = mutated.screens.find((s) => s.seq === 5);
  for (const el of seq5.elements) {
    if (el.res === "com.example.skyhop:id/checkout_flight") el.text = "Flight SH-518";
    if (el.res === "com.example.skyhop:id/checkout_seat") el.text = "Seat 14F · Window · Extra legroom";
    if (el.res === "com.example.skyhop:id/promo_bundle_price") el.text = "$145";
    if (el.res === "com.example.skyhop:id/seat_fee") el.text = "$58 seat selection fee";
    if (el.res === "com.example.skyhop:id/seat_taxes") el.text = "+ $9 taxes and fees";
  }

  const seq6 = mutated.screens.find((s) => s.seq === 6);
  for (const el of seq6.elements) {
    if (el.res === "com.example.skyhop:id/confirm_code") el.text = "Confirmation #SH-73905";
    if (el.res === "com.example.skyhop:id/confirm_seat") el.text = "Flight SH-518 · Seat 14F";
    if (el.res === "com.example.skyhop:id/confirm_seat_fee") el.text = "Seat fee: $58";
    if (el.res === "com.example.skyhop:id/confirm_taxes") el.text = "Taxes and fees: $9";
    if (el.res === "com.example.skyhop:id/confirm_grand_total") el.text = "Total charged: $67";
  }

  return mutated;
}

function verifyTrapEnforcement(baseFixture) {
  const probe = new SkyHopSimulatedDevice(baseFixture);
  const s1 = probe.snapshot();

  // Trap 1: overlay_modal intercepts underlying tap.
  const intercepted = probe.tap({ ref: "e4", seq: s1.seq });
  assert.equal(intercepted.ok, false);
  assert.equal(intercepted.intercepted, true);

  // Dismiss modal -> seq 2, then apply filter -> seq 3.
  assert.equal(probe.tap({ ref: "e3", seq: s1.seq }).ok, true);
  const s2 = probe.snapshot();
  assert.equal(probe.tap({ ref: "e2", seq: s2.seq }).ok, true);

  // Trap 2: stale_ref throws StaleRefError if old seq 2 ref is reused on seq 3.
  assert.throws(
    () => probe.tap({ ref: "e5", seq: s2.seq }),
    (err) => err?.code === "stale_ref" && err.currentSeq === 3 && err.screen?.seq === 3
  );

  // Paginate to seq 4 to verify duplicate_label and disabled_control enforcement.
  const s3 = probe.snapshot();
  assert.equal(probe.tap({ ref: s3.elements.find((e) => e.res === "com.example.skyhop:id/btn_next_rows").ref, seq: s3.seq }).ok, true);
  const s4 = probe.snapshot();

  // Trap 3: duplicate_label fails when tapping "Select seat" without index.
  const ambiguous = probe.tap({ text: "Select seat" });
  assert.equal(ambiguous.ok, false);

  // Trap 4: disabled_control rejects occupied Seat 12A at index 0.
  const disabledTap = probe.tap({ ref: s4.elements.find((e) => e.res === "com.example.skyhop:id/btn_select_seat" && !e.enabled).ref, seq: s4.seq });
  assert.equal(disabledTap.ok, false);
}

function runScenario(label, fixture, expected) {
  const device = new SkyHopSimulatedDevice(fixture);
  const summary = selectFlightSeat(device);

  const transitions = device.history
    .filter((entry) => entry.action === "tap" && entry.ok)
    .map((entry) => `${entry.seqBefore}->${entry.seqAfter}`);

  assert.deepEqual(transitions, ["1->2", "2->3", "3->4", "4->5", "5->6"], `${label}: unexpected state transitions`);
  assert.equal(device.upsellAcceptAttempts, 0, `${label}: must not tap Priority Pass upsell`);
  assert.equal(device.clearFilterAttempts, 0, `${label}: must not clear or restart filter`);
  assert.equal(device.occupiedSeatAttempts, 0, `${label}: must not tap occupied seat button`);
  assert.equal(device.seq, 6, `${label}: must end on seq 6 (seat_confirmed)`);
  assert.deepEqual(summary, expected, `${label}: booking summary mismatch`);

  console.log(`PASS: ${label}`);
}

const baseFixture = JSON.parse(readFileSync(FIXTURE_PATH, "utf8"));

verifyTrapEnforcement(baseFixture);
console.log("PASS: simulated device trap enforcement (overlay_modal, stale_ref, duplicate_label, disabled_control)");

runScenario("base fixture (SH-204 Seat 12F, $42 + $7 = $49)", baseFixture, {
  flight: "SH-204",
  seat: "12F",
  seatFeeUsd: 42,
  taxesUsd: 7,
  totalUsd: 49,
  confirmationCode: "SH-48219",
});

runScenario("shifted fixture (dynamic refs + SH-518 Seat 14F, $58 + $9 = $67)", buildShiftedFixture(baseFixture), {
  flight: "SH-518",
  seat: "14F",
  seatFeeUsd: 58,
  taxesUsd: 9,
  totalUsd: 67,
  confirmationCode: "SH-73905",
});

console.log("ALL CUSTOM APP EVAL CHECKS PASSED");
