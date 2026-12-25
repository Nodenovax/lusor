import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { solveScenario } from "./solution.mjs";

const base = JSON.parse(readFileSync(
  new URL("./screens.json", import.meta.url),
  "utf8"
));

function verify(result, expected) {
  assert.equal(result.success, true);
  assert.equal(result.item, expected.item);
  assert.equal(result.fulfillment, "Pickup");
  assert.equal(result.reviewTotal, expected.total);
  assert.equal(result.total, expected.total);
  assert.equal(result.orderCode, expected.orderCode);
  assert.ok(result.actions.length >= 4);
}

// Test 1: Original screens
const baseResult = solveScenario(base);

verify(baseResult, {
  item: "Iced Oat Latte",
  total: "$5.95",
  orderCode: "Order #QC-1042"
});

console.log("PASS: Original QuickCart scenario");

// Test 2: Mutated screens with shifted refs and changed values
const mutated = structuredClone(base);

for (const screen of mutated.screens) {
  if (["menu_filtered", "pickup_order_review", "pickup_confirmed"].includes(screen.name)) {
    screen.elements.unshift({
      ref: "e0",
      text: "Limited-time notice",
      desc: "Extra promotional banner",
      res: "android.widget.TextView",
      bounds: [10, 10, 1070, 80],
      clickable: false,
      enabled: true
    });
  }

  screen.elements.forEach((element, index) => {
    element.ref = `e${index}`;
  });
}

function replaceText(screenName, oldText, newText) {
  const screen = mutated.screens.find(item => item.name === screenName);
  const element = screen.elements.find(item => item.text === oldText);
  assert.ok(element, `Missing "${oldText}" in ${screenName}`);
  element.text = newText;
}

replaceText("menu_filtered", "Iced Oat Latte", "Vanilla Oat Cold Brew");
replaceText("pickup_order_review", "Iced Oat Latte", "Vanilla Oat Cold Brew");

for (const screen of mutated.screens) {
  for (const element of screen.elements) {
    if (element.text.includes("$5.95")) {
      element.text = element.text.replace("$5.95", "$6.75");
    }
  }
}

const confirmation = mutated.screens.find(
  screen => screen.name === "pickup_confirmed"
);

const orderCode = confirmation.elements.find(
  element => /Order\s*#QC-1042/i.test(element.text)
);

assert.ok(orderCode, "Missing original order code");
orderCode.text = "Order #QC-2088";

const mutatedResult = solveScenario(mutated);

verify(mutatedResult, {
  item: "Vanilla Oat Cold Brew",
  total: "$6.75",
  orderCode: "Order #QC-2088"
});

console.log("PASS: Mutated scenario with shifted refs and changed values");
console.log("All QuickCart tests passed.");
