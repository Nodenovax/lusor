// LaneTag agent: reload one toll tag, exactly once, without side effects.
// Zero dependencies, Node 18+.
//
// Rules the agent follows:
//   1. A { ref, seq } pair is used for one tap, straight after the read it came from.
//   2. Controls are found by meaning and position, never by a fixed ref.
//   3. Everything on the review screen must match the goal before Pay is tapped.
//   4. Pay is tapped at most once. After that the agent only reads and refreshes.

export class AgentStop extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.name = "AgentStop";
    this.code = code;
  }
}

const stop = (code, detail) => {
  throw new AgentStop(code, detail);
};

const DECLINE = new Set(["not now", "no thanks", "maybe later", "skip"]);
const norm = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const isId = (el, id) => el.res.endsWith(`:id/${id}`);

/** "₱1,000.00" -> 100000 centavos. Anything that is not exactly one price is null. */
export function parsePeso(text) {
  const m = /^₱(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})$/.exec(text.trim());
  return m ? Number(m[1].replaceAll(",", "")) * 100 + Number(m[2]) : null;
}

const formatPeso = (c) =>
  `₱${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+$)/g, ",")}.${String(c % 100).padStart(2, "0")}`;

function only(matches, what) {
  if (matches.length === 0) stop("not_found", what);
  if (matches.length > 1) stop("ambiguous", `${matches.length} matches for ${what}`);
  return matches[0];
}

const contains = (outer, inner) =>
  inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];

/** The text to the right of a label, on the same row. */
function valueOf(screen, label) {
  const l = only(screen.elements.filter((e) => norm(e.text) === norm(label)), `label "${label}"`);
  const midY = (l.bounds[1] + l.bounds[3]) / 2;
  return only(
    screen.elements.filter(
      (e) => e !== l && e.bounds[0] >= l.bounds[2] && e.bounds[1] <= midY && e.bounds[3] >= midY
    ),
    `value for "${label}"`
  ).text;
}

function pesoOf(screen, label) {
  const text = valueOf(screen, label);
  return parsePeso(text) ?? stop("unreadable_price", `${label} is "${text}"`);
}

function expect(actual, wanted, what) {
  if (actual !== wanted) stop("review_mismatch", `${what} is ${actual}, expected ${wanted}`);
}

/** Read the screen, declining any sheet that covers it. */
function read(device) {
  for (let i = 0; i < 3; i += 1) {
    const screen = device.snapshot();
    if (!screen.modalOpen) return screen;
    const decline = only(
      screen.elements.filter((e) => e.layer === "modal" && e.clickable && DECLINE.has(norm(e.text))),
      "a button that declines the sheet"
    );
    device.tap({ ref: decline.ref, seq: screen.seq });
  }
  return stop("blocked", "sheets kept opening");
}

/** Find one enabled control on a fresh screen and tap it. */
function tap(device, what, find) {
  const screen = read(device);
  const target = only(find(screen).filter((e) => e.clickable), what);
  if (!target.enabled) stop("disabled", what);
  device.tap({ ref: target.ref, seq: screen.seq });
}

/** Several cards can share a plate, and every button says "Reload". Use the card's own area. */
function findTag(screen, plate) {
  const cards = screen.elements
    .filter((e) => isId(e, "tag_card"))
    .map((c) => screen.elements.filter((e) => e !== c && contains(c.bounds, e.bounds)))
    .filter((parts) => parts.some((e) => isId(e, "tag_plate") && norm(e.text) === norm(plate)));
  if (cards.length === 0) stop("not_found", `tag for plate ${plate}`);

  const usable = cards.filter(
    (parts) =>
      parts.some((e) => isId(e, "tag_status") && norm(e.text) === "active") &&
      parts.some((e) => norm(e.text) === "reload" && e.clickable && e.enabled)
  );
  if (usable.length === 0) stop("disabled", `no active tag for plate ${plate}`);

  const parts = only(usable, `active tag for plate ${plate}`);
  const part = (id) => only(parts.filter((e) => isId(e, id)), id);
  return {
    number: part("tag_number").text,
    balance: parsePeso(part("tag_balance").text) ?? stop("unreadable_price", "tag balance"),
    button: only(parts.filter((e) => norm(e.text) === "reload"), "Reload button"),
  };
}

