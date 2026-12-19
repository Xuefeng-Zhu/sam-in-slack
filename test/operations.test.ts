import assert from "node:assert/strict";
import { test } from "node:test";
import { notificationTarget, notifier, overdue } from "../src/alerts.ts";
import { announcement } from "../src/bolt.ts";
import { inspectionTarget, type InspectionTarget } from "../src/inspection.ts";
import { assistant, type Card } from "../src/sam.ts";
import { demo, friday, replay, site, warehouse } from "../src/sco.ts";
import { ShiftLog } from "../src/sqlite.ts";
import { previewSession } from "../src/simulation.ts";

const scope = "T001/C001",
  owner = { scope, user: "U001" },
  other = { scope, user: "U002" };
const data = { sco: warehouse(replay()), mode: "test" };
const schedule = notificationTarget({ SAM_NOTIFY_SCOPE: scope })!;
const eight = Date.parse("2026-12-14T13:00:00Z");
const env = {
  SAM_WRITE_SCOPE: scope,
  SAM_INSPECTORS: "U001,U002",
  SCO_PASSWORD: "test",
  SCO_URL: "http://127.0.0.1:52773/rush/mcp",
};
const minute = 60000;

test("no scheduler or writer by default, strict channel, timezone and local-only write configuration", () => {
  assert.equal(notificationTarget({}), undefined);
  assert.equal(inspectionTarget({}), undefined);
  assert.throws(() => notificationTarget({ SAM_NOTIFY_SCOPE: "general" }));
  assert.throws(() =>
    notificationTarget({ SAM_NOTIFY_SCOPE: scope, SAM_BRIEF_TIME: "24:00" }),
  );
  for (const SCO_URL of [
    demo,
    "http://localhost.evil.test/rush/mcp",
    "https://localhost/other",
    "https://127.0.0.1:99/rush/mcp?query=1",
  ])
    assert.throws(() => inspectionTarget({ ...env, SCO_URL }));
  assert.throws(() => inspectionTarget({ ...env, SAM_INSPECTORS: "" }));
  assert.equal(schedule.due(eight - 1), null);
  assert.equal(schedule.due(eight), "2026-12-14");
  assert.equal(schedule.due(eight + 60 * minute), null);
  assert.equal(schedule.due(Date.parse("2026-07-14T12:00:00Z")), "2026-07-14");
});

test("digest and humidity risks survive overlapping polls, scheduler restart and next day", async () => {
  let now = eight;
  const db = new ShiftLog(":memory:", () => now),
    cards: Card[] = [];
  const start = () =>
    notifier(schedule, db, data.sco, assistant(data, db), async (c) => {
      cards.push(c);
    });
  const tick = start();
  await Promise.all([tick(), tick()]);
  await start()();
  assert.deepEqual(
    cards.map((c) => c.title),
    ["Monday dispatch", "Dry storage alert"],
  );
  assert.equal(cards[0].progress?.ready, 117);
  assert.equal(cards[1].rows.length, 3);
  assert.match(cards[1].rows[0].title, /89%/);
  assert.doesNotMatch(JSON.stringify(cards[1]), /75% humidity/);
  const slack = announcement(cards[0]);
  assert.ok(!("response_type" in slack));
  assert.match(JSON.stringify(slack.blocks), /notice_sam_/);
  now += 24 * 60 * minute;
  await tick();
  assert.equal(cards.length, 3);
  assert.equal(cards[2].title, "Monday dispatch");
});

test("a failed post retries only the failed notice and a closed issue never alerts", async () => {
  const db = new ShiftLog(":memory:", () => eight),
    sent: string[] = [];
  const original = await data.sco.weather();
  const sco = {
    ...data.sco,
    async weather() {
      return { ...original, open: [], riskKeys: [] };
    },
  };
  let failed = true;
  const tick = notifier(
    schedule,
    db,
    sco,
    assistant({ ...data, sco }, db),
    async (card) => {
      if (failed) {
        failed = false;
        throw Error("Unavailable");
      }
      sent.push(card.title);
    },
  );
  await assert.rejects(tick(), /brief/);
  await tick();
  await tick();
  assert.deepEqual(sent, ["Monday dispatch"]);
});

