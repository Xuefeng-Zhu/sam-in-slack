import assert from "node:assert/strict";
import type { Card, Input } from "../src/sam.ts";

const port = Number(process.env.PORT || 4178);
const base = "http://127.0.0.1:" + port;
const session = crypto.randomUUID();
const replay = process.argv.includes("--replay");
const jordan = "Jordan Lee",
  riley = "Riley Chen";

async function ask(
  user: string,
  input: Input,
  sessionId = session,
): Promise<Card> {
  const res = await fetch(base + "/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ session: sessionId, user, input }),
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(res.status, 200);
  const card = (await res.json()) as Card;
  assert.match(
    card.footer ?? "",
    replay ? /^SCO replay/ : /^SCO MCP/,
    card.title,
  );
  return card;
}
function click(user: string, card: Card, label: string) {
  const button = [
    ...(card.buttons ?? []),
    ...card.rows.map((row) => row.button),
  ].find((b) => b?.label === label);
  assert.ok(button, card.title + " is missing " + label);
  return ask(user, { action: button.value });
}

const brief = await ask(jordan, { text: "/sam brief" });
assert.equal(brief.progress?.ready, 117);
assert.match(brief.body!, /First today .*Call Cocoa Ridge.*50/);
const followup = await ask(jordan, { text: "/sam followup" });
assert.match(followup.title, /Backup · Golden Oven/);
assert.match(followup.rows[0].detail, /5\/16 within 30 min/);
assert.match(followup.rows[1].detail, /13\/16 within 30 min/);
if (process.env.SAM_CALLBACK_FILE)
  assert.match(followup.body!, /IRIS callbacks/);
if (process.env.SAM_SCORECARD === "delivered.json")
  assert.match(followup.body!, /IRIS callbacks via PyProd/);
const policy = await ask(jordan, { text: "+20" });
assert.equal(policy.progress?.ready, 127);
assert.match(policy.body!, /Ship-date priority/);
assert.match(policy.rows[1].title, /129 ready/);
console.log("20 packs · ship-date priority 127 · SCO Sheets 129");
const owned = await click(jordan, brief, "Claim call");
await click(jordan, owned, "Expect 50");
const log = await ask(riley, { text: "log" });
const inspection = await click(riley, log, "Claim inspection");
const hold = await click(riley, inspection, "Flag hold");
const stopped = await ask(jordan, { text: "brief" });
assert.equal(stopped.progress?.ready, 116);
assert.match(stopped.body!, /gingerbread lot on hold/);
const summary = await click(riley, hold, "Shift handoff");
assert.equal(summary.progress?.ready, 116);
assert.match(summary.rows[2].detail, /133 of 140/);
assert.match(summary.rows[1].detail, /Riley Chen/);
const chart = await click(riley, hold, "Shift dashboard");
assert.equal(chart.progress?.ready, 116);
assert.match(chart.body!, /133 of 140/);
assert.match(chart.rows[2].detail, /7 fewer/);
await click(riley, hold, "Reopen inspection");
const alerts = await ask(jordan, { text: "alerts" });
const reminder = await click(jordan, alerts, "Advance 30 min");
assert.match(reminder.rows[0].title, /reminder/);
const overdue = await click(jordan, reminder, "Advance 30 min");
assert.match(overdue.rows[0].title, /needs backup/);
const late = await click(jordan, overdue, "Shift log");
const transfer = await click(jordan, late, "Take over inspection");
const passed = await click(jordan, transfer, "Passed");
const resolved = await click(jordan, passed, "Shift dashboard");
assert.equal(resolved.progress?.ready, 117);
assert.match(resolved.body!, /140 of 140/);
const issues = await click(jordan, passed, "Review SCO issues");
assert.match(issues.body!, /3 days.*3 open/);
const review = await click(jordan, issues, "Review closure");
const receipt = await click(jordan, review, "Simulate closure");
assert.equal(receipt.title, "Closure simulated");
const after = await click(jordan, receipt, "Check humidity");
assert.match(after.body!, /3 days.*2 open/);
const control = await ask(riley, { text: "humidity" }, crypto.randomUUID());
assert.match(control.body!, /3 days.*3 open/);
assert.match(control.body!, /Unclaimed/);
const denied = await fetch(base + "/ask", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: "https://example.org",
  },
  body: "{}",
});
assert.equal(denied.status, 403);
console.log(brief.footer);
console.log(
  "Verified 117 from stock, 116 with hold, 133 with delivery and hold, 140 after clearance. Handoff, simulation isolation and origin checks passed.",
);
