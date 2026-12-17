import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { assistant } from "./sam.ts";
import { ShiftLog } from "./shift.ts";
import { source } from "./sco.ts";

const port = Number(process.env.PORT || 4178);
const data = source();
const ask = assistant(data, new ShiftLog());
const context = z.object({
  session: z.uuid(),
  user: z.enum(["Jordan Lee", "Riley Chen"]),
});
const request = context.extend({
  input: z.union([
    z.object({ text: z.string().max(250) }),
    z.object({ action: z.string().max(100) }),
  ]),
});
const types: Record<string, string> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  png: "image/png",
  svg: "image/svg+xml",
};
createServer(async (req, res) => {
  const url = req.url ?? "";
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader("Cache-Control", "no-store");
  if (
    req.headers.host !== "127.0.0.1:" + port &&
    req.headers.host !== "localhost:" + port
  )
    return res.writeHead(403).end();
  try {
    if (req.method === "POST" && url === "/ask") {
      if (
        req.headers.origin !== "http://" + req.headers.host ||
        req.headers["content-type"] !== "application/json"
      )
        return res.writeHead(403).end();
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2048) return res.writeHead(413).end();
      }
      const { session, user, input } = request.parse(JSON.parse(body));
      const card = await ask({ user, scope: "preview/" + session }, input);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(card));
      return;
    }
    if (
      req.method === "GET" &&
      (/^\/(assets\/)?[\w-]+\.(js|css|svg|png)$/.test(url) || url === "/")
    ) {
      const file = url === "/" ? "/index.html" : url;
      const bytes = await readFile(
        new URL("../web/dist" + file, import.meta.url),
      );
      res
        .writeHead(200, { "Content-Type": types[file.split(".").pop()!] })
        .end(bytes);
      return;
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () =>
  console.log("Sam in Slack · " + data.mode + " · http://127.0.0.1:" + port),
);
