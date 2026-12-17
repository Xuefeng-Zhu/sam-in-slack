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

export type Receipt = {
  day: string;
  issue: string;
  status: "pending" | "closed" | "unconfirmed";
};

// Storage is durable in Slack. Each demonstration has a separate in-memory log.
export abstract class ShiftState {
  now: () => number;
  constructor(now: () => number) {
    this.now = now;
  }
  abstract last(scope: string, task: Task): Entry | undefined;
  abstract recent(scope: string): Entry[];
  abstract held(scope: string): boolean;
  abstract closure(scope: string, revision: number): Receipt | undefined;
  abstract reserveClosure(
    ctx: Context,
    revision: number,
    id: string,
    day: string,
  ): boolean;
  abstract finishClosure(
    scope: string,
    revision: number,
    status: "closed" | "unconfirmed",
  ): void;
  protected abstract append(scope: string, entry: Entry): boolean;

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

    return this.append(scope, {
      task,
      revision: revision + 1,
      actor: user,
      change,
      at: new Date(this.now()).toISOString().slice(0, 19).replace("T", " "),
    });
  }
}
