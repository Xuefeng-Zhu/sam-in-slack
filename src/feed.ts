import { readFileSync } from "node:fs";
import { fromIRIS, recorded } from "./callbacks.ts";

export function callbackFeed(path = process.env.SAM_CALLBACK_FILE) {
  return path ? fromIRIS(readFileSync(path, "utf8")) : recorded;
}