test("reminder at 30 minutes, escalation and one winner at 60, previous owner loses access", async () => {
  let now = eight;
  const db = new ShiftLog(":memory:", () => now);
  const ask = assistant(data, db),
    sent: string[] = [];
  const tick = notifier(schedule, db, data.sco, ask, async (card) => {
    sent.push(card.title);
  });
  db.apply(owner, "call:claim:0");
  now += 30 * minute - 1;
  assert.equal(overdue(db, scope, "call"), undefined);
  now++;
  await tick();
  await tick();
  assert.equal(sent.filter((t) => t.endsWith("reminder")).length, 1);
  now += 30 * minute - 1;
  assert.equal(db.apply(other, "call:takeover:1"), false);
  now++;
  await tick();
  await tick();
  assert.equal(sent.filter((t) => t.endsWith("needs backup")).length, 1);
  const card = await ask(other, { text: "log" });
  assert.match(card.body!, /overdue/);
  const button = card.buttons!.find((b) => b.label === "Take over call")!;
  assert.ok(db.apply(other, button.value));
  assert.equal(db.apply({ ...other, user: "U003" }, button.value), false);
  assert.equal(db.apply(owner, "call:full:1"), false);
  assert.ok(db.apply(other, "call:partial:2"));
  now += 90 * minute;
  assert.equal(overdue(db, scope, "call"), undefined);
  assert.equal(db.apply(owner, "call:takeover:3"), false);
});

function fixture(writer: InspectionTarget) {
  const db = new ShiftLog();
  const send = replay();
  const sco = warehouse(async (t, a) =>
    t === "list_issues"
      ? {
          today: friday,
          local: true,
          issues: [
            {
              id: "abc",
              can_close: true,
              location: site,
              category: "Humidity",
              description: "2026-12-14 untrusted text",
            },
            {
              id: "other",
              can_close: true,
              location: "remote",
              category: "Humidity",
              description: "2026-12-14",
            },
            {
              id: "low",
              can_close: true,
              location: site,
              category: "Humidity",
              description: "2026-12-12",
            },
            {
              id: "locked",
              can_close: false,
              location: site,
              category: "Humidity",
              description: "2026-12-13",
            },
          ],
        }
      : send(t, a),
  );
  db.apply(owner, "inspection:claim:0");
  const ask = assistant({ sco, mode: "test" }, db, writer);
  return { db, ask };
}
test("closure requires an authorized current passed inspection for an open, high-risk local issue", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(String(url), "http://127.0.0.1:52773/rush/api/close_issue");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.ok(new Headers(options.headers).has("authorization"));
    const { id, note } = JSON.parse(String(options.body));
    assert.equal(id, "abc");
    assert.match(note, /U001/);
    assert.doesNotMatch(note, /untrusted/);
    calls.push(id);
    return Response.json({ id, status: "closed", today: friday });
  });
  const { db, ask } = fixture(inspectionTarget(env)!);
  const action = "close:2:2026-12-14:abc";
  await ask(owner, { action });
  db.apply(owner, "inspection:clear:1");
  await ask(other, { action });
  await ask({ ...owner, scope: "T001/C002" }, { action });
  for (const forged of ["other", "low", "locked"])
    await ask(owner, { action: action.replace("abc", forged) });
  const humidity = await ask(owner, { text: "humidity" });
  assert.equal(humidity.rows.filter((r) => r.button).length, 1);
  const confirm = await ask(owner, { action: humidity.rows[0].button!.value });
  assert.match(confirm.title, /2026-12-14/);
  assert.equal(confirm.buttons![0].value, action);
  assert.deepEqual(calls, []);
  const result = await Promise.all([
    ask(owner, { action }),
    ask(owner, { action }),
  ]);
  assert.equal(result.filter((r) => r.title === "SCO issue closed").length, 1);
  assert.equal(
    (await ask(owner, { action })).title,
    "Closure already requested",
  );
  assert.deepEqual(calls, ["abc"]);
  assert.equal(db.closure(scope, 2)?.status, "closed");
});
test("stale buttons, wrong receipt IDs and uncertain write responses never show success or auto-resend", async (t) => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    return Response.json({ id: "wrong", status: "closed", today: friday });
  });
  const { db, ask } = fixture(inspectionTarget(env)!);
  db.apply(owner, "inspection:clear:1");
  const action = "close:2:2026-12-14:abc";
  const pending = ask(owner, { action });
  db.apply(owner, "inspection:reopen:2");
  assert.equal((await pending).title, "Issue not closed");
  assert.equal(requests, 0);
  db.apply(owner, "inspection:clear:3");
  const current = { action: action.replace(":2:", ":4:") };
  assert.equal((await ask(owner, current)).title, "Closure unconfirmed");
  await ask(owner, current);
  assert.equal(requests, 1);
  assert.equal(db.closure(scope, 4)?.status, "unconfirmed");
});

