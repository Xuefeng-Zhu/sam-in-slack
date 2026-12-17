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
const run = (action: string) => session.run("Jordan Lee", { action });
await run("call:claim:0");
await run("call:waiting:1");
const action = await session.run("Jordan Lee", { text: "/sam followup" });
assert.match(action.title, outage ? /^Try Harvest Hollow/ : /^Try Golden Oven/);
assert.ok(action.body!.includes(result.label));
assert.equal((await run("dashboard")).progress?.ready, 117);
console.log(
  result.label,
  "· 4 profiles verified · No ETA →",
  action.title,
  "· 117 ready",
);
