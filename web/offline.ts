import { previewSession } from "../src/simulation.ts";
import { replay, warehouse } from "../src/sco.ts";
import type { Input } from "../src/sam.ts";

const data = { sco: warehouse(replay()), mode: "SCO replay" };
let current:
  { id: string; shift: ReturnType<typeof previewSession> } | undefined;
export function answer(id: string, user: string, input: Input) {
  if (current?.id !== id) current = { id, shift: previewSession(data) };
  return current.shift.run(user, input);
}
