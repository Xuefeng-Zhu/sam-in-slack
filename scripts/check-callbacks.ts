import { previewSession } from "../src/simulation.ts";
import { source } from "../src/sco.ts";
import assert from "node:assert/strict";
import { recorded } from "../src/callbacks.ts";
import { callbackFeed } from "../src/feed.ts";

const result = callbackFeed(process.argv[2]);
assert.equal(result.label, "IRIS callbacks");
assert.deepEqual(result.scores, recorded.scores);
console.log(
  "IRIS matches all four callback profiles, including non-responses.",
);
const session = previewSession({ ...source(), callbacks: result });
const action = await session.run("Jordan Lee", { text: "/sam followup" });
assert.match(action.title, /Golden Oven/);
assert.match(action.body!, /IRIS callbacks/);
console.log("Verified /sam followup with the IRIS scorecard.");
