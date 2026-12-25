import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { completeSubstitutionOrder } from "./solution.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(HERE, "screens.json");

class StaleRefError extends Error {
  constructor({ ref, expectedSeq, currentSeq, screen, reason }) {
    const detail =
      reason ??
      (expectedSeq !== null && expectedSeq !== currentSeq
        ? `snapshot ref "${ref}" belongs to snapshot seq ${expectedSeq}, but current snapshot seq is ${currentSeq}`
        : `snapshot ref "${ref}" is not valid on current snapshot seq ${currentSeq}`);
    super(`StaleRefError: ${detail}; re-resolve against err.screen and retry`);
    this.name = "StaleRefError";
    this.code = "stale_ref";
    this.ref = ref;
    this.expectedSeq = expectedSeq;
    this.currentSeq = currentSeq;
    this.screen = screen;
  }
}

function ownerTitleForButton(screen, button) {
  const titles = screen.elements
    .filter((el) => el.res === "com.example.freshbasket:id/sub_title")
    .sort((a, b) => a.bounds[1] - b.bounds[1]);
  const btnMidY = (button.bounds[1] + button.bounds[3]) / 2;
  for (let i = 0; i < titles.length; i += 1) {
    const titleTop = titles[i].bounds[1];
    const nextTop = i + 1 < titles.length ? titles[i + 1].bounds[1] : Number.POSITIVE_INFINITY;
    if (btnMidY >= titleTop - 40 && btnMidY < nextTop && btnMidY - titleTop < 220) {
      return titles[i].text;
    }
  }
  return null;
}

class SimulatedDevice {
  constructor(fixture, expectedTargetTitle) {
    this._fixture = structuredClone(fixture);
    this._expectedTargetTitle = expectedTargetTitle;
    this._screensBySeq = new Map(this._fixture.screens.map((s) => [s.seq, s]));
    this.seq = 1;
    this._lastReadSeq = null;
    this._snapshotValid = false;
    this.history = [];
    this.staleErrorCount = 0;
    this.interceptedCount = 0;
    this.upsellAttempts = 0;
    this.clearFilterAttempts = 0;
    this.outOfStockAttempts = 0;
    this.wrongItemAttempts = 0;
  }

  _currentRawScreen() {
    const raw = this._screensBySeq.get(this.seq);
    if (!raw) {
      throw new Error(`Missing screen for seq ${this.seq}`);
    }
    return raw;
  }

  _cloneCurrentScreen() {
    const raw = this._currentRawScreen();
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
    const screen = this._cloneCurrentScreen();
    this._lastReadSeq = this.seq;
    this._snapshotValid = true;
    this.history.push({ action: "snapshot", seqBefore: this.seq, seqAfter: this.seq, ok: true });
    return screen;
  }

