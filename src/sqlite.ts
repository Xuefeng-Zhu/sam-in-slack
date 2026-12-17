import { DatabaseSync } from "node:sqlite";
import {
  ShiftState,
  type Context,
  type Task,
  type Entry,
  type Receipt,
} from "./shift.ts";
export class ShiftLog extends ShiftState {
  db: DatabaseSync;

  constructor(path = ":memory:", now: () => number = Date.now) {
    super(now);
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
      .get(scope, revision) as Receipt | undefined;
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

  protected append(scope: string, entry: Entry) {
    // Two clients may have seen the same revision. Only the first insert wins.
    return (
      this.db
        .prepare(
          "INSERT INTO events(scope,task,revision,actor,change,at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        )
        .run(
          scope,
          entry.task,
          entry.revision,
          entry.actor,
          entry.change,
          entry.at,
        ).changes === 1
    );
  }
}
