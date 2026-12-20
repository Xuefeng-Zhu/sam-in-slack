// A public replay and a separate local warehouse. Never send credentials to the preview.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { connect } from "node:tls";
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

export const cutoff = Date.parse("2026-12-29T04:59:00Z");
export function mode(env, now) {
  if (now >= cutoff) return "expired";
  if (env.SAM_ENABLE_SOCKET !== "1") return "preview";
  return env.SLACK_APP_TOKEN && env.SLACK_BOT_TOKEN ? "socket" : "unconfigured";
}

export const local = {
  SCO_URL: "http://127.0.0.1:52773/rush/mcp",
  SAM_CALLBACK_FILE: ".runtime/callbacks.json",
  NODE_ENV: "production",
};
export function runChecks(run = spawnSync) {
  return ["scripts/verify.ts", "scripts/check-callbacks.ts"].every(
    (script) =>
      run(process.execPath, [script], {
        env: local,
        stdio: "ignore",
        timeout: 90000,
      }).status === 0,
  );
}
export async function reachSlack() {
  const result = await fetch("https://slack.com/api/api.test", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok || !(await result.json()).ok)
    throw Error("Web API unavailable");
  // TLS reachability only. Socket Mode is confirmed separately with the real app.
  const s = connect({
    host: "wss-primary.slack.com",
    port: 443,
    servername: "wss-primary.slack.com",
  });
  s.setTimeout(10000, () => s.destroy(Error("TLS timeout")));
  try {
    await once(s, "secureConnect");
  } finally {
    s.destroy();
  }
}

async function start() {
  process.umask(0o077);
  // Linux abstract socket, holding one lock per deployment. No TCP listener.
  const lock = createServer((s) => s.destroy());
  lock.on("error", () => process.exit(1));
  lock.listen("\0sam-slack-1.1.5");
  await once(lock, "listening");
  const html = readFileSync("replay.html", "utf8");
  const status = (value) => {
    const target = "/rush/src/index.html";
    writeFileSync(
      target + ".tmp",
      html.replace(
        "</head>",
        '<meta name="sam-status" content="' + value + '"></head>',
      ),
      { mode: 0o644 },
    );
    renameSync(target + ".tmp", target);
    console.log(value);
  };
  let child;
  function stop() {
    if (child) child.kill("SIGTERM");
    status("stopped");
    process.exit(0);
  }
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  if (Date.now() >= cutoff) return stop();
  setTimeout(stop, Math.min(cutoff - Date.now(), 2147483647));
  status("checking-local-sco");
  for (let i = 0; !runChecks(); i++) {
    if (i >= 12) {
      status("local-sco-unavailable");
      return;
    }
    await delay(5000);
  }
  status("five-tools-ok");
  try {
    await reachSlack();
  } catch {
    status("five-tools-ok-egress-unavailable");
    return;
  }
  if (mode(process.env, Date.now()) !== "socket") {
    status("five-tools-ok-tls-ok-preview-only");
    return;
  }
  const { SLACK_APP_TOKEN, SLACK_BOT_TOKEN } = process.env;
  while (Date.now() < cutoff) {
    status("connecting");
    child = spawn(process.execPath, ["src/slack.ts"], {
      env: { ...local, SLACK_APP_TOKEN, SLACK_BOT_TOKEN },
      stdio: ["ignore", "pipe", "ignore"],
    });
    child.stdout.on("data", (chunk) => {
      if (
        chunk.toString().includes("Sam is listening for /sam via Socket Mode.")
      )
        status("listener-started");
    });
    await once(child, "exit");
    child = undefined;
    status("listener-offline");
    await delay(30000);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  start().catch(() => {
    console.error("Sam startup failed");
    process.exit(1);
  });