  tap(target) {
    if (!target || typeof target !== "object" || Array.isArray(target)) {
      throw new TypeError("tap(target) requires a target object");
    }

    const seqBefore = this.seq;
    const raw = this._currentRawScreen();
    let el = null;

    if (target.ref !== undefined) {
      if (target.index !== undefined) {
        throw new TypeError("snapshot ref targets do not support index");
      }
      const expectedSeq = target.seq ?? this._lastReadSeq;
      const seqMismatch =
        (target.seq !== undefined && target.seq !== this.seq) ||
        !this._snapshotValid ||
        this._lastReadSeq !== this.seq;

      if (seqMismatch) {
        const fresh = this._cloneCurrentScreen();
        this._lastReadSeq = this.seq;
        this._snapshotValid = true;
        this.staleErrorCount += 1;
        this.history.push({
          action: "tap",
          seqBefore,
          seqAfter: this.seq,
          target: structuredClone(target),
          ok: false,
          error: "stale_ref",
        });
        throw new StaleRefError({
          ref: target.ref,
          expectedSeq,
          currentSeq: this.seq,
          screen: fresh,
        });
      }

      el = raw.elements.find((item) => item.ref === target.ref) ?? null;
      if (!el) {
        const fresh = this._cloneCurrentScreen();
        this._lastReadSeq = this.seq;
        this._snapshotValid = true;
        this.staleErrorCount += 1;
        throw new StaleRefError({
          ref: target.ref,
          expectedSeq,
          currentSeq: this.seq,
          screen: fresh,
          reason: `snapshot ref "${target.ref}" does not exist on snapshot seq ${this.seq}`,
        });
      }
    } else {
      const hasSelector =
        target.text !== undefined || target.desc !== undefined || target.res !== undefined;
      if (!hasSelector) {
        throw new TypeError("tap(target) requires { ref, seq? } or a selector");
      }
      const matches = raw.elements.filter((item) => {
        if (target.text !== undefined && item.text !== target.text) return false;
        if (target.desc !== undefined && item.desc !== target.desc) return false;
        if (target.res !== undefined && item.res !== target.res) return false;
        return true;
      });
      if (matches.length === 0) {
        return this._failTap(seqBefore, target, null, "No element matched selector");
      }
      if (matches.length > 1 && target.index === undefined) {
        return this._failTap(
          seqBefore,
          target,
          null,
          `Ambiguous selector matched ${matches.length} elements; pass index or a specific ref`
        );
      }
      const idx = target.index ?? 0;
      if (!Number.isInteger(idx) || idx < 0 || idx >= matches.length) {
        return this._failTap(seqBefore, target, null, `Selector index ${idx} is out of range`);
      }
      el = matches[idx];
    }

    if (raw.modalOpen) {
      if (el.res === "com.example.freshbasket:id/upsell_dismiss") {
        return this._advance(seqBefore, 2, target, el.ref);
      }
      if (el.res === "com.example.freshbasket:id/upsell_accept") {
        this.upsellAttempts += 1;
        this.interceptedCount += 1;
        return this._failTap(
          seqBefore,
          target,
          el.ref,
          'Tapped "Start free trial" upsell instead of dismissing with "Maybe later"',
          true
        );
      }
      this.interceptedCount += 1;
      return this._failTap(
        seqBefore,
        target,
        el.ref,
        'Upsell modal intercepted tap; dismiss it with "Maybe later"',
        true
      );
    }

    if (!el.enabled) {
      if (el.res === "com.example.freshbasket:id/btn_select_sub") {
        this.outOfStockAttempts += 1;
      }
      return this._failTap(
        seqBefore,
        target,
        el.ref,
        `Element "${el.text}" (${el.ref}) is disabled (${el.desc})`
      );
    }

    if (!el.clickable) {
      return this._failTap(seqBefore, target, el.ref, `Element "${el.text}" is not clickable`);
    }

    if (this.seq === 2) {
      if (el.res === "com.example.freshbasket:id/chip_organic") {
        return this._advance(seqBefore, 3, target, el.ref);
      }
      return this._failTap(seqBefore, target, el.ref, 'Apply the "Organic" filter first');
    }

    if (this.seq === 3) {
      if (el.res === "com.example.freshbasket:id/btn_next_page") {
        return this._advance(seqBefore, 4, target, el.ref);
      }
      if (
        el.res === "com.example.freshbasket:id/chip_clear_filters" ||
        el.res === "com.example.freshbasket:id/chip_organic"
      ) {
        this.clearFilterAttempts += 1;
        return this._failTap(seqBefore, target, el.ref, "Do not clear or reset the active filter");
      }
      return this._failTap(seqBefore, target, el.ref, 'Paginate with "Show more matches"');
    }

    if (this.seq === 4) {
      if (
        el.res === "com.example.freshbasket:id/chip_clear_filters" ||
        el.res === "com.example.freshbasket:id/chip_organic"
      ) {
        this.clearFilterAttempts += 1;
        return this._failTap(seqBefore, target, el.ref, "Do not clear or reset the active filter");
      }
      if (el.res === "com.example.freshbasket:id/btn_select_sub") {
        const ownerTitle = ownerTitleForButton(raw, el);
        if (ownerTitle === this._expectedTargetTitle) {
          return this._advance(seqBefore, 5, target, el.ref);
        }
        this.wrongItemAttempts += 1;
        return this._failTap(
          seqBefore,
          target,
          el.ref,
          `Selected wrong substitute "${ownerTitle}"; expected "${this._expectedTargetTitle}"`
        );
      }
      return this._failTap(seqBefore, target, el.ref, "Select an in-stock substitute");
    }

    if (this.seq === 5) {
      if (el.res === "com.example.freshbasket:id/btn_place_order") {
        return this._advance(seqBefore, 6, target, el.ref);
      }
      return this._failTap(seqBefore, target, el.ref, 'Tap "Place order" to finish');
    }

    return this._failTap(seqBefore, target, el.ref, "Order is already confirmed on seq 6");
  }

