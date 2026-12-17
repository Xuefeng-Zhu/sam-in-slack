import { callbackFeed } from "./feed.ts";
import bolt from "@slack/bolt";
import { mkdirSync } from "node:fs";
import { notificationTarget, notifier } from "./alerts.ts";
import { inspectionTarget } from "./inspection.ts";
import { register, announcement } from "./bolt.ts";
import { assistant } from "./sam.ts";
import { source, demo } from "./sco.ts";
import { ShiftLog } from "./sqlite.ts";

const { SLACK_BOT_TOKEN: token, SLACK_APP_TOKEN: appToken } = process.env;
if (!token || !appToken) {
  console.error(
    "Set SLACK_BOT_TOKEN and SLACK_APP_TOKEN in .env, or use npm start for the local preview.",
  );
  process.exit(1);
}
process.umask(0o077);
mkdirSync(".runtime", { recursive: true });
const app = new bolt.App({
  token,
  appToken,
  socketMode: true,
  logLevel: bolt.LogLevel.ERROR,
});
const data = {
  callbacks: callbackFeed(),
  ...source(process.env.SCO_URL || demo),
};
const db = new ShiftLog(".runtime/shift.sqlite");
const schedule = notificationTarget(process.env);
const writes = inspectionTarget(process.env);
const ask = assistant(data, db, writes);
register(app, ask);
if (schedule || writes) {
  const { team_id } = await app.client.auth.test();
  for (const cfg of [schedule, writes])
    if (cfg && cfg.scope.split("/")[0] !== team_id)
      throw Error("Configured workspace does not match the Slack bot");
}
app.error(async () => {
  console.error(
    "Slack request failed. Check connectivity and app configuration.",
  );
});
await app.start();
console.log("Sam is listening for /sam via Socket Mode.");

if (schedule) {
  const channel = schedule.scope.split("/")[1];
  const poll = notifier(schedule, db, data.sco, ask, async (card) => {
    const result = await app.client.chat.postMessage({
      channel,
      ...announcement(card),
    });
    if (!result.ok) throw Error("Slack rejected the notification");
  });
  const tick = () => void poll().catch((error) => console.error(error.message));
  setInterval(tick, 5 * 60000).unref();
  tick();
  console.log(
    "Dispatch notifications enabled at",
    schedule.time,
    schedule.timeZone,
  );
}
