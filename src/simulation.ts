import { assistant, type Input } from "./sam.ts";
import { ShiftLog } from "./shift.ts";
import type { source } from "./sco.ts";

// Preview has no writer credentials. Each browser session gets a separate
// clock, issue list and shift database, even when reading the live MCP endpoint.
export function previewSession(data: ReturnType<typeof source>) {
  const scope = "preview",
    closed = new Set<string>();
  let offset = 0;
  const db = new ShiftLog(":memory:", () => Date.now() + offset);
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
    close() {
      db.db.close();
    },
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
      return card;
    },
  };
}
