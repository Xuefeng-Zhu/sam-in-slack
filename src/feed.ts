import { basename } from "node:path";
import { readFileSync } from "node:fs";
import { fromIRIS, recorded } from "./callbacks.ts";

export function callbackFeed(path = process.env.SAM_CALLBACK_FILE) {
  if (!path) return recorded;
  const feed = fromIRIS(readFileSync(path, "utf8"));
  if (
    ["delivered.json", "delivered-outage.json"].includes(
      process.env.SAM_SCORECARD || basename(path),
    )
  )
    feed.label = "IRIS callbacks via PyProd";
  return feed;
}
