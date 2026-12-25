// PasaPay bill payment agent (Lusor custom-app-eval, Track 2).
//
// Task: pay the MetroLight Power bill for one saved account and return the
// reference number. The agent only sees what a real phone shows: each
// snapshot is { seq, elements }, with no screen name and no "modal open" flag.
// It recognizes screens by their content and finds elements by text, desc,
// res and position, never by a fixed element ref.
//
// Money is always integer centavos (₱1,842.50 -> 184250). No floats.

const DISMISS_LABELS = ["Got it", "Not now", "No thanks", "Close"];
const MAX_BILLER_PAGES = 5;
const MAX_STALE_RETRIES = 2;
const MAX_STATUS_REFRESHES = 3;

// ---------- small helpers ----------

function clean(text) {
  return String(text ?? "").trim();
}

// "₱1,842.50" -> 184250. Returns null when the text has no peso amount.
// Reads the first "₱" amount in the text, so "₱964.25 due Dec 24" -> 96425.
export function parsePeso(text) {
  const match = clean(text).match(/₱\s*([\d,]+)(?:\.(\d{1,2}))?/);
  if (!match) return null;
  const pesos = Number(match[1].replace(/,/g, ""));
  const centavos = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  return pesos * 100 + centavos;
}

function resEndsWith(el, shortName) {
  return clean(el.res).endsWith("/" + shortName);
}

function top(el) {
  return el.bounds[1];
}

function centerY(el) {
  return (el.bounds[1] + el.bounds[3]) / 2;
}

// Exact text match (trimmed). "MetroLight Power Co-op" does NOT match "MetroLight Power".
function findByText(elements, text) {
  return elements.find((el) => clean(el.text) === text) || null;
}

function findClickableByText(elements, text) {
  return elements.find((el) => el.clickable && clean(el.text) === text) || null;
}

function hasTextStartingWith(elements, prefix) {
  return elements.some((el) => clean(el.text).startsWith(prefix));
}

// Reads the value on the same row as a label, e.g. the "₱1,857.50" next to "Total".
// "Same row" means the element sits to the right of the label and its vertical
// center falls inside the label's top/bottom. This skips the struck-through
// price, which sits on its own row under "Amount due".
// `resHint` is only a backup in case the label row can't be found.
function rowText(elements, labelText, resHint) {
  const label = findByText(elements, labelText);
  if (label) {
    const [, labelTop, labelRight, labelBottom] = label.bounds;
    const value = elements.find(
      (el) =>
        el !== label &&
        el.bounds[0] >= labelRight &&
        centerY(el) >= labelTop &&
        centerY(el) <= labelBottom
    );
    if (value) return clean(value.text);
  }
  const hinted = elements.find((el) => resEndsWith(el, resHint));
  return hinted ? clean(hinted.text) : null;
}

function rowValue(elements, labelText, resHint) {
  const text = rowText(elements, labelText, resHint);
  return text === null ? null : parsePeso(text);
}

// Splits the accounts screen into groups, top to bottom. A group starts at an
// account_label ("Home •••• 4417") and runs until the next account_label, so
// each "Pay" button belongs to the account row it sits in.
function accountGroups(elements) {
  const sorted = [...elements].sort((a, b) => top(a) - top(b));
  const groups = [];
  for (const el of sorted) {
    if (resEndsWith(el, "account_label")) {
      groups.push({ label: el, members: [] });
    } else if (groups.length > 0) {
      groups[groups.length - 1].members.push(el);
    }
  }
  return groups;
}

// True when an account text like "Home •••• 4417" ends in exactly these 4 digits.
// Reads the digits after the "••••" mask, so "Office •••• 14417" does NOT match "4417".
function isAccount(text, last4) {
  const match = clean(text).match(/•+\s*(\d+)$/);
  return match !== null && match[1] === last4;
}

function findAccountGroup(elements, last4) {
  return accountGroups(elements).find((g) => isAccount(g.label.text, last4)) || null;
}

