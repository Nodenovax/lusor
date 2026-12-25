
function findElement(screen, predicate, label) {
  const element = screen.elements.find(predicate);

  if (!element) {
    throw new Error(`Could not find ${label} on screen: ${screen.name}`);
  }

  return element;
}

function findByText(screen, text) {
  return findElement(
    screen,
    (el) => el.text.trim().toLowerCase() === text.trim().toLowerCase(),
    text
  );
}

function findByDescription(screen, keyword) {
  return findElement(
    screen,
    (el) => el.desc.toLowerCase().includes(keyword.toLowerCase()),
    keyword
  );
}

function getTotal(screen) {
  const totalElement = screen.elements.find(
    (el) => /total/i.test(el.desc) || /^total\b/i.test(el.text)
  );

  if (!totalElement) {
    throw new Error("Could not find order total");
  }

  const match = totalElement.text.match(/\$[\d,]+(?:\.\d{2})?/);

  if (!match) {
    throw new Error("Could not parse order total");
  }

  return match[0];
}

export function solveScenario(data) {
  const screens = [...data.screens].sort((a, b) => a.seq - b.seq);

  const getScreen = (name) => {
    const screen = screens.find((item) => item.name === name);
    if (!screen) throw new Error(`Missing screen: ${name}`);
    return screen;
  };

  const actions = [];

  // 1. Dismiss the promotional overlay.
  const menuModal = getScreen("menu_modal");
  const dismiss = findByText(menuModal, "No thanks");

  if (!dismiss.clickable || !dismiss.enabled) {
    throw new Error("Promotional modal cannot be dismissed");
  }

  actions.push({
    action: "tap",
    target: "dismiss_promo",
    ref: dismiss.ref
  });

  // 2. Apply the dairy-free filter using the fresh screen reference.
  const unfiltered = getScreen("menu_unfiltered");
  const filter = findByDescription(unfiltered, "dairy-free");

  if (!filter.clickable || !filter.enabled) {
    throw new Error("Dairy-free filter is unavailable");
  }

  actions.push({
    action: "tap",
    target: "apply_filter",
    ref: filter.ref
  });

  // 3. Re-read the filtered screen and resolve the item again.
  const filtered = getScreen("menu_filtered");

  const item = findElement(
    filtered,
    (el) =>
      el.clickable &&
      el.enabled &&
      /menu item/i.test(el.desc),
    "filtered menu item"
  );

  actions.push({
    action: "tap",
    target: "select_item",
    text: item.text,
    ref: item.ref
  });

  // 4. Review the pickup order.
  const review = getScreen("pickup_order_review");

  const reviewItem = findElement(
    review,
    (el) => el.text === item.text,
    "selected item in order review"
  );

  const pickup = findElement(
    review,
    (el) => /pickup/i.test(el.text) || /pickup/i.test(el.desc),
    "pickup method"
  );

  const placeOrder = findElement(
    review,
    (el) =>
      el.clickable &&
      el.enabled &&
      /place.*order/i.test(el.text),
    "place order button"
  );

  const reviewTotal = getTotal(review);

  actions.push({
    action: "tap",
    target: "place_pickup_order",
    ref: placeOrder.ref
  });

  // 5. Read the actual confirmation details.
  const confirmation = getScreen("pickup_confirmed");

  const orderCodeElement = findElement(
    confirmation,
    (el) => /Order\s*#[A-Z0-9-]+/i.test(el.text),
    "confirmation order code"
  );

  const total = getTotal(confirmation);

  return {
    success: true,
    item: reviewItem.text,
    fulfillment: pickup.text,
    reviewTotal,
    orderCode: orderCodeElement.text.match(/Order\s*#[A-Z0-9-]+/i)[0],
    total,
    actions
  };
}
