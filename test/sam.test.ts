import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assistant, type Card } from "../src/sam.ts";
import { parse } from "../src/commands.ts";
import { ShiftLog } from "../src/sqlite.ts";
import { warehouse, replay, friday, monday } from "../src/sco.ts";
import { message } from "../src/bolt.ts";
const data = { mode: "Replay", sco: warehouse(replay()) };
const jordan = { scope: "team/dispatch", user: "Jordan" };
const riley = { ...jordan, user: "Riley" };
const ask = assistant(data, new ShiftLog());
const read = (text: string) => ask(jordan, { text });
function click(c: Card, label: string) {
  const button =
    c.buttons?.find((b) => b.label === label) ??
    c.rows.find((r) => r.button?.label === label)?.button;
  assert.ok(button, label);
  return { action: button.value };
}

test("one question resolves the lot and supplier with the correct basis", async () => {
  const card = await read(
    "/sam Which lot should I pick and who should I call?",
  );
  assert.deepEqual(card.progress, { orders: 140, ready: 117, blocked: 23 });
  assert.match(card.rows[0].title, /Cocoa Ridge/);
  assert.match(card.rows[1].detail, /50 units.*Jan 14/);
  assert.match(card.rows[2].detail, /89%.*3 open/);
  assert.match(
    (await read("Who should I call?")).body!,
    /50 usable.*2 days overdue/,
  );
  assert.match(
    (await read("Who is late most often?")).rows[0].title,
    /North Pole/,
  );
});
test("Monday rejects the lot with exactly 21 days remaining", async () => {
  const mon = await read("Which lot ships Monday?");
  const fri = await ask(jordan, click(mon, "Check Friday"));
  assert.match(mon.body!, /Jan 4, 2027/);
  assert.match(mon.rows[0].detail, /258f96f8/);
  assert.match(fri.rows[0].title, /93 units.*Jan 4/);
  assert.equal(
    (await ask(jordan, click(fri, "Check Monday"))).title,
    mon.title,
  );
  assert.equal(
    (await read("lot PART001 today")).title.includes("PART001"),
    true,
  );
});
test("stock availability and inspection effects come from the snapshot", async () => {
  const trial = await read("What if 20 packs arrive?");
  assert.equal(trial.progress?.ready, 127);
  assert.match(trial.body!, /Ship-date priority/);
  assert.match(trial.rows[1].title, /129 ready with the SCO Sheets policy/);
  assert.match(trial.rows[0].title, /10 more/);
  const held = await ask(jordan, click(trial, "Test a hold"));
  assert.equal(held.progress?.ready, 124);
  assert.equal(
    (await ask(jordan, click(held, "+50 packs"))).progress?.ready,
    133,
  );
  assert.equal((await read("+5")).progress?.ready, 120);
  assert.equal((await read("+6")).progress?.ready, 119);
  assert.equal((await read("humidity")).rows.length, 3);
  assert.equal((await read("+11")).title, "Outside the recorded snapshot");
});
test("invalid input and typed action payloads never change the shift", async () => {
  for (const q of [
    "+100000",
    "-2",
    "+1.5",
    "what if -30",
    "lot PART02",
    "lot PART004 Tuesday",
    "lot PART001 PART002",
    "+20 +50",
    "call:claim:0",
    "claim call",
  ]) {
    await read(q);
  }
  assert.deepEqual((await read("log")).rows, []);
  for (const q of [
    "+100000",
    "-2",
    "+1.5",
    "what if -30",
    "lot PART02",
    "lot PART004 Tuesday",
    "lot PART001 PART002",
    "+20 +50",
  ])
    assert.equal(parse(q).kind, "help", q);
});
test("two users, concurrent claim, stale retry, isolation, hold, and fresh forecast", async () => {
  const local = assistant(data, new ShiftLog());
  const start = await local(jordan, { text: "brief" });
  const claim = click(start, "Claim call");
  const [a, b] = await Promise.all([local(jordan, claim), local(riley, claim)]);
  assert.match(b.body!, /No change/);
  assert.equal(b.rows.length, 1);
  assert.match((await local(riley, click(a, "Expect 50"))).body!, /No change/);
  const expected = await local(jordan, click(a, "Expect 50"));
  assert.equal(expected.rows.length, 2);
  const check = await local(riley, click(b, "Claim inspection"));
  const held = await local(riley, click(check, "Flag hold"));
  assert.match(held.body!, /Jordan.*\n.*Riley/);
  assert.equal(
    (await local(jordan, click(a, "Test shift plan"))).progress?.ready,
    133,
  );
  assert.match((await local(jordan, { text: "lot" })).title, /hold/);
  assert.doesNotMatch(
    (await local(jordan, { text: "brief" })).rows[1].title,
    /Pick/,
  );
  for (const scope of ["team/other", "other/dispatch"])
    assert.equal(
      (await local({ ...jordan, scope }, { text: "log" })).rows.length,
      0,
    );
  const reopened = await local(riley, click(held, "Reopen inspection"));
  await local(riley, click(reopened, "Passed"));
  assert.match((await local(jordan, { text: "lot" })).title, /Pick/);
  assert.equal(
    (await local(jordan, click(a, "Test shift plan"))).progress?.ready,
    140,
  );
});
test("durable log allows only valid owner transitions across restarts", () => {
  const dir = mkdtempSync(join(tmpdir(), "sam-test-"));
  const path = join(dir, "shift.sqlite");
  try {
    const one = new ShiftLog(path);
    assert.equal(one.apply(jordan, "call:claim:0"), true);
    one.db.close();
    const two = new ShiftLog(path);
    assert.equal(two.apply(riley, "call:release:1"), false);
    assert.equal(two.apply(jordan, "call:hold:1"), false);
    assert.equal(two.apply(jordan, "call:release:1"), true);
    assert.equal(two.apply(riley, "call:claim:0"), false);
    assert.equal(two.apply(riley, "call:claim:2"), true);
    assert.equal(two.recent(jordan.scope).length, 3);
    two.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("bad or unavailable SCO data fails closed, including a wrong shipping cutoff", async () => {
  const good = await data.sco.lot();
  const empty = warehouse(async () => ({ ...good, lot: null }));
  assert.equal((await empty.lot()).lot, null);
  for (const record of [
    { ...good, today: friday },
    { ...good, excluded_through: monday },
    { ...good, lot: { ...good.lot, expiry: good.excluded_through } },
    null,
  ]) {
    const sco = warehouse(async () => record);
    const bad = assistant({ sco, mode: "live" }, new ShiftLog());
    assert.match((await bad(jordan, { text: "lot" })).title, /Unable/);
  }
});
test("ephemeral Block Kit output has unique buttons and no interpreted backend markup", async () => {
  for (const q of [
    "help",
    "brief",
    "calls",
    "rates",
    "lot",
    "+50 hold",
    "humidity",
    "log",
  ]) {
    const reply = message(await read(q));
    assert.equal(reply.response_type, "ephemeral");
    assert.ok(reply.blocks.length <= 50);
    const ids = reply.blocks.flatMap((b) =>
      b.type === "actions" ? b.elements.map((e) => e.action_id) : [],
    );
    assert.equal(new Set(ids).size, ids.length);
  }
  const hostile = message({ title: "<!channel>", rows: [] });
  assert.doesNotMatch(hostile.text, /<!channel>/);
});

test("a hold survives reopening, release and reassignment until a passed inspection", async () => {
  const db = new ShiftLog();
  const command = assistant(data, db);
  for (const value of [
    "inspection:claim:0",
    "inspection:hold:1",
    "inspection:reopen:2",
    "inspection:release:3",
  ])
    assert.ok(db.apply(jordan, value));
  assert.ok(db.apply(riley, "inspection:claim:4"));
  assert.match((await command(riley, { text: "lot" })).title, /hold/);
  assert.match(
    (await command(jordan, { text: "+50" })).body!,
    /excludes the active shift hold/,
  );
  assert.ok(db.apply(riley, "inspection:clear:5"));
  assert.match((await command(jordan, { text: "lot" })).title, /Pick/);
});

test("dashboard separates usable stock, conditional receipts and the hold's marginal impact", async () => {
  const db = new ShiftLog();
  const run = assistant(data, db);
  const view = () => run(jordan, { text: "/sam dashboard" });
  const baseline = await view();
  assert.equal(baseline.progress?.ready, 117);
  assert.match(baseline.rows[0].title, /Cocoa Ridge/);
  assert.match(baseline.rows[1].title, /North Pole.*55.6%/);
  assert.match(baseline.rows[3].title, /89%.*3 days above 75%/);
  assert.ok(db.apply(jordan, "call:claim:0"));
  assert.ok(db.apply(jordan, "call:full:1"));
  const inbound = await view();
  assert.equal(inbound.progress?.ready, 117);
  assert.match(inbound.body!, /140 of 140/);
  assert.ok(db.apply(riley, "inspection:claim:0"));
  assert.ok(db.apply(riley, "inspection:hold:1"));
  const held = await run(riley, click(inbound, "Refresh"));
  assert.equal(held.progress?.ready, 116);
  assert.match(held.body!, /133 of 140/);
  assert.match(held.rows[2].detail, /1 fewer ready now.*7 fewer if 50/);
  assert.match(held.rows[3].detail, /Riley/);
  assert.doesNotMatch(JSON.stringify(held), /View lot/);
  assert.equal(
    (await run({ ...jordan, scope: "another" }, { text: "Shift dashboard" }))
      .progress?.ready,
    117,
  );
  db.db.close();
});

test("dashboard discards a forecast when the incoming quantity changes during calculation", async () => {
  const db = new ShiftLog();
  db.apply(jordan, "call:claim:0");
  db.apply(jordan, "call:full:1");
  const sco = {
    ...data.sco,
    async plan(n = 0, id = "") {
      if (n) db.apply(jordan, "call:reopen:2");
      return data.sco.plan(n, id);
    },
  };
  const reply = await assistant({ mode: "test", sco }, db)(jordan, {
    action: "dashboard",
  });
  assert.match(reply.body!, /shift changed/);
  assert.equal(reply.progress, undefined);
  db.db.close();
});

test("Slack handoff summarizes owners, stock and promises without changing the log", async () => {
  const db = new ShiftLog(),
    run = assistant(data, db);
  await run(jordan, { action: "call:claim:0" });
  await run(jordan, { action: "call:full:1" });
  await run(riley, { action: "inspection:claim:0" });
  await run(riley, { action: "inspection:hold:1" });
  const history = db.recent(jordan.scope);
  const card = await run(jordan, { text: "/sam handoff" });
  const reply = message(card);
  assert.equal(reply.response_type, "ephemeral");
  assert.match(reply.text, /116 of 140.*24 blocked/);
  assert.match(
    reply.text,
    /50 promised packs arrive, 133 of 140.*7 would still wait/,
  );
  assert.match(reply.text, /on hold/);
  assert.match(reply.text, /Riley/);
  assert.deepEqual(db.recent(jordan.scope), history);
  const other = await run({ ...jordan, scope: "other" }, { action: "handoff" });
  assert.doesNotMatch(message(other).text, /Riley|Jordan/);
});
test("handoff rejects a stale supplier promise during calculation", async () => {
  const db = new ShiftLog();
  const run = assistant(
    {
      ...data,
      sco: {
        ...data.sco,
        async plan(...args: Parameters<typeof data.sco.plan>) {
          if (args[0] === 20) db.apply(jordan, "call:reopen:2");
          return data.sco.plan(...args);
        },
      },
    },
    db,
  );
  db.apply(jordan, "call:claim:0");
  db.apply(jordan, "call:partial:1");
  assert.match((await run(riley, { text: "handoff" })).body!, /shift changed/);
});
