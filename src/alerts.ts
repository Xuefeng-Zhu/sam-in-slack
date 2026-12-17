import type { ShiftLog } from "./sqlite.ts";
import { z } from "zod";
import {
  activeMinutes,
  tasks,
  timeoutMinutes,
  type Task,
  type ShiftState,
} from "./shift.ts";
import { site, type Warehouse } from "./sco.ts";
import type { assistant, Card } from "./sam.ts";

export function notificationTarget(env: NodeJS.ProcessEnv) {
  if (!env.SAM_NOTIFY_SCOPE) return;
  const scope = z
    .string()
    .regex(/^T[A-Z0-9]+\/[CGD][A-Z0-9]+$/)
    .parse(env.SAM_NOTIFY_SCOPE);
  const timeZone = env.SAM_TIME_ZONE || "America/New_York";
  const time = z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .parse(env.SAM_BRIEF_TIME || "08:00");
  const [hour, minute] = time.split(":").map(Number);
  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return {
    scope,
    timeZone,
    time,
    due(now: number) {
      const p = Object.fromEntries(
        clock.formatToParts(now).map((x) => [x.type, x.value]),
      );
      const minutes = (Number(p.hour) - hour) * 60 + Number(p.minute) - minute;
      // Allow a restart within the hour. Never replay yesterday's digest.
      return minutes >= 0 && minutes < 60
        ? [p.year, p.month, p.day].join("-")
        : null;
    },
  };
}
export type Schedule = NonNullable<ReturnType<typeof notificationTarget>>;
type Send = (card: Card) => Promise<void>;
const log = { label: "Open shift log", value: "log" };
export function overdue(db: ShiftState, scope: string, task: Task) {
  const entry = db.last(scope, task);
  const age = activeMinutes(entry, db.now());
  if (!entry || age === null || age < 30) return;
  const late = age >= timeoutMinutes;
  return {
    key: [task, entry.revision, late ? "overdue" : "reminder"].join("/"),
    card: {
      title: tasks[task] + (late ? " needs backup" : " reminder"),
      body:
        entry.actor +
        " has held this task for " +
        age +
        " minutes without an outcome. " +
        (late
          ? "A teammate can take over from the shift log."
          : "Record the result or release the task for a teammate."),
      rows: [],
      buttons: [log],
      footer: site + " · Dispatch shift",
    } satisfies Card,
  };
}
type Weather = Awaited<ReturnType<Warehouse["weather"]>>;
export function humidityAlert(w: Weather): Card {
  const days = w.high.filter((d) => w.open.includes(d.day));
  return {
    title: "Dry storage alert",
    body:
      "Check dry storage for open humidity issues above " +
      w.threshold +
      "%. The forecast alone does not put stock on hold.",
    rows: days.map((d) => ({
      icon: "humidity",
      title: d.day + " · " + d.humidity + "% humidity",
      detail: "Open humidity issue",
    })),
    buttons: [{ label: "Inspect", value: "humidity" }, log],
    footer: "SCO · " + site + " · Dec 11 snapshot",
  };
}
// A single scheduler per SQLite file. Reserve keys before sending so overlapping
// polls and restarts cannot both deliver the same notice.
export function notifier(
  config: Schedule,
  db: ShiftLog,
  sco: Warehouse,
  ask: ReturnType<typeof assistant>,
  send: Send,
) {
  const { scope } = config;
  const reserve = db.db.prepare(
    "INSERT INTO notices(scope,key) VALUES(?,?) ON CONFLICT DO NOTHING",
  );
  const release = db.db.prepare("DELETE FROM notices WHERE scope=? AND key=?");
  const seen = db.db.prepare("SELECT 1 FROM notices WHERE scope=? AND key=?");
  let busy = false;
  async function deliver(keys: string[], card: Card) {
    const fresh = keys.filter((key) => reserve.run(scope, key).changes === 1);
    if (!fresh.length) return;
    try {
      await send(card);
    } catch (error) {
      for (const key of fresh) release.run(scope, key);
      throw error;
    }
  }
  return async function poll() {
    if (busy) return;
    busy = true;
    const failures: string[] = [];
    async function attempt(name: string, fn: () => Promise<void>) {
      try {
        await fn();
      } catch {
        failures.push(name);
      }
    }
    try {
      for (const task of ["call", "inspection"] as const) {
        const notice = overdue(db, scope, task);
        if (notice)
          await attempt(task, () => deliver([notice.key], notice.card));
      }
      const day = config.due(db.now());
      if (day && !seen.get(scope, "brief/" + day))
        await attempt("brief", async () => {
          const brief = await ask({ scope, user: "" }, { text: "brief" });
          if (!brief.progress) throw Error("Brief unavailable");
          await deliver(["brief/" + day], brief);
        });
      await attempt("weather", async () => {
        const w = await sco.weather();
        const keys = w.riskKeys.map((k) => "humidity/" + k);
        if (keys.length) await deliver(keys, humidityAlert(w));
      });
      if (failures.length)
        throw Error("Notification check failed for " + failures.join(", "));
    } finally {
      busy = false;
    }
  };
}
