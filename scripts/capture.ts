import { writeFileSync } from "node:fs";
import { warehouse, remote, friday, demo } from "../src/sco.ts";
const records: Record<string, unknown> = {};
const sco = warehouse(remote(demo), records);
const pick = await sco.lot();
if (!pick.lot) throw Error("No Monday lot");
await Promise.all([sco.suppliers(), sco.weather(), sco.lot("PART004", friday)]);
for (const n of [0, 5, 6, 20, 50, 63]) {
  await Promise.all([sco.plan(n), sco.plan(n, pick.lot.id)]);
}
for (let n = 1; n <= 10; n++) {
  if (n === 4) continue;
  const sku = "PART" + String(n).padStart(3, "0");
  await Promise.all([sco.lot(sku), sco.lot(sku, friday)]);
}
writeFileSync("data/snapshot.json", JSON.stringify(records, null, 2) + "\n");
console.log("Recorded", Object.keys(records).length, "SCO results");