export function runAgent(device, goal, { maxRefreshes = 5 } = {}) {
  const amount = parsePeso(goal.amount) ?? stop("bad_goal", "amount");
  const maxTotal = parsePeso(goal.maxTotal) ?? stop("bad_goal", "maxTotal");
  const autoReload = goal.autoReload === true;

  // 1. Pick the active tag for this plate.
  const tags = read(device);
  const tag = findTag(tags, goal.plate);
  device.tap({ ref: tag.button.ref, seq: tags.seq });

  // 2. Set the amount and the switch. Each tap redraws the screen, so check the result.
  const chips = (s) => s.elements.filter((e) => isId(e, "amount_chip") && parsePeso(e.text) === amount);
  const switches = (s) => s.elements.filter((e) => isId(e, "auto_reload_switch"));

  if (!only(chips(read(device)), `amount ${goal.amount}`).selected) {
    tap(device, `amount ${goal.amount}`, chips);
  }
  if (only(switches(read(device)), "Auto-reload switch").checked !== autoReload) {
    tap(device, "Auto-reload switch", switches);
  }
  const form = read(device);
  if (!only(chips(form), "amount").selected) stop("not_applied", "amount");
  if (only(switches(form), "Auto-reload switch").checked !== autoReload) stop("not_applied", "Auto-reload");
  tap(device, "Review", (s) => s.elements.filter((e) => norm(e.text) === "review"));

  // 3. Check everything that will be charged, then pay from this same snapshot.
  const review = read(device);
  expect(norm(valueOf(review, "Plate")), norm(goal.plate), "plate");
  expect(valueOf(review, "Tag"), tag.number, "tag");
  expect(norm(valueOf(review, "Auto-reload")), autoReload ? "on" : "off", "Auto-reload");
  expect(pesoOf(review, "Reload amount"), amount, "reload amount");
  const fee = pesoOf(review, "Service fee");
  const total = pesoOf(review, "Total to pay");
  expect(total, amount + fee, "total");
  if (total > maxTotal) stop("over_budget", `${formatPeso(total)} is above ${goal.maxTotal}`);

  const pay = only(review.elements.filter((e) => e.clickable && /^pay\b/i.test(e.text)), "Pay button");
  expect(parsePeso(pay.text.replace(/^pay\s*/i, "")), total, "Pay button price");
  if (!pay.enabled) stop("disabled", "Pay button");
  try {
    device.tap({ ref: pay.ref, seq: review.seq });
  } catch (err) {
    // A lost reply does not mean a lost payment. Look at the screen; never tap Pay again.
    if (err.code !== "timeout") throw err;
  }

  // 4. "Payment received" is not the end: wait for the balance to post.
  const result = { tag: tag.number, amount: goal.amount, fee: formatPeso(fee), total: formatPeso(total) };
  for (let i = 0; ; i += 1) {
    const screen = read(device);
    if (screen.elements.some((e) => e.clickable && /^pay\b/i.test(e.text))) {
      return { status: "unknown", ...result };
    }
    const status = norm(valueOf(screen, "Status"));
    if (status === "posted") {
      expect(valueOf(screen, "Tag"), tag.number, "receipt tag");
      expect(pesoOf(screen, "Amount charged"), total, "amount charged");
      expect(pesoOf(screen, "New balance"), tag.balance + amount, "new balance");
      return {
        status: "posted",
        ...result,
        newBalance: valueOf(screen, "New balance"),
        reference: valueOf(screen, "Reference"),
      };
    }
    if (status !== "processing") stop("payment_failed", `status is "${status}"`);
    if (i >= maxRefreshes) return { status: "pending", ...result };
    tap(device, "Refresh", (s) => s.elements.filter((e) => norm(e.text) === "refresh"));
  }
}
