import { previewSession } from "../src/simulation.ts";
import { source } from "../src/sco.ts";
import assert from "node:assert/strict";
import history from "../data/callbacks.json" with { type: "json" };
import { recorded, summarize } from "../src/callbacks.ts";
import { callbackFeed } from "../src/feed.ts";

const outage = process.argv[2] === "--outage";
const result = callbackFeed(outage ? undefined : process.argv[2]);
assert.match(result.label, /^IRIS callbacks/);
const expected = outage
  ? summarize(
      history.map((e) =>
        e.supplier === "SUP-0002" ? { ...e, replied: null } : e,
      ),
    )
  : recorded.scores;
assert.deepEqual(result.scores, expected);
const session = previewSession({ ...source(), callbacks: result });
const backup = outage ? "Harvest Hollow Nut Co." : "Golden Oven Bakery";
const run = (action: string) => session.run("Jordan Lee", { action });
const brief = () => session.run("Riley Chen", { text: "/sam brief" });
assert.match((await brief()).body!, /Call Cocoa Ridge.*50 usable/);
await run("call:claim:0");
await run("call:waiting:1");
const action = await session.run("Jordan Lee", { text: "/sam followup" });
assert.equal(action.title, "Try " + backup);
assert.match(action.body!, /Ask for 50 usable packs/);
assert.ok(action.body!.includes(result.label));
const stalled = await brief();
assert.ok(stalled.body!.includes(backup + " for 50 packs"));
assert.equal(stalled.buttons![0].value, "followup");
assert.equal(stalled.progress?.ready, 117);
await run("call:reopen:2");
await run("call:partial:3");
const partial = await brief();
assert.ok(partial.body!.includes(backup + " for 30 packs"));
assert.equal(partial.progress?.ready, 117);
assert.equal((await run("dashboard")).progress?.ready, 117);
console.log(
  result.label,
  "· 4 profiles verified · No ETA →",
  action.title,
  "· 50 requested, then 30 after a 20-pack promise · 117 ready",
);
