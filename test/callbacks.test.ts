import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fromIRIS, recorded, summarize } from "../src/callbacks.ts";
import { previewSession } from "../src/simulation.ts";
import { warehouse, replay } from "../src/sco.ts";
import history from "../data/callbacks.json" with { type: "json" };

test("replay both PyProd scorecard inputs through the shift brief and follow-up", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sam-scores-"));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const outage of [false, true]) {
    const events = history.map((row) =>
      outage && row.supplier === "SUP-0002" ? { ...row, replied: null } : row,
    );
    const file = join(dir, outage ? "delivered-outage.json" : "delivered.json");
    writeFileSync(file, JSON.stringify(summarize(events)));
    const output = execFileSync(
      process.execPath,
      ["scripts/check-callbacks.ts", ...(outage ? ["--outage"] : [])],
      { encoding: "utf8", env: { SAM_CALLBACK_FILE: file } },
    );
    assert.match(output, /IRIS callbacks via PyProd/);
    assert.match(output, outage ? /Try Harvest Hollow/ : /Try Golden Oven/);
  }
});

test("synthetic records count no reply as a miss and include exactly half an hour", () => {
  assert.equal(history.length, 64);
  const e = history[0];
  const events = [0, 30, 31, null].map((delay, i) => ({
    ...e,
    shipment: String(i),
    requested: "2026-11-20T09:00:00",
    replied:
      delay === null
        ? null
        : "2026-11-20T09:" + String(delay).padStart(2, "0") + ":00",
  }));
  assert.deepEqual(summarize(events), [
    { name: e.name, calls: 4, within: 2, median: 30, unanswered: 1 },
  ]);
  assert.throws(() => summarize([e, e]));
  assert.throws(() =>
    fromIRIS(JSON.stringify([{ ...recorded.scores[0], within: 16 }])),
  );
  assert.throws(() =>
    fromIRIS(JSON.stringify([...recorded.scores, recorded.scores[0]])),
  );
});
test("follow-up responds to elapsed time, holds, a partial promise and full coverage", async () => {
  const demo = previewSession({ sco: warehouse(replay()), mode: "SCO replay" });
  const act = (action: string) => demo.run("Jordan Lee", { action });
  const view = () => demo.run("Jordan Lee", { text: "/sam followup" });
  const first = await view();
  assert.match(first.title, /Backup · Golden Oven/);
  assert.match(first.rows[0].detail, /5\/16 within 30 min/);
  assert.match(first.rows[1].detail, /13\/16 within 30 min/);
  await act("call:claim:0");
  await act("preview-forward");
  assert.match((await view()).title, /Try Golden/);
  await act("call:partial:1");
  assert.match((await view()).body!, /30 usable packs/);
  await act("call:reopen:2");
  await act("call:waiting:3");
  assert.match((await view()).body!, /50 usable packs/);
  await act("inspection:claim:0");
  await act("inspection:hold:1");
  await act("call:reopen:4");
  await act("call:full:5");
  const covered = await view();
  assert.match(covered.title, /Verify/);
  assert.match(covered.body!, /hold still applies/);
  assert.equal((await act("dashboard")).progress?.ready, 116);
});
test("an imported scorecard can change the recommendation without changing stock", async () => {
  const scores = recorded.scores.map((s) =>
    s.name.startsWith("Golden") ? { ...s, within: 1 } : s,
  );
  const demo = previewSession({
    sco: warehouse(replay()),
    mode: "SCO MCP",
    callbacks: fromIRIS(JSON.stringify(scores)),
  });
  const card = await demo.run("Riley Chen", { text: "callbacks" });
  assert.match(card.title, /Harvest Hollow/);
  assert.match(card.body!, /IRIS callbacks/);
});
