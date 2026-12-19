import { rank, recorded, type Feed } from "./callbacks.ts";
import { inspections, type InspectionTarget } from "./inspection.ts";
import { overdue, humidityAlert } from "./alerts.ts";
import { parse } from "./commands.ts";
import { friday, monday, MissingSample, site, type Warehouse } from "./sco.ts";
import {
  type ShiftState,
  activeMinutes,
  timeoutMinutes,
  options,
  outcomes,
  tasks,
  type Task,
  type Context,
  type Button,
} from "./shift.ts";
export type Icon = "call" | "lot" | "humidity" | "plan" | "log" | "info";
type Row = { icon: Icon; title: string; detail: string; button?: Button };
export type Card = {
  title: string;
  body?: string;
  progress?: { ready: number; orders: number; blocked: number };
  rows: Row[];
  buttons?: Button[];
  footer?: string;
};
export type Input = { text: string } | { action: string };
const btn = (label: string, value: string): Button => ({ label, value });
const brief = btn("Monday brief", "brief"),
  dashboard = btn("Shift dashboard", "dashboard"),
  handoff = btn("Shift handoff", "handoff"),
  log = btn("Shift log", "log"),
  call = btn("Supplier calls", "calls"),
  followup = btn("Follow-up", "followup"),
  inspect = btn("Inspect", "humidity");