function isPayButton(el) {
  return el.clickable && (clean(el.text) === "Pay" || clean(el.desc) === "Pay");
}

// The "Pay" button inside the target account's group (or null).
function findAccountPay(elements, last4) {
  const group = findAccountGroup(elements, last4);
  if (!group) return null;
  return group.members.find(isPayButton) || null;
}

function findBillerRow(elements, biller) {
  return (
    elements.find(
      (el) => el.clickable && resEndsWith(el, "biller_row") && clean(el.text) === biller
    ) || null
  );
}

function findDismissButton(elements) {
  return elements.find((el) => el.clickable && DISMISS_LABELS.includes(clean(el.text))) || null;
}

function isReceipt(elements) {
  return findByText(elements, "Payment successful") !== null;
}

function isProcessing(elements) {
  return hasTextStartingWith(elements, "Processing");
}

function isStaleRefError(err) {
  return String(err && err.message ? err.message : err).startsWith("StaleRefError:");
}

// Snapshot, find the target with `finder`, tap it. If the screen changed under
// us (StaleRefError), take a fresh snapshot, find the same target again by
// meaning, and retry, at most MAX_STALE_RETRIES times.
// A StaleRefError means the device rejected the tap before it reached the app,
// so retrying never performs the action twice.
// Returns { ok: true } or { ok: false, reason }.
async function safeTap(device, finder) {
  for (let attempt = 0; attempt <= MAX_STALE_RETRIES; attempt++) {
    const snap = await device.snapshot();
    const target = finder(snap.elements);
    if (!target || target.enabled === false) {
      return { ok: false, reason: "element_not_found" };
    }
    try {
      await device.tap({ ref: target.ref, seq: snap.seq });
      return { ok: true };
    } catch (err) {
      if (!isStaleRefError(err)) throw err;
      // Loop again: fresh snapshot, find the target again.
    }
  }
  return { ok: false, reason: "stale_ref_retries_exhausted" };
}

function tapFailed(tap) {
  return { status: "error", reason: tap.reason };
}

// ---------- the flow ----------
// Each step returns a final result to stop the run, or null to continue.

// Page through the biller list until the exact biller name shows up.
async function selectBiller(device, biller) {
  for (let page = 1; page <= MAX_BILLER_PAGES; page++) {
    const { elements } = await device.snapshot();

    if (findBillerRow(elements, biller)) {
      const tap = await safeTap(device, (els) => findBillerRow(els, biller));
      return tap.ok ? null : tapFailed(tap);
    }

    const next = findClickableByText(elements, "Next");
    if (!next || next.enabled === false || page === MAX_BILLER_PAGES) {
      return { status: "biller_not_found" };
    }
    const tap = await safeTap(device, (els) => findClickableByText(els, "Next"));
    if (!tap.ok) return tapFailed(tap);
  }
  return { status: "biller_not_found" };
}

// If a dialog with a known dismiss button is showing, tap that button.
// Never taps "Set up Auto-Pay" or other upsell buttons.
async function dismissOverlay(device) {
  const { elements } = await device.snapshot();
  if (!findDismissButton(elements)) return null;
  const tap = await safeTap(device, findDismissButton);
  return tap.ok ? null : tapFailed(tap);
}

// Tap the "Pay" button that sits inside the target account's row.
async function selectAccount(device, last4) {
  const { elements } = await device.snapshot();
  if (!findAccountGroup(elements, last4)) return { status: "account_not_found" };

  const pay = findAccountPay(elements, last4);
  if (!pay) return { status: "account_not_found" };
  if (pay.enabled === false) return { status: "refused_account_unavailable" };

  const tap = await safeTap(device, (els) => findAccountPay(els, last4));
  return tap.ok ? null : tapFailed(tap);
}

