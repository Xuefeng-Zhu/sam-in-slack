// Run once, only in the disposable Compose preview. Never connect to Slack.
import assert from "node:assert/strict";
import { inspectionTarget } from "../src/inspection.ts";
import { assistant } from "../src/sam.ts";
import { source, friday, monday, site } from "../src/sco.ts";
import { ShiftLog } from "../src/sqlite.ts";

const endpoint = "http://127.0.0.1:52773/rush/mcp";
assert.deepEqual(process.argv.slice(2), ["--disposable"]);
assert.equal(process.env.SCO_URL, endpoint);
assert.ok(process.env.SCO_PASSWORD && !process.env.SLACK_BOT_TOKEN);
const url = new URL("/rush/api/next_lot", endpoint);
url.search = new URLSearchParams({
  product: "PART004",
  location: site,
  today: friday,
}).toString();
const response = await fetch(url, {
  redirect: "error",
  signal: AbortSignal.timeout(15000),
  headers: {
    Authorization:
      "Basic " +
      Buffer.from("superuser:" + process.env.SCO_PASSWORD).toString("base64"),
  },
});
assert.ok(response.ok);
const lot = await response.json();
assert.deepEqual(
  [
    lot.today,
    lot.product,
    lot.excluded_through,
    lot.lot.location,
    lot.lot.quantity,
    lot.lot.expiry,
  ],
  [friday, "PART004", "2027-01-01", site, 93, "2027-01-04"],
);
console.log(
  "GET",
  url.pathname + url.search,
  response.status,
  JSON.stringify(lot),
);

const ctx = { scope: "TDEMO/CDEMO", user: "UDEMO" };
const target = inspectionTarget({
  ...process.env,
  SAM_WRITE_SCOPE: ctx.scope,
  SAM_INSPECTORS: ctx.user,
});
assert.ok(target);
const data = source(endpoint);
const candidates = (await data.sco.weather()).closable.filter(
  (i) => i.day === monday,
);
assert.equal(
  candidates.length,
  1,
  "Requires a fresh local Monday weather issue",
);
const id = candidates[0].id;
const db = new ShiftLog();
const ask = assistant(data, db, target);
assert.ok(db.apply(ctx, "inspection:claim:0"));
assert.ok(db.apply(ctx, "inspection:clear:1"));
const card = await ask(ctx, { text: "humidity" });
const review = card.rows.find(
  (r) => r.button?.value === "review:2:" + monday + ":" + id,
)?.button;
assert.ok(review);
const confirm = await ask(ctx, { action: review.value });
const close = confirm.buttons?.find((b) => b.label === "Close SCO issue");
assert.ok(close);
const result = await ask(ctx, { action: close.value });
assert.equal(result.title, "SCO issue closed");
const receipt = db.closure(ctx.scope, 2);
assert.equal(receipt?.issue, id);
assert.equal(receipt?.status, "closed");
assert.ok(!(await data.sco.weather()).open.includes(monday));
console.log(
  result.title,
  JSON.stringify(receipt),
  "Verified absent from open issues.",
);
db.db.close();
