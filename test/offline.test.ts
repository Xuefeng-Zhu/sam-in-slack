import test from "node:test";
import assert from "node:assert/strict";
import { answer, startExample } from "../web/offline.ts";

test("simulated cases recalculate the backup and preserve the user's shift", async () => {
  const owner = "Jordan Lee";
  await answer("kept", owner, { action: "call:claim:0" });
  await answer("kept", owner, { action: "call:partial:1" });
  for (const [name, supplier, qty] of [
    ["normal", "Golden Oven Bakery", 50],
    ["silent", "Harvest Hollow Nut Co.", 50],
    ["partial", "Golden Oven Bakery", 30],
  ] as const) {
    const trial = await startExample(name);
    const result = await trial.run(owner, { text: "Follow-up" });
    assert.equal(result.title, "Try " + supplier);
    assert.ok(result.body?.includes("Ask for " + qty + " usable packs"));
    const brief = await trial.run("Riley Chen", { text: "Monday brief" });
    assert.ok(brief.body?.includes(supplier));
    assert.equal(brief.progress?.ready, 117);
  }
  const held = await startExample("hold");
  const card = await held.run(owner, { text: "Shift dashboard" });
  assert.equal(card.progress?.ready, 116);
  assert.match(card.body!, /133 of 140/);
  assert.match((await held.run(owner, { text: "brief" })).body!, /on hold/);
  assert.match(
    (await answer("kept", owner, { text: "Follow-up" })).body!,
    /30 usable packs/,
  );
});

test("the standalone replay shares handoffs between roles and resets the entire shift", async () => {
  const jordan = "Jordan Lee",
    riley = "Riley Chen";
  const act = (user: string, action: string) =>
    answer("first", user, { action });
  const start = await act(jordan, "dashboard");
  await act(jordan, "call:claim:0");
  await act(jordan, "call:full:1");
  await act(riley, "inspection:claim:0");
  await act(riley, "inspection:hold:1");
  await act(riley, "preview-forward");
  const held = await act(jordan, "dashboard");
  assert.equal(held.progress?.ready, 116);
  assert.match(held.body!, /133 of 140/);
  assert.match(held.rows[3].detail, /Riley/);
  assert.ok(held.previewAt - start.previewAt >= 30 * 60000);
  const fresh = await answer("reset", jordan, { text: "Shift dashboard" });
  assert.equal(fresh.progress?.ready, 117);
  assert.match(fresh.body!, /No inbound packs counted/);
  assert.match(fresh.rows[3].detail, /Unclaimed/);
  assert.ok(fresh.previewAt < held.previewAt);
});

test("handoff drill transfers only the overdue work and preserves the original shift", async () => {
  const jordan = "Jordan Lee",
    riley = "Riley Chen";
  await answer("handoff", jordan, { action: "call:claim:0" });
  const drill = await startExample("handoff");
  const ask = (action: string) => drill.run(riley, { action });
  const first = await ask("handoff");
  assert.match(first.body!, /Take over the overdue inspection/);
  assert.match(first.rows[0].detail, /No ETA.*Jordan.*50 packs still/);
  assert.match(first.rows[1].detail, /overdue/);
  const claim = first.rows[1].button!.value;
  assert.equal(claim, "inspection:takeover:1");
  await ask(claim);
  assert.match((await ask(claim)).body!, /No change/);
  await ask("inspection:clear:2");
  const final = await ask("Shift handoff");
  assert.match(final.rows[1].detail, /passed.*Riley/);
  assert.match(final.body!, /Golden Oven/);
  const orig = await answer("handoff", jordan, { text: "handoff" });
  assert.match(orig.rows[0].detail, /Claimed.*Jordan/);
  assert.match(orig.rows[1].detail, /Unclaimed/);
});