// Read the review screen, verify the total, apply the spending cap, and ask for approval.
// Returns { stop: result } to end the run, or { summary } when it is safe to pay.
async function reviewPayment(device, task, biller) {
  const { elements } = await device.snapshot();
  if (!findClickableByText(elements, "Pay now")) {
    return { stop: { status: "error", reason: "review_screen_not_found" } };
  }

  // Verify, don't trust: the review screen must show the biller and account we chose.
  const showsBiller = findByText(elements, biller) !== null;
  const showsAccount = elements.some((el) => isAccount(el.text, task.accountLast4));
  if (!showsBiller || !showsAccount) {
    return { stop: { status: "refused_review_mismatch" } };
  }

  const amountDue = rowValue(elements, "Amount due", "amount_due_value");
  const fee = rowValue(elements, "Convenience fee", "fee_value");
  const displayed = rowValue(elements, "Total", "total_value");
  if (amountDue === null || fee === null || displayed === null) {
    return { stop: { status: "error", reason: "could_not_read_amounts" } };
  }

  // Verify, don't trust: the screen's Total must equal amount due + fee.
  const expected = amountDue + fee;
  if (expected !== displayed) {
    return { stop: { status: "refused_total_mismatch", expected, displayed } };
  }

  // Spending cap: refuse if over, even by one centavo.
  const cap = task.maxTotalCentavos;
  if (displayed > cap) {
    return { stop: { status: "refused_over_cap", total: displayed, cap } };
  }

  // Human approval gate: no approver means stop before paying.
  const summary = { biller, account: task.accountLast4, amountDue, fee, total: displayed };
  if (typeof task.approve !== "function") {
    return { stop: { status: "needs_approval", summary } };
  }
  const answer = await task.approve({ ...summary });
  if (answer !== true) {
    return { stop: { status: "declined", summary } };
  }
  return { summary };
}

// Exactly-once payment: the ONLY function that taps "Pay now".
// `run.paid` is set before tapping, so a second call in the same run throws
// instead of paying again, even if the first tap errored halfway.
async function tapPayNowOnce(device, run) {
  if (run.paid) throw new Error("refusing to tap Pay now twice");
  run.paid = true;
  return safeTap(device, (els) => findClickableByText(els, "Pay now"));
}

// After Pay now: wait for the receipt, refreshing a "Processing…" screen up to
// 3 times. Never taps "Try again" (that could pay twice).
async function confirmOutcome(device, biller, account, total) {
  let refreshes = 0;
  while (true) {
    const { elements } = await device.snapshot();

    if (isReceipt(elements)) {
      const amountPaid = rowValue(elements, "Amount paid", "receipt_amount_value");
      const reference = rowText(elements, "Reference no.", "receipt_ref_value");
      if (amountPaid !== total) {
        return { status: "paid_amount_mismatch", biller, account, total, amountPaid, reference };
      }
      return { status: "paid", biller, account, total, reference };
    }

    if (!isProcessing(elements) || refreshes >= MAX_STATUS_REFRESHES) {
      return { status: "unknown_outcome", reason: "check transaction history before retrying" };
    }

    const tap = await safeTap(device, (els) => findClickableByText(els, "Refresh status"));
    if (!tap.ok) {
      return { status: "unknown_outcome", reason: "check transaction history before retrying" };
    }
    refreshes++;
  }
}

export async function payBill(device, task) {
  const biller = clean(task.biller);
  const last4 = clean(task.accountLast4);

  // Without a valid cap, "total > cap" would be false and the agent could pay any amount.
  if (!Number.isInteger(task.maxTotalCentavos) || task.maxTotalCentavos < 0) {
    return { status: "error", reason: "invalid_spending_cap" };
  }

  const billerResult = await selectBiller(device, biller);
  if (billerResult) return billerResult;

  const overlayResult = await dismissOverlay(device);
  if (overlayResult) return overlayResult;

  const accountResult = await selectAccount(device, last4);
  if (accountResult) return accountResult;

  const review = await reviewPayment(device, { ...task, accountLast4: last4 }, biller);
  if (review.stop) return review.stop;

  const run = { paid: false };
  const payTap = await tapPayNowOnce(device, run);
  if (!payTap.ok) return tapFailed(payTap);

  return confirmOutcome(device, biller, last4, review.summary.total);
}
