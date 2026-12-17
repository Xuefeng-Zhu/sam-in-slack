import bolt from "@slack/bolt";
import { mkdirSync } from "node:fs";
import { register } from "./bolt.ts";
import { assistant } from "./sam.ts";
import { source, demo } from "./sco.ts";
import { ShiftLog } from "./shift.ts";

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
const data = source(process.env.SCO_URL || demo);
register(app, assistant(data, new ShiftLog(".runtime/shift.sqlite")));
app.error(async () => {
  console.error(
    "Slack request failed. Check connectivity and app configuration.",
  );
});
await app.start();
console.log("Sam is listening for /sam via Socket Mode.");
