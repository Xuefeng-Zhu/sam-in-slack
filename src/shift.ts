import { DatabaseSync } from "node:sqlite";
export const tasks = { call: "Supplier call", inspection: "Dry storage" };
export type Task = keyof typeof tasks;
export const outcomes = {
  claim: "Claimed",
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
export function allowed(
  task: Task,
  last: Entry | undefined,
  user: string,
): Change[] {
  if (!last || last.change === "release") return ["claim"];
  if (last.actor !== user) return [];
  if (last.change === "claim" || last.change === "reopen")
    return task === "call"
      ? ["partial", "full", "waiting", "release"]
      : ["clear", "hold", "release"];
  return ["reopen"];
}
export function options(
  task: Task,
  last: Entry | undefined,
  user: string,
): Button[] {
  const labels = {
    claim: task === "call" ? "Claim call" : "Claim inspection",
    release: task === "call" ? "Release call" : "Release inspection",
    partial: "Expect 20",
    full: "Expect 50",
    waiting: "No ETA",
    clear: "Passed",
    hold: "Flag hold",
    reopen: task === "call" ? "Reopen call" : "Reopen inspection",
  };
  return allowed(task, last, user).map((change) => ({
    label: labels[change],
    value: [task, change, last?.revision ?? 0].join(":"),
  }));
}
export class ShiftLog {
  db: DatabaseSync;
  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS events (
 scope TEXT NOT NULL, task TEXT NOT NULL, revision INTEGER NOT NULL,
 actor TEXT NOT NULL, change TEXT NOT NULL, at TEXT DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(scope,task,revision)) STRICT`);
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
      !allowed(task, last, user).includes(change)
    )
      return false;
    // Two clients may have seen the same revision. Only the first insert wins.
    return (
      this.db
        .prepare(
          "INSERT INTO events(scope,task,revision,actor,change) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .run(scope, task, revision + 1, user, change).changes === 1
    );
  }
}