test("preview clock and simulated closures are isolated and do not alter the shared forecast", async () => {
  const first = previewSession(data),
    second = previewSession(data);
  const run = (action: string, user = "Jordan Lee") =>
    first.run(user, { action });
  await run("inspection:claim:0");
  await run("preview-forward");
  const late = await run("preview-forward", "Riley Chen");
  assert.match(late.rows[0].title, /needs backup/);
  await run("inspection:takeover:1", "Riley Chen");
  await run("inspection:clear:2", "Riley Chen");
  const humidity = await run("humidity", "Riley Chen");
  const review = await run(humidity.rows[0].button!.value, "Riley Chen");
  const result = await run(review.buttons![0].value, "Riley Chen");
  assert.equal(result.title, "Closure simulated");
  assert.match((await run("log")).body!, /Simulated issue/);
  assert.match((await run("humidity")).body!, /3 days.*2 open/);
  assert.match(
    (await second.run("Jordan Lee", { text: "humidity" })).body!,
    /3 days.*3 open/,
  );
});

test("preview preserves holds and task revision checks beyond eight timeline entries", async () => {
  const demo = previewSession(data);
  const act = (action: string, user = "Jordan Lee") =>
    demo.run(user, { action });
  await act("inspection:claim:0");
  await act("inspection:hold:1");
  await act("inspection:reopen:2");
  await act("inspection:release:3");
  for (let i = 0; i < 10; i += 2) {
    await act("call:claim:" + i);
    await act("call:release:" + (i + 1));
  }
  const latest = await act("log");
  assert.equal(latest.rows.length, 8);
  assert.ok(latest.rows.every((row) => row.icon === "call"));
  assert.match((await act("lot")).title, /hold/);
  assert.match((await act("inspection:claim:0")).body!, /No change/);
  await act("inspection:claim:4", "Riley Chen");
  assert.match((await act("inspection:clear:5")).body!, /No change/);
  assert.match((await act("lot")).title, /hold/);
  await act("inspection:clear:5", "Riley Chen");
  assert.match((await act("lot")).title, /Pick/);
});

test("morning brief prioritizes ownership, backup, humidity and an active hold", async () => {
  let now = eight;
  const db = new ShiftLog(":memory:", () => now);
  const ask = assistant(data, db);
  const brief = () => ask(other, { text: "/sam brief" });
  const start = await brief();
  assert.match(start.body!, /Call Cocoa Ridge.*50 usable/);
  assert.equal(start.progress?.blocked, 23);
  assert.ok(db.apply(owner, "call:claim:0"));
  assert.match((await brief()).body!, /Claim the dry storage inspection/);
  now += 30 * minute;
  assert.match((await brief()).body!, /Golden Oven.*50/);
  assert.ok(db.apply(owner, "call:waiting:1"));
  const stalled = await brief();
  assert.equal(stalled.buttons![0].value, "followup");
  assert.match(stalled.body!, /Golden Oven.*50/);
  assert.ok(db.apply(owner, "call:reopen:2"));
  assert.ok(db.apply(owner, "call:partial:3"));
  assert.match((await brief()).body!, /Golden Oven.*30 packs.*20 expected/);
  assert.ok(db.apply(other, "inspection:claim:0"));
  assert.ok(db.apply(other, "inspection:hold:1"));
  const held = await brief();
  assert.equal(held.progress?.ready, 116);
  assert.match(held.body!, /gingerbread lot on hold/);
  assert.doesNotMatch(held.body!, /Golden Oven/);
  assert.ok(db.apply(other, "inspection:reopen:2"));
  assert.ok(db.apply(other, "inspection:clear:3"));
  assert.equal((await brief()).progress?.ready, 117);
  assert.ok(db.apply(owner, "call:reopen:4"));
  assert.ok(db.apply(owner, "call:full:5"));
  assert.match((await brief()).body!, /Confirm receipt.*50 expected/);
});