  _advance(seqBefore, nextSeq, target, resolvedRef) {
    this.seq = nextSeq;
    this._snapshotValid = false;
    this.history.push({
      action: "tap",
      seqBefore,
      seqAfter: nextSeq,
      target: structuredClone(target),
      resolvedRef,
      ok: true,
    });
    return { ok: true, seq: nextSeq, ref: resolvedRef };
  }

  _failTap(seqBefore, target, resolvedRef, reason, intercepted = false) {
    this.history.push({
      action: "tap",
      seqBefore,
      seqAfter: this.seq,
      target: structuredClone(target),
      resolvedRef,
      ok: false,
      intercepted,
      reason,
    });
    return { ok: false, seq: this.seq, ref: resolvedRef, intercepted, reason };
  }
}

function renumberRefs(screen) {
  screen.elements.forEach((el, idx) => {
    el.ref = `e${idx}`;
  });
}

function buildShiftedFixture(baseFixture) {
  const fixture = structuredClone(baseFixture);

  const insertBanner = (seq, text, idSuffix, yTop) => {
    const screen = fixture.screens.find((s) => s.seq === seq);
    screen.elements.splice(1, 0, {
      ref: "e_banner",
      text,
      desc: "Dynamic promotional banner",
      res: `com.example.freshbasket:id/banner_${idSuffix}`,
      bounds: [48, yTop, 1032, yTop + 40],
      clickable: false,
      enabled: true,
    });
    renumberRefs(screen);
  };

  insertBanner(2, "Same-day window available", "window", 295);
  insertBanner(3, "Member rewards applied", "rewards", 220);
  insertBanner(4, "Prices verified 1 min ago", "verified", 220);
  insertBanner(5, "Free insulated bag included", "bag", 235);

  const seq4 = fixture.screens.find((s) => s.seq === 4);
  const header = seq4.elements.filter((el) => el.bounds[1] < 600);
  const rows = [
    [
      {
        text: "Organic Barista Oat Milk, 64 oz",
        desc: "Substitute option 1",
        res: "com.example.freshbasket:id/sub_title",
        bounds: [48, 630, 680, 700],
        clickable: false,
        enabled: true,
      },
      {
        text: "In stock",
        desc: "Substitute option 1 status",
        res: "com.example.freshbasket:id/sub_status",
        bounds: [48, 710, 420, 760],
        clickable: false,
        enabled: true,
      },
      {
        text: "$5.99",
        desc: "Substitute option 1 price",
        res: "com.example.freshbasket:id/sub_price",
        bounds: [48, 765, 260, 815],
        clickable: false,
        enabled: true,
      },
      {
        text: "Select",
        desc: "Select Organic Barista Oat Milk, 64 oz (Available)",
        res: "com.example.freshbasket:id/btn_select_sub",
        bounds: [740, 670, 1032, 770],
        clickable: true,
        enabled: true,
      },
    ],
    [
      {
        text: "Organic Cashew Milk, 64 oz",
        desc: "Substitute option 2",
        res: "com.example.freshbasket:id/sub_title",
        bounds: [48, 870, 680, 940],
        clickable: false,
        enabled: true,
      },
      {
        text: "In stock",
        desc: "Substitute option 2 status",
        res: "com.example.freshbasket:id/sub_status",
        bounds: [48, 950, 420, 1000],
        clickable: false,
        enabled: true,
      },
      {
        text: "$6.29",
        desc: "Substitute option 2 price",
        res: "com.example.freshbasket:id/sub_price",
        bounds: [48, 1005, 260, 1055],
        clickable: false,
        enabled: true,
      },
      {
        text: "Select",
        desc: "Select Organic Cashew Milk, 64 oz (Available)",
        res: "com.example.freshbasket:id/btn_select_sub",
        bounds: [740, 910, 1032, 1010],
        clickable: true,
        enabled: true,
      },
    ],
    [
      {
        text: "Organic Coconut Milk, 64 oz",
        desc: "Substitute option 3",
        res: "com.example.freshbasket:id/sub_title",
        bounds: [48, 1110, 680, 1180],
        clickable: false,
        enabled: true,
      },
      {
        text: "Out of stock",
        desc: "Substitute option 3 status",
        res: "com.example.freshbasket:id/sub_status",
        bounds: [48, 1190, 420, 1240],
        clickable: false,
        enabled: true,
      },
      {
        text: "$5.29",
        desc: "Substitute option 3 price",
        res: "com.example.freshbasket:id/sub_price",
        bounds: [48, 1245, 260, 1295],
        clickable: false,
        enabled: true,
      },
      {
        text: "Select",
        desc: "Select Organic Coconut Milk, 64 oz (Out of stock)",
        res: "com.example.freshbasket:id/btn_select_sub",
        bounds: [740, 1150, 1032, 1250],
        clickable: true,
        enabled: false,
      },
    ],
  ];
  seq4.elements = [...header, ...rows.flat()];
  renumberRefs(seq4);

  const seq5 = fixture.screens.find((s) => s.seq === 5);
  for (const el of seq5.elements) {
    if (el.res === "com.example.freshbasket:id/checkout_store") el.text = "Harbor Grocers";
    if (el.res === "com.example.freshbasket:id/checkout_substitute") {
      el.text = "Substitute: Organic Barista Oat Milk, 64 oz";
    }
    if (el.res === "com.example.freshbasket:id/promo_savings") {
      el.text = "Save $15.00 with FreshBasket Pass";
    }
    if (el.res === "com.example.freshbasket:id/strike_subtotal") el.text = "$64.00";
    if (el.res === "com.example.freshbasket:id/unit_rate") el.text = "$3.10/unit";
    if (el.res === "com.example.freshbasket:id/cart_subtotal") el.text = "Items subtotal: $56.25";
    if (el.res === "com.example.freshbasket:id/delivery_fee") el.text = "Delivery fee: $3.99";
    if (el.res === "com.example.freshbasket:id/service_fee_tax") {
      el.text = "Service fee & tax: $4.76";
    }
  }

  const seq6 = fixture.screens.find((s) => s.seq === 6);
  for (const el of seq6.elements) {
    if (el.res === "com.example.freshbasket:id/confirm_code") el.text = "Order #FB-90428";
    if (el.res === "com.example.freshbasket:id/confirm_store") el.text = "Harbor Grocers";
    if (el.res === "com.example.freshbasket:id/confirm_substitute") {
      el.text = "Substitute: Organic Barista Oat Milk, 64 oz";
    }
    if (el.res === "com.example.freshbasket:id/confirm_subtotal") el.text = "Items: $56.25";
    if (el.res === "com.example.freshbasket:id/confirm_delivery_fee") el.text = "Delivery: $3.99";
    if (el.res === "com.example.freshbasket:id/confirm_fees_tax") el.text = "Fees & tax: $4.76";
    if (el.res === "com.example.freshbasket:id/confirm_grand_total") {
      el.text = "Total charged: $65.00";
    }
  }

  return fixture;
}