const date = (s: string, year = false) =>
  new Date(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
const help: Card = {
  title: "Ask Sam",
  body: "Use /sam followed by one of these questions. Only buttons change the shared shift log.",
  rows: [
    {
      icon: "info",
      title: "Monday brief",
      detail: "Check committed orders and see the next three actions.",
      button: brief,
    },
    {
      icon: "plan",
      title: "Shift dashboard",
      detail: "Compare usable stock with expected deliveries and active holds.",
      button: dashboard,
    },
    {
      icon: "lot",
      title: "Which lot ships Monday?",
      detail: "Try lot PART004 today or lot PART001 Monday.",
      button: btn("View lot", "lot"),
    },
    {
      icon: "call",
      title: "Who should I call?",
      detail: "Compare shipment impact with historical on-time rates.",
      button: call,
    },
    {
      icon: "call",
      title: "Supplier follow-up",
      detail: "Find a backup by comparing responses within 30 minutes.",
      button: followup,
    },
    {
      icon: "humidity",
      title: "Humidity",
      detail: "Review open issues and claim the inspection.",
      button: inspect,
    },
    {
      icon: "info",
      title: "Dispatch alerts",
      detail: "Check open humidity risks and overdue work.",
      button: btn("View alerts", "alerts"),
    },
    {
      icon: "plan",
      title: "What if 20 packs arrive?",
      detail: "Try +50 hold to exclude the first gingerbread lot.",
      button: btn("+20 packs", "+20"),
    },
    {
      icon: "log",
      title: "Shift handoff",
      detail:
        "Summarize open work, owners and delivery risks for the next shift.",
      button: handoff,
    },
    {
      icon: "log",
      title: "Shift log",
      detail: "Review ownership and record outcomes for your channel.",
      button: log,
    },
  ],
};
function progress({ ready, orders, blocked }: NonNullable<Card["progress"]>) {
  return { ready, orders, blocked };
}
export function assistant(
  {
    sco,
    mode,
    callbacks = recorded,
  }: { sco: Warehouse; mode: string; callbacks?: Feed },
  db: ShiftState,
  target?: InspectionTarget,
) {
  const inspection = inspections(db, sco, target);
  return async (ctx: Context, input: Input): Promise<Card> => {
    const { scope, user } = ctx;
    const last = (task: Task) => db.last(scope, task);
    function status(task: Task) {
      const e = last(task);
      const elapsed = activeMinutes(e, db.now());
      return !e || e.change === "release"
        ? "Unclaimed"
        : outcomes[e.change] +
            " · " +
            e.actor +
            (elapsed !== null && elapsed >= timeoutMinutes
              ? " · overdue (" + elapsed + " min)"
              : "");
    }
    const buttons = (task: Task) => options(task, last(task), user, db.now());
    function assumptions() {
      const a = last("call")?.change;
      const packs = a === "partial" ? 20 : a === "full" ? 50 : 0;
      return { packs, hold: db.held(scope) };
    }
    function shift(notice = "") {
      const { packs, hold } = assumptions();
      const history = db.recent(scope);
      const rows: Row[] = history.map((e) => ({
        icon: e.task === "call" ? "call" : "humidity",
        title: tasks[e.task] + " · " + outcomes[e.change],
        detail: e.actor + " · " + e.at + " UTC",
      }));
      const check = last("inspection");
      const canReview =
        inspection.enabled(ctx) &&
        check?.change === "clear" &&
        check.actor === user;
      const receipt = check && db.closure(scope, check.revision);
      const actions = [
        handoff,
        ...(canReview && !receipt
          ? [btn("Review SCO issues", "humidity")]
          : []),
        ...buttons("call"),
        ...buttons("inspection"),
        btn("Test shift plan", "forecast"),
        dashboard,
        brief,
      ];
      return {
        title: "Shift log",
        body: [
          notice,
          "Supplier call — " + status("call"),
          "Dry storage — " + status("inspection"),
          receipt
            ? (target?.simulated ? "Simulated issue " : "SCO issue ") +
              receipt.day +
              " · " +
              receipt.status
            : canReview
              ? target?.simulated
                ? "Review a matching issue to simulate closure."
                : "Choose a matching issue to review before closing it in SCO."
              : "",
          "Test shift plan assumes +" +
            packs +
            " packs" +
            (hold ? " and a gingerbread hold" : "") +
            ". This plan leaves stock unchanged.",
        ]
          .filter(Boolean)
          .join("\n"),
        rows,
        buttons: actions,
      } satisfies Card;
    }
    async function answer(): Promise<Card> {
      if ("action" in input && /^(review|close):/.test(input.action))
        return inspection.run(ctx, input.action);
      if ("action" in input && input.action.includes(":")) {
        const ok = db.apply(ctx, input.action);
        return shift(
          ok
            ? "Recorded for this channel."
            : "No change. Check the latest owner and use a current button.",
        );
      }
      const q =
        "action" in input && input.action === "forecast"
          ? { kind: "plan" as const, ...assumptions() }
          : parse("text" in input ? input.text : input.action);
      switch (q.kind) {
        case "help":
          return help;
        case "log":
          return shift();
        case "dashboard": {
          const [stock, lot, weather, suppliers] = await Promise.all([
            sco.plan(),
            sco.lot(),
            sco.weather(),
            sco.suppliers(),
          ]);
          const { packs, hold } = assumptions();
          const pick = lot.lot;
          if (hold && !pick) throw Error("Held lot unavailable");
          const heldId = hold ? pick!.id : "";
          const [usable, projected] = await Promise.all([
            hold ? sco.plan(0, heldId) : stock,
            packs ? sco.plan(packs, heldId) : undefined,
          ]);
          const current = assumptions();
          if (current.hold !== hold || current.packs !== packs)
            return shift(
              "The shift changed while SCO was calculating. Refresh the dashboard.",
            );
          const priority = stock.calls[0];
          const lowest = suppliers[0];
          return {
            title: "Monday · Ready from usable stock",
            progress: progress(usable),
            body: projected
              ? `By ship date, if ${packs} packs arrive in time, ${projected.ready} of ${projected.orders} orders would be ready. ${projected.blocked ? projected.blocked + " would remain blocked." : "All orders covered."}`
              : "No inbound packs counted. Record a supplier outcome to compare the plan.",
            rows: [
              {
                icon: "call",
                title: priority
                  ? priority.name +
                    " · " +
                    priority.overdue_days +
                    " days overdue"
                  : "No priority call",
                detail:
                  status("call") +
                  (priority
                    ? " · " + priority.packs + " packs in transit"
                    : ""),
                button: call,
              },
              {
                icon: "info",
                title: lowest
                  ? lowest.name + " · " + lowest.percent + "% on time"
                  : "No receipt history",
                detail: lowest
                  ? `Lowest supplier rate · ${lowest.on_time} of ${lowest.received} receipts`
                  : "No supplier KPI available.",
                button: btn("Supplier KPI", "rates"),
              },
              {
                icon: "lot",
                title: hold
                  ? "PART004 on hold · Do not pick"
                  : pick
                    ? "PART004 · " + pick.quantity + " eligible units"
                    : "No eligible PART004 lot",
                detail: hold
                  ? `${stock.ready - usable.ready} fewer ready now` +
                    (projected
                      ? ` · ${projected.ready_without_hold - projected.ready} fewer if ${packs} packs arrive`
                      : "")
                  : pick
                    ? "Expires " +
                      date(pick.expiry, true) +
                      " · Over 21 days remaining"
                    : "Review the shipping cutoff.",
                button: hold ? log : btn("View lot", "lot"),
              },
              {
                icon: "humidity",
                title: `${weather.peak.humidity}% peak · ${weather.high.length} days above ${weather.threshold}%`,
                detail: `${weather.open.length} open issues · ${status("inspection")}`,
                button: inspect,
              },
            ],
            buttons: hold
              ? [btn("Refresh", "dashboard")]
              : [log, btn("Refresh", "dashboard")],
          };
        }
        case "handoff":
        case "brief": {
          const revisions = () =>
            [last("call")?.revision, last("inspection")?.revision].join("/");
          const start = revisions();
          const [p, l, w] = await Promise.all([
            sco.plan(),
            sco.lot(),
            sco.weather(),
          ]);
          const c = p.calls[0],
            pick = l.lot;
          const hold = db.held(scope);
          if (hold && !pick) throw Error("Held lot unavailable");
          const usable = hold ? await sco.plan(0, pick!.id) : p;
          if (hold !== db.held(scope))
            return shift("Inspection changed. Open Monday brief again.");
          const claimed = status("call") !== "Unclaimed";
          const { packs } = assumptions();
          const wait = activeMinutes(last("call"), db.now());
          const remaining = Math.max(0, p.gap - packs);
          const backupNeeded =
            remaining > 0 &&
            (last("call")?.change === "waiting" ||
              packs > 0 ||
              (wait ?? 0) >= 30);
          const risk = w.high.find((d) => w.open.includes(d.day));
          function nextAction() {
            if (hold)
              return "Keep the gingerbread lot on hold. Check the inspection in Shift log before picking.";
            if (c && !claimed && p.gap > 0)
              return `Call ${c.name} to confirm ${p.gap} usable candy cane packs by Monday.`;
            if (backupNeeded) {
              const backup = rank(p.calls, callbacks).find(
                (r) => r.name !== c?.name,
              );
              return backup
                ? `Check with the call owner before asking ${backup.name} for ${remaining} packs. See Follow-up.`
                : "Check the shift log for a backup supplier.";
            }
            if (risk && status("inspection") === "Unclaimed")
              return `Claim the dry storage inspection. Humidity reaches ${risk.humidity}% on ${date(risk.day)}.`;
            if (packs)
              return "Confirm receipt before counting promised packs. Test the shift plan.";
            return "Check ownership in Shift log before taking the next task.";
          }
          if (q.kind === "handoff") {
            const expected = packs
              ? await sco.plan(packs, hold ? pick!.id : "")
              : null;
            if (revisions() !== start)
              return shift("The shift changed. Refresh the handoff.");
            const checked = last("inspection");
            const receipt = checked && db.closure(scope, checked.revision);
            const transfer = buttons("inspection").find((b) =>
              b.value.startsWith("inspection:takeover:"),
            );
            const transferCall = buttons("call").find((b) =>
              b.value.startsWith("call:takeover:"),
            );
            const first = hold
              ? nextAction()
              : transfer
                ? "Take over the overdue inspection and check dry storage."
                : transferCall
                  ? "Take over the overdue supplier call before contacting a backup."
                  : nextAction();
            return {
              title: "Monday shift handoff",
              progress: progress(usable),
              body: "Next action — " + first,
              rows: [
                {
                  icon: "call",
                  title: c?.name ?? "Supplier call",
                  detail:
                    status("call") +
                    (c
                      ? " · Original due date " +
                        date(c.due) +
                        ". No verified arrival time."
                      : "") +
                    " " +
                    remaining +
                    " packs still unconfirmed.",
                  button: transferCall ?? followup,
                },
                {
                  icon: "humidity",
                  title: hold ? "PART004 on hold · Do not pick" : "Dry storage",
                  detail:
                    status("inspection") +
                    (receipt
                      ? " · " +
                        (target?.simulated
                          ? "Simulated issue "
                          : "SCO issue ") +
                        receipt.status
                      : "") +
                    " · " +
                    w.open.length +
                    " open humidity issues.",
                  button: transfer ?? log,
                },
                {
                  icon: "plan",
                  title: "Monday delivery risk",
                  detail: expected
                    ? "If " +
                      packs +
                      " promised packs arrive, " +
                      expected.ready +
                      " of " +
                      expected.orders +
                      " orders can ship. " +
                      expected.blocked +
                      " would still wait."
                    : "No additional packs confirmed. Only usable stock counts toward ready orders.",
                  button: dashboard,
                },
              ],
              buttons: [handoff, log, brief],
            };
          }
          return {
            title: "Monday dispatch",
            progress: progress(usable),
            body:
              "First today — " +
              nextAction() +
              (packs
                ? ` ${packs} expected packs excluded from ready stock.`
                : ""),
            buttons: [
              ...(backupNeeded && !hold ? [followup] : []),
              ...(hold || packs ? [btn("Test shift plan", "forecast")] : []),
              dashboard,
              handoff,
              ...(hold || claimed ? [log] : []),
            ],
            rows: [
              {
                icon: "call",
                title: c
                  ? (claimed ? "Supplier · " : "Call ") + c.name
                  : "No priority call",
                detail: c
                  ? p.gap +
                    " candy cane packs short · " +
                    c.packs +
                    " in transit" +
                    (claimed ? " · " + status("call") : "")
                  : "No shipment improves readiness.",
                button: c
                  ? (buttons("call").find((b) => b.value.includes(":claim:")) ??
                    log)
                  : call,
              },
              hold
                ? {
                    icon: "lot",
                    title: "Gingerbread hold · PART004",
                    detail:
                      "Check the shift log before picking the first Monday lot.",
                    button: log,
                  }
                : {
                    icon: "lot",
                    title: pick
                      ? "Pick gingerbread · PART004"
                      : "No eligible gingerbread lot",
                    detail: pick
                      ? pick.quantity +
                        " units · Expires " +
                        date(pick.expiry, true)
                      : "Check the shelf-life cutoff.",
                    button: btn("View lot", "lot"),
                  },
              {
                icon: "humidity",
                title:
                  status("inspection") !== "Unclaimed"
                    ? "Dry storage · " + status("inspection")
                    : w.high.length
                      ? "Inspect dry storage"
                      : "Humidity within range",
                detail:
                  w.peak.humidity +
                  "% humidity on " +
                  date(w.peak.day) +
                  " · " +
                  w.open.length +
                  " open issues",
                button: inspect,
              },
            ],
          };
        }
        case "calls": {
          const p = await sco.plan(),
            c = p.calls[0];
          return {
            title: c ? "Call " + c.name + " first" : "No priority call",
            body: c
              ? "Ask whether " +
                p.gap +
                " usable candy cane packs can arrive by Monday, Dec 14. Shipment " +
                c.shipment +
                " is " +
                c.overdue_days +
                " days overdue.\nEach option starts from stock alone. The gains overlap.\n" +
                status("call")
              : "No outstanding shipment improves readiness.",
            rows: p.calls.slice(0, 4).map((r) => ({
              icon: "call",
              title: r.name + " · +" + r.additional_ready + " orders",
              detail:
                r.packs +
                " packs · Due " +
                date(r.due) +
                " · " +
                (r.on_time_pct === null
                  ? "No history"
                  : r.on_time_pct + "% on time"),
            })),
            buttons: [
              ...(c ? buttons("call") : []),
              followup,
              btn("Supplier KPI", "rates"),
              log,
            ],
          };
        }
        case "followup": {
          const p = await sco.plan();
          const first = p.calls[0];
          const ranked = rank(p.calls, callbacks);
          const backup = ranked.find((r) => r.name !== first?.name);
          const history = ranked.find((r) => r.name === first?.name);
          const lastCall = last("call");
          const wait = activeMinutes(lastCall, db.now());
          const { packs, hold } = assumptions();
          const escalate =
            lastCall?.change === "waiting" || (wait !== null && wait >= 30);
          const remaining = Math.max(0, p.gap - packs);
          const next = !first
            ? "No supplier call needed"
            : !remaining
              ? "Verify the promised delivery"
              : !backup
                ? "Check the shift log"
                : escalate || packs > 0
                  ? "Try " + backup.name
                  : "Backup · " + backup.name;
          const detail = !first
            ? "No inbound shipment improves the plan."
            : !remaining
              ? "The full quantity is promised. Confirm receipt before counting it as stock."
              : !backup
                ? "No backup has matching callback records."
                : (escalate || packs > 0
                    ? "Ask for " + remaining + " usable packs. "
                    : "Call " +
                      first.name +
                      " first. If there is no ETA after 30 minutes, try " +
                      backup.name +
                      ". ") +
                  "Confirm any existing promise before making a second commitment.";
          return {
            title: next,
            body:
              detail +
              (hold ? " The gingerbread hold still applies." : "") +
              "\n" +
              status("call") +
              " · " +
              callbacks.label +
              " · Synthetic response times. Confirm delivery separately.",
            rows: [
              ...(history ? [history] : []),
              ...ranked.filter((r) => r !== history),
            ].map((r) => ({
              icon: "call" as const,
              title:
                (r === history ? "First · " : r === backup ? "Backup · " : "") +
                r.name,
              detail:
                r.within +
                "/" +
                r.calls +
                " within 30 min · " +
                (r.median === null ? "No replies" : r.median + " min median") +
                " · " +
                r.unanswered +
                " unanswered",
            })),
            buttons: [call, dashboard, log],
          };
        }
        case "rates":
          return {
            title: "Supplier performance",
            body: "On-time receipts, lowest rate first. Call priority depends on orders at risk.",
            rows: (await sco.suppliers()).map((s) => ({
              icon: "call",
              title: s.name,
              detail:
                s.percent +
                "% on time · " +
                s.on_time +
                " of " +
                s.received +
                " receipts",
            })),
            buttons: [call, followup, brief],
          };
        case "lot": {
          const l = await sco.lot(q.product, q.friday ? friday : monday),
            pick = l.lot;
          if (q.product === "PART004" && !q.friday && assumptions().hold)
            return {
              title: "Gingerbread hold · PART004",
              body: "The first Monday lot is flagged in this channel. Check with the inspection owner before picking. SCO stock is unchanged.",
              rows: [],
              buttons: [log, btn("Test shift plan", "forecast")],
            };
          return {
            title:
              (pick ? "Pick " : "No eligible lot for ") +
              q.product +
              " · " +
              date(l.today),
            body:
              "Skip lots expiring through " +
              date(l.excluded_through, true) +
              ". A lot needs more than 21 days of shelf life on the ship date.",
            rows: pick
              ? [
                  {
                    icon: "lot",
                    title:
                      pick.quantity +
                      " units · Expires " +
                      date(pick.expiry, true),
                    detail: "Lot " + pick.id,
                  },
                ]
              : [],
            buttons: [
              btn(
                q.friday ? "Check Monday" : "Check Friday",
                "lot " + q.product + (q.friday ? " monday" : " friday"),
              ),
              brief,
            ],
          };
        }
        case "alerts": {
          const w = await sco.weather();
          const notices = (["call", "inspection"] as const).flatMap((task) => {
            const n = overdue(db, scope, task);
            return n
              ? [
                  {
                    icon: "log" as const,
                    title: n.card.title,
                    detail: n.card.body,
                  },
                ]
              : [];
          });
          const rows = [...notices, ...humidityAlert(w).rows];
          return {
            title: "Dispatch alerts",
            body: rows.length
              ? "Claims get a reminder after 30 minutes. Teammates can take over after 60 minutes."
              : "No open humidity risks or overdue work.",
            rows,
            buttons: [inspect, log, brief],
          };
        }
        case "humidity": {
          const w = await sco.weather();
          const check = last("inspection");
          return {
            title: "Dry storage inspection",
            body:
              w.high.length +
              " days above " +
              w.threshold +
              "% humidity · " +
              w.open.length +
              " open SCO issues\n" +
              status("inspection") +
              (db.held(scope)
                ? "\nThe gingerbread hold stays active until the inspection passes."
                : "") +
              (check && db.closure(scope, check.revision)
                ? "\nSee the shift log for this inspection’s closure status."
                : inspection.enabled(ctx)
                  ? "\nAfter passing the inspection, review one matching issue for closure."
                  : "\nRecord the check in this channel. SCO issues stay open."),
            rows: w.high.map((d) => {
              const issues = w.closable.filter((issue) => issue.day === d.day);
              return {
                button:
                  issues.length === 1
                    ? inspection.review(ctx, issues[0])
                    : undefined,
                icon: "humidity",
                title: date(d.day) + " · " + d.humidity + "% humidity",
                detail: w.open.includes(d.day)
                  ? "Open humidity issue"
                  : "No matching open issue",
              };
            }),
            buttons: [...buttons("inspection"), log, brief],
          };
        }
        case "plan": {
          const lot = q.hold ? (await sco.lot()).lot : null;
          if (q.hold && !lot)
            return {
              title: "No eligible lot to hold",
              rows: [],
              buttons: [brief],
            };
          const p = await sco.plan(q.packs, lot?.id);
          const best = p.comparison.find((c) => c.strategy === "most_orders");
          return {
            title:
              "Monday with +" + q.packs + " packs" + (lot ? " and a hold" : ""),
            progress: progress(p),
            body:
              "Ship-date priority · Earliest commitments first, then order ID. Assumes delivery before packing." +
              (!q.hold && db.held(scope)
                ? " This comparison excludes the active shift hold."
                : ""),
            rows: [
              {
                icon: "plan",
                title:
                  p.additional_ready +
                  " more orders ready · " +
                  p.remaining_gap +
                  " candy cane packs short",
                detail:
                  "Compared with stock alone" +
                  (lot ? " under the same hold" : "") +
                  ", by ship date and order ID.",
              },
              ...(lot
                ? [
                    {
                      icon: "lot" as const,
                      title:
                        p.ready_without_hold -
                        p.ready +
                        " fewer ready with the hold",
                      detail:
                        "Excludes " +
                        lot.quantity +
                        " gingerbread units expiring " +
                        date(lot.expiry, true) +
                        ".",
                    },
                  ]
                : []),
              ...(best
                ? [
                    {
                      icon: "info" as const,
                      title: best.ready + " ready with the SCO Sheets policy",
                      detail:
                        "Protect stock-only orders, then fill the smallest shortages first. Older orders can move back.",
                    },
                  ]
                : []),
            ],
            buttons: [
              btn("+20 packs", "+20" + (lot ? " hold" : "")),
              btn("+50 packs", "+50" + (lot ? " hold" : "")),
              btn(
                lot ? "Remove hold" : "Test a hold",
                "+" + q.packs + (lot ? "" : " hold"),
              ),
              brief,
            ],
          };
        }
      }
    }
    try {
      return {
        ...(await answer()),
        footer: mode + " · " + site + " · Dec 11 snapshot",
      };
    } catch (error) {
      if (error instanceof MissingSample)
        return {
          title: "Outside the recorded snapshot",
          body: "Replay supports PART001–PART010 and 0, 5, 6, 20, 50 or 63 packs. Connect SCO MCP for other quantities.",
          rows: [],
          buttons: [btn("+20 packs", "+20"), brief],
        };
      return {
        title: "Unable to load this request",
        body: "Check the SCO connection and shift log before retrying.",
        rows: [],
        buttons: [brief, log],
      };
    }
  };
}
