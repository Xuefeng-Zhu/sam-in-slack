import test from "node:test";
import assert from "node:assert/strict";
import { answer } from "../web/offline.ts";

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
