import assert from "node:assert/strict";
import { demo, remote, warehouse, friday } from "../src/sco.ts";
const sco = warehouse(remote(process.env.SCO_URL || demo));
const [plan, today, lot, weather, suppliers, extra] = await Promise.all([
  sco.plan(),
  sco.lot("PART004", friday),
  sco.lot(),
  sco.weather(),
  sco.suppliers(),
  sco.plan(20),
]);
assert.equal(plan.calls[0].name, "Cocoa Ridge Chocolatiers");
assert.equal(plan.ready, 117);
assert.equal(extra.additional_ready, 10);
assert.equal(today.lot?.quantity, 93);
assert.equal(lot.lot?.quantity, 50);
assert.equal(lot.excluded_through, today.lot?.expiry);
assert.equal(weather.peak.humidity, 89);
assert.equal(weather.high.length, 3);
assert.equal(suppliers[0].percent, 55.6);
const combined = await sco.plan(50, lot.lot.id);
assert.equal(combined.ready, 133);
assert.equal(combined.ready_without_hold, 140);
console.log(
  "Verified all five tools. Monday starts at",
  plan.ready,
  "ready. With 50 packs and a hold:",
  combined.ready,
  "ready.",
);
