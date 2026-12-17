import { writeFile } from "node:fs/promises";
import { rank, recorded } from "../src/callbacks.ts";
import { replay, warehouse, remote, demo } from "../src/sco.ts";
import { callbackFeed } from "../src/feed.ts";
import assert from "node:assert/strict";

const live = process.argv.includes("--live");
const sco = warehouse(live ? remote(process.env.SCO_URL || demo) : replay());
const feed = callbackFeed();
assert.deepEqual(feed.scores, recorded.scores);
const plan = await sco.plan();
const lot = (await sco.lot()).lot;
assert.ok(lot);
const suppliers = rank(plan.calls, feed);
assert.equal(suppliers.length, 4);
const rows: (string | number)[][] = [
  [
    "Lot decision",
    "Usable packs received",
    "Orders ready",
    "Orders blocked",
    "Orders added",
    "Supplier",
    "Shipment due",
    "Packs in transit",
    "On time receipts pct",
    "Synthetic replies within 30 min",
    "Calls observed",
    "Median reply minutes",
    "Unanswered calls",
    "Shipment ID",
  ],
];
for (const hold of [false, true]) {
  const lotId = hold ? lot.id : "";
  const now = await sco.plan(0, lotId);
  for (const packs of [0, 20, 50]) {
    const after = await sco.plan(packs, lotId);
    assert.equal(after.ready + after.blocked, 140);
    for (const r of suppliers) {
      assert.ok(
        r.packs >= packs && r.median !== null && r.on_time_pct !== null,
      );
      rows.push([
        hold ? "Hold gingerbread" : "Clear gingerbread",
        packs,
        after.ready,
        after.blocked,
        after.ready - now.ready,
        r.name,
        r.due,
        r.packs,
        r.on_time_pct,
        r.within,
        r.calls,
        r.median,
        r.unanswered,
        r.shipment,
      ]);
    }
  }
}
const escape = (v: string | number) =>
  typeof v === "number" ? String(v) : '"' + v.replaceAll('"', '""') + '"';
const csv = rows.map((row) => row.map(escape).join(",")).join("\n") + "\n";
if (process.argv.includes("--stdout")) process.stdout.write(csv);
else await writeFile("bi/Followup.csv", csv);
console.error(
  rows.length - 1,
  "alternative scenarios exported from",
  live ? "SCO MCP" : "SCO replay",
);
