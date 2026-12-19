import { previewSession } from "../src/simulation.ts";
import { replay, warehouse } from "../src/sco.ts";
import type { Input } from "../src/sam.ts";
import { recorded, summarize } from "../src/callbacks.ts";
import history from "../data/callbacks.json" with { type: "json" };

const data = { sco: warehouse(replay()), mode: "SCO replay" };
let current:
  { id: string; shift: ReturnType<typeof previewSession> } | undefined;
export function answer(id: string, user: string, input: Input) {
  if (current?.id !== id) current = { id, shift: previewSession(data) };
  return current.shift.run(user, input);
}

export type Scenario = "normal" | "silent" | "partial" | "hold" | "handoff";
// Each example has its own shift. Keep the user's original shift untouched.
export async function startExample(scenario: Scenario) {
  const callbacks =
    scenario === "silent"
      ? {
          label: "Simulated Golden Oven outage",
          scores: summarize(
            history.map((row) =>
              row.supplier === "SUP-0002" ? { ...row, replied: null } : row,
            ),
          ),
        }
      : recorded;
  const shift = previewSession({ ...data, callbacks });
  const jordan = (action: string) => shift.run("Jordan Lee", { action });
  await jordan("call:claim:0");
  if (scenario === "handoff") {
    await jordan("call:waiting:1");
    await jordan("inspection:claim:0");
    await jordan("preview-forward");
    await jordan("preview-forward");
  } else if (scenario === "hold") {
    await jordan("call:full:1");
    await shift.run("Riley Chen", { action: "inspection:claim:0" });
    await shift.run("Riley Chen", { action: "inspection:hold:1" });
  } else {
    await jordan(scenario === "partial" ? "call:partial:1" : "call:waiting:1");
  }
  return shift;
}
