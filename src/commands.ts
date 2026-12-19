export type Query =
  | {
      kind:
        | "brief"
        | "handoff"
        | "dashboard"
        | "calls"
        | "followup"
        | "rates"
        | "humidity"
        | "log"
        | "alerts"
        | "help";
    }
  | { kind: "lot"; product: string; friday: boolean }
  | { kind: "plan"; packs: number; hold: boolean };
export function parse(text: string): Query {
  const q = text
    .trim()
    .toLowerCase()
    .replace(/^\/sam\b/, "")
    .trim()
    .replace(/[?.!]+$/, "")
    .replace(/\s+/g, " ");
  if (
    !q ||
    /^(brief|monday|monday brief|dispatch|status|what should i do first)$/.test(
      q,
    )
  )
    return { kind: "brief" };
  if (/^(dashboard|shift dashboard|warehouse dashboard)$/.test(q))
    return { kind: "dashboard" };
  if (
    /^(follow[ -]?up|callbacks?|backup supplier|who should i call next)$/.test(
      q,
    )
  )
    return { kind: "followup" };
  if (/^(alerts|notifications)$/.test(q)) return { kind: "alerts" };
  if (/^(handoff|shift handoff|handover|shift summary)$/.test(q))
    return { kind: "handoff" };
  if (/^(log|shift log|shift)$/.test(q)) return { kind: "log" };
  if (
    /\b(kpi|rate|rates|on time|on-time|late most|performance|often|worst)\b/.test(
      q,
    )
  )
    return { kind: "rates" };
  if (
    /\b(lot|pick|picking)\b/.test(q) &&
    /\b(call|contact)\b/.test(q) &&
    !q.includes("part")
  )
    return { kind: "brief" };
  if (/\b(calls?|phone|suppliers?|contact)\b/.test(q)) return { kind: "calls" };
  if (
    /\b(humidity|humid|storage|alerts?|inspection|issues?|weather)\b/.test(q) &&
    !q.includes("hold")
  )
    return { kind: "humidity" };
  if (
    /\b(lot|lots|pick|gingerbread|part\d+)\b/.test(q) &&
    !q.includes("hold") &&
    !q.includes("+")
  ) {
    const product = q.match(/\bpart\d{3}\b/g);
    if (
      (q.includes("part") && product?.length !== 1) ||
      /\b(tomorrow|tuesday|wednesday|thursday|saturday|sunday)\b|\d{4}-\d/.test(
        q,
      )
    )
      return { kind: "help" };
    if (
      !product &&
      !/^(lot|pick|gingerbread|pick a lot|which (?:gingerbread )?lot (ships|can i ship|can i pick|should i pick|should i ship|to pick)( on)?( monday| today| friday)?|(?:lot|pick|gingerbread)( gingerbread)? (today|friday|monday)|pick gingerbread)$/.test(
        q,
      )
    )
      return { kind: "help" };
    return {
      kind: "lot",
      product: product?.[0].toUpperCase() ?? "PART004",
      friday: /\b(friday|today)\b/.test(q),
    };
  }
  const amount = q.match(/\d+/g);
  if (
    amount?.length === 1 &&
    amount[0].length <= 5 &&
    !/[.,\-]\s*\d/.test(q) &&
    /^(?:\+?\d+(?: packs?)?|(?:what if |plan |simulate |hold |how many (?:more )?orders .*?)\+?\d+(?: (?:extra |candy cane )?packs?)?(?: arrive(?: by monday)?| more| by monday)?)(?: hold)?$/.test(
      q,
    )
  )
    return { kind: "plan", packs: Number(amount[0]), hold: q.includes("hold") };
  return { kind: "help" };
}
