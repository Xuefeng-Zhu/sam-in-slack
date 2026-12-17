import { readFile, mkdir, writeFile } from "node:fs/promises";
import { build } from "vite";
import assert from "node:assert/strict";

const image = async (name, mime) =>
  "data:image/" +
  mime +
  ";base64," +
  (await readFile("web/public/" + name)).toString("base64");
const samIcon = await image("parcel.svg", "svg+xml");
const result = await build({
  configFile: false,
  mode: "offline",
  envDir: false,
  publicDir: false,
  define: {
    "import.meta.env.VITE_SAM_ICON": JSON.stringify(samIcon),
    "import.meta.env.VITE_WAREHOUSE_ART": JSON.stringify(
      await image("warehouse.png", "png"),
    ),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    write: false,
    lib: { entry: "web/main.tsx", formats: ["iife"], name: "SamReplay" },
    minify: true,
  },
});
const files = [result].flat().flatMap((r) => r.output);
const js = files.filter((f) => f.type === "chunk");
const css = files.find((f) => f.fileName.endsWith(".css"));
assert.equal(js.length, 1);
assert.ok(css);
// Keep the notices with the single file even when it leaves the source tree.
const notices = await Promise.all(
  ["react", "react-dom", "scheduler", "lucide-react", "zod"].map(
    async (pkg) => {
      const license = await readFile(
        "node_modules/" + pkg + "/LICENSE",
        "utf8",
      );
      return pkg + "\n" + license;
    },
  ),
);
notices.unshift("Sam in Slack\n" + (await readFile("LICENSE", "utf8")));
notices.push(
  "Contest data\n" + (await readFile("data/CONTEST-LICENSE", "utf8")),
);
const output = (await readFile("web/index.html", "utf8"))
  .replace(
    "</body>",
    () =>
      '<template id="license-notices"><pre>' +
      notices.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
      "</pre></template></body>",
  )
  .replace('href="/parcel.svg"', 'href="' + samIcon + '"')
  .replace(
    "</head>",
    () =>
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><style>${css.source}</style></head>`,
  )
  .replace(
    '<script type="module" src="/main.tsx"></script>',
    () =>
      "<script>" +
      js[0].code.replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
assert.doesNotMatch(
  output,
  /xox[baprs]-|xapp-|SLACK_BOT_TOKEN|SCO_PASSWORD|\/rush\/api\/close_issue|\/ask["']/,
);
assert.equal(output.split(samIcon).length, 3, "Embed the favicon and avatar");
await mkdir("outputs", { recursive: true });
await writeFile("outputs/Sam-in-Slack.html", output);
console.log("Open outputs/Sam-in-Slack.html directly in a browser.");
