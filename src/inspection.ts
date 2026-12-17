import { z } from "zod";
import { friday, site, type Warehouse } from "./sco.ts";
import type { Context, ShiftState } from "./shift.ts";
import type { Card } from "./sam.ts";

export type InspectionTarget = {
  scope: string;
  simulated?: boolean;
  users: Set<string>;
  close: (id: string, note: string) => Promise<void>;
};

export function inspectionTarget(
  env: NodeJS.ProcessEnv,
): InspectionTarget | undefined {
  if (!env.SAM_WRITE_SCOPE) return;
  const scope = z
    .string()
    .regex(/^T[A-Z0-9]+\/[CGD][A-Z0-9]+$/)
    .parse(env.SAM_WRITE_SCOPE);
  const users = new Set(
    z
      .array(z.string().regex(/^[UW][A-Z0-9]+$/))
      .min(1)
      .parse(env.SAM_INSPECTORS?.split(",").map((s) => s.trim())),
  );
  const url = new URL(env.SCO_URL ?? "");
  if (
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/rush/mcp" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !env.SCO_PASSWORD
  )
    throw Error(
      "Issue closure requires a local authenticated /rush/mcp endpoint.",
    );
  const auth =
    "Basic " + Buffer.from("superuser:" + env.SCO_PASSWORD).toString("base64");
  return {
    scope,
    users,
    async close(id, note) {
      const result = await fetch(new URL("/rush/api/close_issue", url), {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json", Authorization: auth },
        body: JSON.stringify({ id, note }),
      });
      if (!result.ok) throw Error("SCO did not confirm closure");
      z.object({
        status: z.literal("closed"),
        id: z.literal(id),
        today: z.literal(friday),
      }).parse(await result.json());
    },
  };
}

const back = [
  { label: "Check humidity", value: "humidity" },
  { label: "Shift log", value: "log" },
];
export function inspections(
  db: ShiftState,
  sco: Warehouse,
  target?: InspectionTarget,
) {
  function eligible(ctx: Context) {
    const last = db.last(ctx.scope, "inspection");
    if (
      target?.scope !== ctx.scope ||
      !target.users.has(ctx.user) ||
      last?.change !== "clear" ||
      last.actor !== ctx.user
    )
      return;
    return last.revision;
  }
  function review(ctx: Context, issue: { id: string; day: string }) {
    const revision = eligible(ctx);
    if (!revision || db.closure(ctx.scope, revision)) return;
    return {
      label: "Review closure",
      value: ["review", revision, issue.day, issue.id].join(":"),
    };
  }
  async function run(ctx: Context, value: string): Promise<Card> {
    const stale: Card = {
      title: "Issue not closed",
      body: "Refresh humidity. Only the authorized owner of a current passed inspection can close one matching open issue.",
      rows: [],
      buttons: back,
    };
    const match =
      /^(review|close):(\d+):(\d{4}-\d{2}-\d{2}):([\w-]{1,80})$/.exec(value);
    if (!target || !match || eligible(ctx) !== Number(match[2])) return stale;
    const [, step, rev, day, id] = match;
    const revision = Number(rev);
    const weather = await sco.weather();
    const matches = weather.closable.filter((i) => i.day === day);
    // Re-check after the network call. The owner may have reopened the inspection.
    if (eligible(ctx) !== revision) return stale;
    const receipt = db.closure(ctx.scope, revision);
    if (receipt)
      return {
        title: "Closure already requested",
        body:
          (target.simulated ? "Simulation · " : "") +
          receipt.day +
          " · " +
          receipt.issue +
          " · " +
          receipt.status +
          "\nNo new request sent. Check the shift log before taking further action.",
        rows: [],
        buttons: back,
      };
    if (matches.length !== 1 || matches[0].id !== id) return stale;
    const note =
      "Dry storage inspection passed at " +
      site +
      " for " +
      day +
      " by Slack user " +
      ctx.user +
      " (inspection " +
      rev +
      ").";
    if (step === "review")
      return {
        title: "Close the " + day + " humidity issue?",
        body: target.simulated
          ? "Preview only. This simulates closing the issue in this session."
          : "This updates local SCO. Confirm only if you inspected this site for this date.",
        rows: [{ icon: "humidity", title: "Issue " + id, detail: note }],
        buttons: [
          {
            label: target.simulated ? "Simulate closure" : "Close SCO issue",
            value: "close:" + rev + ":" + day + ":" + id,
          },
          { label: "Cancel", value: "humidity" },
        ],
      };
    if (!db.reserveClosure(ctx, revision, id, day)) return stale;
    try {
      await target.close(id, note);
      db.finishClosure(ctx.scope, revision, "closed");
    } catch {
      db.finishClosure(ctx.scope, revision, "unconfirmed");
      return {
        title: "Closure unconfirmed",
        body:
          "Check issue " +
          id +
          " in SCO before retrying. Sam will not resend this inspection. If it remains open, reopen and record the inspection again.",
        rows: [],
        buttons: back,
      };
    }
    return {
      title: target.simulated ? "Closure simulated" : "SCO issue closed",
      body:
        day +
        " · " +
        site +
        " · " +
        id +
        "\nThe humidity forecast and inventory are unchanged.",
      rows: [],
      buttons: back,
    };
  }
  return {
    review,
    run,
    enabled: (ctx: Context) =>
      target?.scope === ctx.scope && target.users.has(ctx.user),
  };
}
