import { assistant, type Input } from "./sam.ts";
import {
  ShiftState,
  type Entry,
  type Task,
  type Receipt,
  type Context,
} from "./shift.ts";
import type { source } from "./sco.ts";

// A log belongs to one preview session. Keep the last eight rows for the
// timeline and the last event per task for ownership, even after it rolls off.
class PreviewLog extends ShiftState {
  events: Entry[] = [];
  latest = new Map<Task, Entry>();
  hold = false;
  receipt?: Receipt & { revision: number };
  last(_scope: string, task: Task) {
    return this.latest.get(task);
  }
  held() {
    return this.hold;
  }
  recent() {
    return this.events;
  }
  protected append(_scope: string, entry: Entry) {
    this.latest.set(entry.task, entry);
    if (entry.change === "hold") this.hold = true;
    if (entry.change === "clear") this.hold = false;
    this.events.unshift(entry);
    this.events.length = Math.min(8, this.events.length);
    return true;
  }
  closure(_scope: string, revision: number) {
    return this.receipt?.revision === revision ? this.receipt : undefined;
  }
  reserveClosure(ctx: Context, revision: number, issue: string, day: string) {
    const last = this.last(ctx.scope, "inspection");
    if (
      last?.revision !== revision ||
      last.actor !== ctx.user ||
      last.change !== "clear" ||
      this.closure(ctx.scope, revision)
    )
      return false;
    this.receipt = { revision, issue, day, status: "pending" };
    return true;
  }
  finishClosure(
    scope: string,
    revision: number,
    status: "closed" | "unconfirmed",
  ) {
    const receipt = this.closure(scope, revision);
    if (receipt) receipt.status = status;
  }
}

// Preview has no writer credentials. Each browser session gets a separate
// clock, issue list and shift database, even when reading the live MCP endpoint.
export function previewSession(
  data: ReturnType<typeof source> & {
    callbacks?: import("./callbacks.ts").Feed;
  },
) {
  const scope = "preview",
    closed = new Set<string>();
  let offset = 0;
  const started = Date.now();
  const db = new PreviewLog(
    () => Date.parse("2026-12-11T13:30:00Z") + offset + (Date.now() - started),
  );
  const sco = {
    ...data.sco,
    async weather() {
      const w = await data.sco.weather();
      const open = w.open.filter((day) => !closed.has(day));
      const closable = w.high
        .filter((d) => open.includes(d.day))
        .map((d) => ({ day: d.day, id: "preview-" + d.day }));
      return { ...w, open, closable, riskKeys: closable.map((i) => i.id) };
    },
  };
  const ask = assistant({ ...data, sco }, db, {
    scope,
    users: new Set(["Jordan Lee", "Riley Chen"]),
    simulated: true,
    async close(id) {
      closed.add(id.slice("preview-".length));
    },
  });
  return {
    async run(user: string, input: Input) {
      if ("action" in input && input.action === "preview-forward") {
        offset += 30 * 60000;
        input = { text: "alerts" };
      }
      const card = await ask({ user, scope }, input);
      if (card.title === "Dispatch alerts") {
        card.buttons?.push({
          label: "Advance 30 min",
          value: "preview-forward",
        });
        card.body += " Preview clock +" + offset / 60000 + " min.";
      }
      return { ...card, previewAt: db.now() };
    },
  };
}
