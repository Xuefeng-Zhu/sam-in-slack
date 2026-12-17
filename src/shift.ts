import { DatabaseSync } from "node:sqlite";
export const tasks = { call: "Supplier call", inspection: "Dry storage" };
export type Task = keyof typeof tasks;
export const outcomes = {
  claim: "Claimed",
  takeover: "Took over",
  release: "Released",
  partial: "20 packs expected",
  full: "50 packs expected",
  waiting: "No ETA",
  clear: "Inspection passed",
  hold: "Hold first gingerbread lot",
  reopen: "Reopened",
};
export type Change = keyof typeof outcomes;
export type Entry = {
  task: Task;
  actor: string;
  revision: number;
  change: Change;
  at: string;
};
export type Context = { scope: string; user: string };
export type Button = { label: string; value: string };
export const timeoutMinutes = 60;
export function activeMinutes(entry: Entry | undefined, now = Date.now()) {
  if (!entry || !["claim", "reopen", "takeover"].includes(entry.change))
    return null;
  return Math.max(
    0,
    Math.floor((now - Date.parse(entry.at.replace(" ", "T") + "Z")) / 60000),
  );
}
export function allowed(
  task: Task,
  last: Entry | undefined,
  user: string,
  now = Date.now(),
): Change[] {
  if (!last || last.change === "release") return ["claim"];
  const minutes = activeMinutes(last, now);
  if (last.actor !== user)
    return minutes !== null && minutes >= timeoutMinutes ? ["takeover"] : [];
  if (minutes !== null)
    return task === "call"
      ? ["partial", "full", "waiting", "release"]
      : ["clear", "hold", "release"];
  return ["reopen"];
}
export function options(
  task: Task,
  last: Entry | undefined,
  user: string,
  now = Date.now(),
): Button[] {
  const labels = {
    takeover: task === "call" ? "Take over call" : "Take over inspection",
    claim: task === "call" ? "Claim call" : "Claim inspection",
    release: task === "call" ? "Release call" : "Release inspection",
    partial: "Expect 20",
    full: "Expect 50",
    waiting: "No ETA",
    clear: "Passed",
    hold: "Flag hold",
    reopen: task === "call" ? "Reopen call" : "Reopen inspection",
  };
  return allowed(task, last, user, now).map((change) => ({
    label: labels[change],
    value: [task, change, last?.revision ?? 0].join(":"),
  }));
}
export class ShiftLog {
  db: DatabaseSync;
  now: () => number;
  constructor(path = ":memory:", now: () => number = Date.now) {
    this.now = now;
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS events (
 scope TEXT NOT NULL, task TEXT NOT NULL, revision INTEGER NOT NULL,
 actor TEXT NOT NULL, change TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(scope,task,revision)) STRICT;
 CREATE TABLE IF NOT EXISTS closures (
 scope TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL,
 issue TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL,
 at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(scope,revision)) STRICT;
 CREATE TABLE IF NOT EXISTS notices (
 scope TEXT NOT NULL, key TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(scope,key)) STRICT;`);
  }
  last(scope: string, task: Task) {
    return this.db
      .prepare(
        "SELECT * FROM events WHERE scope=? AND task=? ORDER BY revision DESC LIMIT 1",
      )
      .get(scope, task) as Entry | undefined;
  }
  // Ownership may change during a recheck. Only a passed inspection clears the hold.
  held(scope: string) {
    const result = this.db
      .prepare(
        "SELECT change FROM events WHERE scope=? AND task='inspection' AND change IN ('hold','clear') ORDER BY revision DESC LIMIT 1",
      )
      .get(scope);
    return result?.change === "hold";
  }
  closure(scope: string, revision: number) {
    return this.db
      .prepare(
        "SELECT day,issue,status FROM closures WHERE scope=? AND revision=?",
      )
      .get(scope, revision);
  }
  reserveClosure(
    { scope, user }: Context,
    revision: number,
    id: string,
    day: string,
  ) {
    return (
      this.db
        .prepare(
          `INSERT INTO closures(scope,revision,actor,issue,day,status)
      SELECT scope,revision,actor,?,?,'pending' FROM events
      WHERE scope=? AND task='inspection' AND actor=? AND revision=? AND change='clear'
      AND revision=(SELECT MAX(revision) FROM events WHERE scope=? AND task='inspection')
      ON CONFLICT DO NOTHING`,
        )
        .run(id, day, scope, user, revision, scope).changes === 1
    );
  }
  finishClosure(
    scope: string,
    revision: number,
    status: "closed" | "unconfirmed",
  ) {
    this.db
      .prepare("UPDATE closures SET status=? WHERE scope=? AND revision=?")
      .run(status, scope, revision);
  }
  recent(scope: string) {
    return this.db
      .prepare("SELECT * FROM events WHERE scope=? ORDER BY rowid DESC LIMIT 8")
      .all(scope) as Entry[];
  }
  apply({ scope, user }: Context, value: string) {
    const match = /^(call|inspection):([a-z]+):(0|[1-9]\d{0,9})$/.exec(value);
    if (!match) return false;
    const task = match[1] as Task,
      change = match[2] as Change,
      revision = Number(match[3]);
    const last = this.last(scope, task);
    if (
      (last?.revision ?? 0) !== revision ||
      !allowed(task, last, user, this.now()).includes(change)
    )
      return false;
    // Two clients may have seen the same revision. Only the first insert wins.
    return (
      this.db
        .prepare(
          "INSERT INTO events(scope,task,revision,actor,change,at) VALUES(?,?,?,?,?,datetime(?,'unixepoch')) ON CONFLICT DO NOTHING",
        )
        .run(
          scope,
          task,
          revision + 1,
          user,
          change,
          Math.floor(this.now() / 1000),
        ).changes === 1
    );
  }
}
