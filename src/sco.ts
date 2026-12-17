import { readFileSync } from "node:fs";
import { z } from "zod";

export const site = "LOC-WARE-001",
  friday = "2026-12-11",
  monday = "2026-12-14";
export const demo = "https://sco-mcp.developer.iris-cloud.app/rush/mcp";
const count = z.int().nonnegative(),
  pct = z.number().min(0).max(100),
  date = z.iso.date();
const name = z.string().min(1).max(120),
  id = z.string().regex(/^[\w-]{1,80}$/);
const snapshot = z.literal(friday);
const plan = z
  .object({
    today: snapshot,
    location: z.literal(site),
    ship_by: z.literal(monday),
    basis: z.literal("committed"),
    orders: count,
    ready: count,
    blocked: count,
    additional_ready: z.int(),
    gap: count,
    remaining_gap: count,
    extra_packs: count,
    ready_without_hold: count,
    hold_lot: z.string(),
    calls: z.array(
      z.object({
        name,
        shipment: id,
        due: date,
        packs: count,
        additional_ready: count,
        overdue_days: count,
        on_time_pct: pct.nullable(),
      }),
    ),
    comparison: z.array(z.object({ strategy: id, ready: count })),
  })
  .refine((p) => p.ready + p.blocked === p.orders);
const lot = z
  .object({
    today: date,
    product: id,
    excluded_through: date,
    lot: z
      .object({
        id,
        location: z.literal(site),
        expiry: date,
        quantity: z.number().positive(),
        unit: name,
      })
      .nullable(),
  })
  .refine((r) => !r.lot || r.lot.expiry > r.excluded_through);
const forecast = z.object({
  today: snapshot,
  threshold: pct,
  high_days: z.array(z.object({ label: id, value: count })),
  forecast: z.array(z.object({ location: id, day: date, humidity: pct })),
});
const issues = z.object({
  local: z.boolean().optional(),
  today: snapshot,
  issues: z.array(
    z.object({
      location: id,
      id: id.optional(),
      can_close: z.boolean().optional(),
      category: name,
      description: z.string().transform((d) => d.slice(0, 10)),
    }),
  ),
});
const suppliers = z.object({
  today: snapshot,
  suppliers: z.array(
    z.object({ name, received: count, on_time: count, percent: pct }),
  ),
});
const schemas = {
  simulate_replenishment: plan,
  next_lot: lot,
  humidity_risk: forecast,
  list_issues: issues,
  supplier_on_time: suppliers,
};
type Tool = keyof typeof schemas;
type Args = Record<string, string | number>;
type Transport = (tool: Tool, args: Args) => Promise<unknown>;

export class MissingSample extends Error {}
export const key = (tool: Tool, args: Args) => JSON.stringify([tool, args]);
export function replay(): Transport {
  const records = JSON.parse(
    readFileSync(new URL("../data/snapshot.json", import.meta.url), "utf8"),
  );
  return async (tool, args) => {
    const record = records[key(tool, args)];
    if (!record) throw new MissingSample();
    return record;
  };
}
export function remote(endpoint: string): Transport {
  const url = new URL(endpoint);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    throw Error("Use HTTPS or loopback for SCO");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (local && process.env.SCO_PASSWORD)
    headers.Authorization =
      "Basic " +
      Buffer.from("superuser:" + process.env.SCO_PASSWORD).toString("base64");
  return async (tool, args) => {
    const response = await fetch(url, {
      method: "POST",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool, arguments: args },
      }),
    });
    if (!response.ok) throw Error("SCO HTTP " + response.status);
    const rpc = await response.json();
    if (
      rpc.jsonrpc !== "2.0" ||
      rpc.id !== 1 ||
      rpc.error ||
      !rpc.result ||
      rpc.result.isError
    )
      throw Error("SCO tool failed");
    return rpc.result.structuredContent;
  };
}
export function warehouse(send: Transport, record?: Record<string, unknown>) {
  async function read<K extends Tool>(
    tool: K,
    args: Args = {},
  ): Promise<z.infer<(typeof schemas)[K]>> {
    const row = schemas[tool].parse(await send(tool, args));
    if (record) record[key(tool, args)] = row;
    return row as z.infer<(typeof schemas)[K]>;
  }
  return {
    async plan(packs = 0, hold = "") {
      const p = await read("simulate_replenishment", {
        extra_packs: packs,
        hold_lot: hold,
      });
      if (p.extra_packs !== packs || p.hold_lot !== hold)
        throw Error("Scenario mismatch");
      return p;
    },
    async lot(product = "PART004", today = monday) {
      const row = await read("next_lot", { product, location: site, today });
      if (
        row.today !== today ||
        row.product !== product ||
        row.excluded_through !==
          new Date(Date.parse(today) + 21 * 86400000).toISOString().slice(0, 10)
      )
        throw Error("Lot request mismatch");
      return row;
    },
    async weather() {
      const [f, i] = await Promise.all([
        read("humidity_risk"),
        read("list_issues"),
      ]);
      const days = f.forecast
        .filter((d) => d.location === site)
        .sort((a, b) => b.humidity - a.humidity);
      const high = days.filter((d) => d.humidity > f.threshold);
      const matching = i.issues.filter(
        (r) =>
          r.category === "Humidity" &&
          r.location === site &&
          date.safeParse(r.description).success,
      );
      const open = matching.map((r) => r.description);
      const risks = matching.filter((r) =>
        high.some((d) => d.day === r.description),
      );
      const closable = risks.flatMap((r) =>
        i.local && r.can_close && r.id
          ? [{ id: r.id, day: r.description }]
          : [],
      );
      const riskKeys = risks.map((r) => r.id ?? r.description);
      const kpi = f.high_days.find((r) => r.label === site)?.value;
      if (!days.length || kpi !== high.length)
        throw Error("Forecast and KPI disagree");
      return {
        high,
        peak: days[0],
        threshold: f.threshold,
        open,
        closable,
        riskKeys,
      };
    },
    async suppliers() {
      return (await read("supplier_on_time")).suppliers;
    },
  };
}
export type Warehouse = ReturnType<typeof warehouse>;
export function source(endpoint = process.env.SCO_URL) {
  return {
    sco: warehouse(endpoint ? remote(endpoint) : replay()),
    mode: endpoint ? "SCO MCP" : "SCO replay",
  };
}