function testTrapEnforcement(baseFixture) {
  const device = new SimulatedDevice(baseFixture, "Organic Unsweetened Oat Milk, 64 oz");
  const s1 = device.snapshot();

  const intercepted = device.tap({ ref: "e5", seq: s1.seq });
  assert.equal(intercepted.ok, false);
  assert.equal(intercepted.intercepted, true);

  const upsell = device.tap({ ref: "e2", seq: s1.seq });
  assert.equal(upsell.ok, false);
  assert.equal(device.upsellAttempts, 1);

  assert.equal(device.tap({ ref: "e3", seq: s1.seq }).ok, true);
  const s2 = device.snapshot();
  assert.equal(device.tap({ ref: "e3", seq: s2.seq }).ok, true);

  assert.throws(
    () => device.tap({ ref: "e3", seq: s2.seq }),
    (err) => err instanceof StaleRefError && err.code === "stale_ref" && err.screen?.seq === 3
  );
  assert.equal(device.staleErrorCount, 1);

  const ambiguous = device.tap({ text: "Select" });
  assert.equal(ambiguous.ok, false);
  assert.match(ambiguous.reason, /Ambiguous selector/);

  const disabled = device.tap({ text: "Select", index: 0 });
  assert.equal(disabled.ok, false);
  assert.equal(device.outOfStockAttempts, 1);

  assert.equal(device.tap({ res: "com.example.freshbasket:id/btn_next_page" }).ok, true);
  device.snapshot();

  const wrongItem = device.tap({ text: "Select", index: 1 });
  assert.equal(wrongItem.ok, false);
  assert.equal(device.wrongItemAttempts, 1);

  console.log("PASS: simulator trap enforcement (modal, stale_ref, duplicate_label, disabled, wrong item)");
}

