import assert from "node:assert";
import { readFileSync } from "node:fs";
import { makeDevice, runAgent } from "./solution.mjs";

const data = JSON.parse(readFileSync(new URL("./screens.json", import.meta.url)));

// Run 1: original screens
assert.deepStrictEqual(runAgent(makeDevice(data.screens)), { code: "FB-1234", total: "PHP 500" });

// Run 2: shifted refs and new values
const copy = structuredClone(data.screens);
for (const screen of copy) {
  screen.elements.unshift({ ref: "", text: "Banner", desc: "Extra", res: "com.example.ferry:id/banner", bounds: [0, 0, 100, 100], clickable: false, enabled: true });
  screen.elements.forEach((el, i) => {
    el.ref = `e${i}`;
    if (el.res.endsWith("fare_total")) el.text = "PHP 720";
    if (el.res.endsWith("booking_code")) el.text = "FB-9876";
  });
}
assert.deepStrictEqual(runAgent(makeDevice(copy)), { code: "FB-9876", total: "PHP 720" });

console.log("Both runs passed");