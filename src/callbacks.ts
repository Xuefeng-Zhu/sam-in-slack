import { z } from "zod";
import history from "../data/callbacks.json" with { type: "json" };
import type { Warehouse } from "./sco.ts";

export type Score = {
  name: string;
  calls: number;
  within: number;
  unanswered: number;
  median: number | null;
};
export type Feed = { scores: Score[]; label: string };

// Independent replay calculation. The SCO installer checks every value against IRIS.
export function summarize(events: typeof history): Score[] {
  const groups = new Map<string, (number | null)[]>();
  const ids = new Set<string>();
  for (const e of events) {
    const delay =
      e.replied === null
        ? null
        : (Date.parse(e.replied + "Z") - Date.parse(e.requested + "Z")) / 60000;
    if (
      ids.has(e.shipment) ||
      (delay !== null && (!Number.isInteger(delay) || delay < 0 || delay > 120))
    )
      throw Error("Invalid callback observation");
    ids.add(e.shipment);
    if (!groups.has(e.name)) groups.set(e.name, []);
    groups.get(e.name)!.push(delay);
  }
  return Array.from(groups, ([name, times]) => {
    const replies = times
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    const n = replies.length;
    return {
      name,
      calls: times.length,
      within: replies.filter((n) => n <= 30).length,
      unanswered: times.length - n,
      median: n
        ? (replies[Math.floor((n - 1) / 2)] + replies[Math.floor(n / 2)]) / 2
        : null,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export const recorded: Feed = {
  scores: summarize(history),
  label: "Recorded callbacks",
};

export function fromIRIS(raw: string): Feed {
  const count = z.int().nonnegative();
  const scores = z
    .array(
      z.strictObject({
        name: z.string().min(1).max(120),
        calls: z.int().min(1).max(500),
        within: count,
        unanswered: count,
        median: z.number().min(0).max(120).nullable(),
      }),
    )
    .min(1)
    .max(500)
    .parse(JSON.parse(raw));
  const names = new Set(scores.map((s) => s.name));
  if (
    names.size !== scores.length ||
    scores.some(
      (s) =>
        s.within + s.unanswered > s.calls ||
        (s.median === null) !== (s.unanswered === s.calls),
    )
  )
    throw Error("Invalid IRIS callback counts");
  return { scores, label: "IRIS callbacks" };
}

export function rank(
  calls: Awaited<ReturnType<Warehouse["plan"]>>["calls"],
  feed: Feed,
) {
  return calls
    .flatMap((c) => {
      const history = feed.scores.find((s) => s.name === c.name);
      return history ? [{ ...c, ...history }] : [];
    })
    .sort(
      (a, b) =>
        b.additional_ready - a.additional_ready ||
        b.within * a.calls - a.within * b.calls ||
        a.due.localeCompare(b.due) ||
        a.shipment.localeCompare(b.shipment),
    );
}