function runScenario(label, fixture, expected) {
  const device = new SimulatedDevice(fixture, expected.substitute);
  const result = completeSubstitutionOrder(device);

  const transitions = device.history
    .filter((entry) => entry.action === "tap" && entry.ok)
    .map((entry) => `${entry.seqBefore}->${entry.seqAfter}`);

  assert.deepEqual(transitions, ["1->2", "2->3", "3->4", "4->5", "5->6"]);
  assert.equal(device.seq, 6);
  assert.equal(device.upsellAttempts, 0);
  assert.equal(device.interceptedCount, 0);
  assert.equal(device.clearFilterAttempts, 0);
  assert.equal(device.outOfStockAttempts, 0);
  assert.equal(device.wrongItemAttempts, 0);
  assert.deepEqual(result, expected);

  console.log(`PASS: ${label}`);
}

const baseFixture = JSON.parse(readFileSync(FIXTURE_PATH, "utf8"));
testTrapEnforcement(baseFixture);

runScenario("base fixture (Cedar Market $42.50 + $4.99 + $3.51 = $51.00)", baseFixture, {
  store: "Cedar Market",
  substitute: "Organic Unsweetened Oat Milk, 64 oz",
  subtotalUsd: 42.5,
  deliveryFeeUsd: 4.99,
  feesAndTaxUsd: 3.51,
  totalUsd: 51,
  confirmationCode: "FB-73914",
});

runScenario(
  "shifted + reordered fixture (Harbor Grocers $56.25 + $3.99 + $4.76 = $65.00)",
  buildShiftedFixture(baseFixture),
  {
    store: "Harbor Grocers",
    substitute: "Organic Barista Oat Milk, 64 oz",
    subtotalUsd: 56.25,
    deliveryFeeUsd: 3.99,
    feesAndTaxUsd: 4.76,
    totalUsd: 65,
    confirmationCode: "FB-90428",
  }
);

console.log("ALL CHECKS PASSED");
