# Sam in Slack

## TL;DR

**[Try Sam on InterSystems Developer Cloud](https://sam-in-slack.developer.iris-cloud.app/rush/)** · [GitHub Pages mirror](https://xuefeng-zhu.github.io/sam-in-slack/)

No sign-in required. The browser demo uses recorded SCO responses and simulated Slack users. The private Slack app runs separately on the same cloud instance and queries its own read-only SCO database.

**Who takes over when a shift ends?** Choose **Handoff drill**. Jordan has no delivery estimate and the dry-storage inspection is an hour overdue. As Riley, choose **Take over inspection**, **Passed**, then **Shift handoff**. Check the new owner and the backup supplier. **Back to my shift** restores your original role and log.

[Watch on YouTube (4:19)](https://www.youtube.com/watch?v=30OpjKoYkwI) · [Chapters and transcript](https://xuefeng-zhu.github.io/sam-in-slack/video/) · [Download the MP4](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.4/Sam-in-Slack-1.1.5.mp4) · [English subtitles](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.4/Sam-in-Slack-1.1.5.srt)

Open `/sam brief` for the first action of the shift. A hold takes priority over picking. With no ETA, **Follow-up** shows the backup supplier. Only usable stock counts as ready.

Type `/sam` to choose the first supplier to call and the next lot to pick. Open `/sam dashboard` to see how many of Monday’s 140 orders are ready now and how many depend on a promised delivery. In the CrunchCo scenario, 117 are ready from stock. A 50-pack delivery covers all 140 only if the gingerbread lot passes inspection. With that lot on hold, 133 would be ready.

Select **Claim call → No ETA → Follow-up** to find a second supplier. [Explore the Tableau dashboard](https://public.tableau.com/app/profile/frank.zhu7691/viz/SaminSlack-HolidayRushsuppliercallsandblockedorders/HolidayRush) to compare response speed with delivery history and see what an inspection hold costs.

**Try a 30-second comparison.** In the preview, select **Normal replies** and then **Golden Oven silent**. The backup changes from Golden Oven to Harvest Hollow. Select **20 promised** to see why Sam still asks for 30. **Lot on hold** shows 116 orders ready now and 133 if all 50 packs arrive. Each button starts a separate simulation with recorded SCO data. **Back to my shift** restores the original preview. No example writes to Slack or SCO.

[Download the standalone demo](https://xuefeng-zhu.github.io/sam-in-slack/Sam-in-Slack-demo.zip), unzip it and open `Sam-in-Slack.html` to try both roles with recorded SCO data. No install or Slack account is needed.

Run `npm ci` and `npm start` with Node.js 24, then open [the interactive preview](http://127.0.0.1:4178). Or run `./scripts/setup-sco.sh --docker` on an isolated x86-64 Linux machine to start a fresh SCO instance and Sam together. Neither preview needs a Slack account. See the [reviewer guide](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/review.md) and [real Slack setup](https://github.com/Xuefeng-Zhu/sam-in-slack#run-in-slack).

## Choose a review path

| Goal | How to start | Data and scope |
| --- | --- | --- |
| Try the handoff offline | With Node.js 24, run `npm ci` then `npm run demo`. Open `outputs/Sam-in-Slack.html` in a browser. | Self-contained replay of recorded SCO responses. Each tab has its own shift. |
| Inspect the real SCO calculations | Follow [Docker setup](https://github.com/Xuefeng-Zhu/sam-in-slack#run-sam-and-sco-with-docker) below. | A fresh local SCO database, weather integration, supplier cube, KPIs, dashboard and Sam preview. |
| Use slash commands and buttons | Follow [Run in Slack](https://github.com/Xuefeng-Zhu/sam-in-slack#run-in-slack). | Real Slack, the public read-only SCO endpoint by default, and a persistent shift log per conversation. |

## Run Sam and SCO with Docker

Use a disposable x86-64 Linux machine with Docker Engine, Docker Compose v2 supporting `--wait`, Git, Bash, curl, sha256sum and sudo or root access. Allow outbound downloads from GitHub, Docker Hub, npm and InterSystems. Reserve loopback ports 4178, 52773 and 8000. The setup changes ownership of the new database directory and enables starter accounts in the SCO container. Keep these services private.

```bash
git clone https://github.com/Xuefeng-Zhu/sam-in-slack.git
cd sam-in-slack
./scripts/setup-sco.sh --docker
```

**Docker uses PyProd by default.** The installer runs the IRIS file adapters for two JSON batches and mounts the normal delivery read-only. In the preview, choose **Claim call → No ETA → Follow-up**. Look for **IRIS callbacks via PyProd** and Golden Oven. [Switch to the second delivery](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#run-the-file-adapters) to see Harvest Hollow replace Golden Oven while 117 orders stay ready. [Clean installation transcript](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/clean-install.md).

[Replay the PyProd test](https://xuefeng-zhu.github.io/sam-in-slack/pyprod/) using the recorded Docker output. Select **Oven silent**, then **20 promised**. Version 1.1.7 enables PyProd in the Docker preview. For v1.1.6, use `--docker --pyprod`. The browser replay uses recorded inputs and the hosted Slack listener uses a direct IRIS export.

If you already have a source archive, run the last command from its root. The script builds the [Sam image](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/Dockerfile), installs the [pinned SCO stack](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/scripts/setup-sco.sh), imports the contest snapshot and checks five tools. It runs a two-person test through the [preview service](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/compose.yaml). On a slow first import, if the SCO readiness check times out, let the import finish and rerun the setup command in the same directory. Wait for the line starting with `Verified 117 from stock`. Open [Sam](http://127.0.0.1:4178/) on the host. The footer should say **SCO MCP**. For a remote Linux host, forward port 4178 over SSH. Set `SAM_PREVIEW_PORT` before setup to use a different preview port.

The preview container runs as the Node user on a read-only filesystem. It uses Linux host networking to reach the loopback gateway. It receives no Slack tokens. To repeat the checks and then stop both services while retaining the local database, run these commands from the project root.

```bash
docker compose exec -T preview node scripts/check-preview.ts
docker compose down
docker compose -p samdispatch -f .runtime/sco-mcp/compose.yaml down
```

## Try a handoff in 90 seconds

1. Open the preview. The **Monday dispatch** brief shows 117 of 140 committed orders ready from stock. The first call is Cocoa Ridge Chocolatiers. Its 440-pack shipment is two days overdue and the warehouse needs 50 usable candy cane packs.
2. Click **Claim call**, then **Expect 50**. Select **Test shift plan**. All 140 orders are ready if those packs arrive in time.
3. Use the Jordan Lee menu at the bottom of the sidebar to switch to **Riley Chen**. On a phone, open the menu at top left first. Riley sees Jordan's outcome and cannot change it.
4. Select **Claim inspection**, then **Flag hold**. Open **Shift dashboard**. It shows 116 orders ready from usable stock and 133 if the 50 packs arrive. The hold excludes 50 gingerbread units from a different component of the baskets. Seven orders need that stock.
5. Ask **Which lot ships Monday?** Sam warns about the hold. Reopen the inspection and record **Passed** in the shift log. The dashboard returns to 117 ready now and 140 if the delivery arrives. The reset icon starts a new preview session.

The preview simulates a Slack interaction, including the people and message time. It displays one exchange at a time. A reload starts a new session. Its shift log is in memory and separate from the installed app. The preview clock starts at 8:30 AM Eastern on December 11, 2026. Shift events use UTC. Both use the same [command parser](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/src/commands.ts), [decision logic](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/src/sam.ts) and [ownership rules](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/src/shift.ts).

### Try an overdue inspection

Start fresh, then choose **Inspect → Claim inspection → Dispatch alerts**. Click **Advance 30 min** once for a reminder and again to request backup. Switch to Riley Chen, then select **Take over inspection → Passed → Review SCO issues**. On Dec 14, choose **Review closure → Simulate closure → Check humidity**. Open issues drop from three to two. All three high-humidity days remain in the forecast. This simulation stays in the preview, even when it reads live data.

### Hand off a live shift

Use `/sam handoff` or choose **Shift handoff** from the brief or log. The private summary shows the current owners, open humidity issues, original delivery date, unconfirmed quantity and next action. A promise counts only in the conditional projection. If a teammate changes the shift while Sam calculates, reopen the handoff for fresh numbers.

With 50 packs promised and the first eligible gingerbread lot on hold, **116** orders are ready now and **133** could ship on arrival. A passed inspection leaves the humidity issue open until someone reviews and closes it separately. Generating a summary does not reassign work, post to the channel or close issues. The browser drill uses recorded data and simulated roles.

## Commands

| Ask | What Sam checks |
| --- | --- |
| `/sam Which lot should I pick and who should I call?` | The Monday brief combines stock, supplier, lot and humidity data. |
| `/sam handoff` | Review the next action, owners, unconfirmed packs and delivery risk. Use `/sam log` for the event history. |
| `/sam dashboard` | Compare current and projected orders, the priority shipment, supplier KPI, lot status and humidity on one screen. |
| `/sam lot PART004 today` | On the Dec 11 snapshot, the 93-unit lot expiring Jan 4 qualifies. Choose **Check Monday** to see the cutoff change. |
| `/sam lot PART004 Monday` | On Dec 14, exactly 21 days remain on that lot. Pick the next one, 50 units expiring Jan 14, unless flagged. |
| `/sam Who should I call?` | Rank inbound shipments by whole orders unblocked, then due date and shipment ID. Alternatives overlap. |
| `/sam followup` | After a missing or partial ETA, compare 64 synthetic callbacks and suggest whom to ask for the remaining packs. [How the ranking works](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md) |
| `/sam rates` | Compare on-time receipts. North Pole has the lowest rate at 55.6%. |
| `/sam humidity` | Check the 89% peak and match high days to open humidity issues. Exactly 75% is normal. |
| `/sam alerts` | Privately check open humidity risks, reminders and overdue tasks without enabling notifications. |
| `/sam +20` | Simulate 20 extra usable candy cane packs. Ship-date priority fills 127 orders, up 10. SCO Sheets protects stock-only commitments then fills the smallest shortages first for 129. That moves four orders in and two out. |
| `/sam +50 hold` | Test both changes without recording an outcome. |
| `/sam log` | Read current owners and the last eight changes, or claim a task. |
| `/sam help` | Show command examples and buttons. |

Commands use deterministic phrase matching. English prompts in the table work without a model key. An unrecognized question opens help. The scenario is fixed to LOC-WARE-001 on Dec 11, 2026, planning for Dec 14. The stock brief always gives the baseline. **Test shift plan** reads the latest two outcomes. An unresolved call or **No ETA** contributes zero packs. A recorded hold excludes the first Monday PART004 lot in the simulation. Reopening a call resets expected packs. A hold survives inspection reassignment until the owner records **Passed**.

## Run in Slack

1. Use Node.js 24 and run `npm ci` from the project root. Choose a Slack test workspace where you can install apps and where `/sam` is available.
2. At [Slack apps](https://api.slack.com/apps), create an app **From a manifest**, choose that workspace and paste [manifest.json](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/manifest.json) as JSON. Review and create it. Under **Basic Information → Display Information**, upload [Sam’s 1024 × 1024 icon](https://raw.githubusercontent.com/Xuefeng-Zhu/sam-in-slack/main/docs/sam-slack.png) and keep the background color `#381635`. The bot requests only the `commands` scope. Socket Mode and interactivity are enabled. See [Slack's manifest reference](https://docs.slack.dev/reference/app-manifest/).
3. Under **Basic Information → App-Level Tokens**, create a token with `connections:write`. Under **OAuth & Permissions**, install to the workspace and obtain the bot token. See [Slack's Socket Mode guide](https://docs.slack.dev/tools/bolt-js/concepts/socket-mode/).
4. Copy `.env.example` to `.env` if it does not exist. Set `SLACK_APP_TOKEN` to the app-level token and `SLACK_BOT_TOKEN` to the bot token. Keep both private. Leave `SCO_URL` unset for the public CrunchCo demo.
5. Run `npm run slack` and leave it running. Enter `/sam brief` in a channel. Have another person use `/sam log` in the same channel. No inbound URL or tunnel is required.

[Slack replies](https://docs.slack.dev/interactivity/implementing-slash-commands/) are ephemeral. Anyone able to use the command in that channel can retrieve its shift log, including the actor's Slack ID, outcome and UTC time. Only the owner may record, reopen or release a task. To hand off a completed task, reopen it and release it. Each button includes its task revision. A stale claim cannot overwrite someone else's work. Re-run `/sam log` to refresh a private view.

The Slack process stores events, delivery keys and closure attempts in `.runtime/shift.sqlite`, scoped by workspace and channel. Run a single instance with persistent local storage for this fixed contest shift. The log retains events until the database is removed. An unfinished task can be taken over by a teammate after 60 minutes. The previous owner then loses control. Sam never contacts suppliers or changes stock. A hold is a coordination flag. Confirm physical inventory and inspection results separately.

### Optional Slack notifications

1. In **OAuth & Permissions → Bot Token Scopes**, add [`chat:write`](https://docs.slack.dev/reference/methods/chat.postMessage/) and reinstall in your test workspace. Update the bot token in `.env` if it changes. Invite Sam to the target channel. The app needs no history access.
2. Set `SAM_NOTIFY_SCOPE` to the exact workspace and conversation IDs separated by a slash, for example `T0123456789/C0123456789`. A DM must use the existing conversation ID with Sam. Everyone in that conversation can see the posts, including task owners' Slack IDs. Button responses are private.
3. Set `SAM_TIME_ZONE` and `SAM_BRIEF_TIME` if needed. Defaults are `America/New_York` and `08:00` in 24-hour time. Restart the listener. To disable posts, unset `SAM_NOTIFY_SCOPE` and restart.

Sam checks at startup and every five minutes while running. The daily brief uses the real clock with a catch-up window of up to an hour on the same date. The warehouse data still represents Dec 11. Open issues above the threshold can trigger an immediate alert on startup. New issue IDs trigger another alert with the current risks. Sam reminds the channel after 30 minutes of unresolved work and asks for backup at 60 minutes. Claiming, reopening or taking over starts a new timer. Resolving or releasing stops it. SQLite suppresses repeat posts after restart. Failed sends can retry on the next poll, so a lost Slack acknowledgement can cause a duplicate.

### Optional closure of local SCO issues

Use the isolated local SCO installation below. Set the loopback `SCO_URL`, `SCO_PASSWORD`, one `SAM_WRITE_SCOPE` in the same workspace/conversation format and a comma-separated `SAM_INSPECTORS` list of Slack user IDs. Restart Sam. The public demo is read-only. This feature works independently of scheduled posts.

An authorized owner records **Passed**, selects **Review SCO issues** and reviews a single matching open humidity issue at the warehouse. **Close SCO issue** sends the reviewed ID and note to the local [closure endpoint](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/src/inspection.ts) using the SCO service account. The note includes the date, site, Slack user ID and inspection revision. Sam rechecks eligibility and records the attempt before posting. One passed inspection can close one issue. If confirmation is missing, verify the issue in SCO before reopening and recording another inspection. Sam never automatically resends a closure.

## Where the numbers come from

This app depends on [SCO MCP 1.2.0](https://github.com/Xuefeng-Zhu/sco-mcp/tree/9950f1372e3ac66295ab3f3f90287aed64151a6b) for the warehouse calculations, native SCO KPIs, forecast integration, issue creation and [DeepSee dashboard](https://sco-mcp.developer.iris-cloud.app/rush/deepsee.png). The new application implements the Slack interaction, two-person ownership, event history, hold-aware picking and combined handoff workflow. The backend remains a separate project.

- **Preview with recorded data** — `npm start` reads [35 projected tool results](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/data/snapshot.json) captured from the [public warehouse demo](https://sco-mcp.developer.iris-cloud.app/rush/). Replay covers PART001–PART010, Friday and Monday, and 0, 5, 6, 20, 50 or 63 extra packs with or without a hold. Other combinations show a limitation. It never invents quantities.
- **Preview with live queries** — run `SCO_URL=https://sco-mcp.developer.iris-cloud.app/rush/mcp npm start`. The service still represents the contest snapshot. Only fixed tool names and validated scenario parameters leave the app. Raw questions, user IDs and channel IDs stay out of SCO. Service errors are visible and never trigger a silent fallback.
- **Local SCO Community Edition** — on a disposable x86-64 Linux host with Node 24, Docker Compose v2, Git, Bash, curl, sha256sum, sudo and free loopback ports 52773 and 8000, run `npm ci` then `./scripts/setup-sco.sh`. The script clones the pinned backend and invokes its setup. It changes ownership of the local database directory, starts SCO Community 2026.1-1.7.3, unexpires starter accounts in that container, imports the [contest dataset](https://github.com/isc-chlangle/sc-developer-contest-setup), builds the cubes and loads simulated weather. Keep starter credentials on an isolated host. Set `SCO_URL=http://127.0.0.1:52773/rush/mcp` and `SCO_PASSWORD=SYS` in the local environment for either app. Stop with `docker compose -p samdispatch -f .runtime/sco-mcp/compose.yaml down`. The script is optional when using the public backend.

The [SCO client](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/src/sco.ts) calls five read-only JSON-RPC tools on the stateless IRIS endpoint. They are `simulate_replenishment`, `next_lot`, `supplier_on_time`, `humidity_risk` and `list_issues`. It validates returned fields and drops order lists and raw issue descriptions. It expects the organizer's fixed snapshot and simulated warehouse feed.

## Install the SCO component with IPM

The 1.1.7 application uses the unchanged 1.1.3 IRIS component. Download [sam-in-slack-1.1.3.tgz](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.3/sam-in-slack-1.1.3.tgz) to `/tmp` on the IRIS host. In an IPM-enabled **SC** terminal with the contest snapshot loaded, run the following command.

```objectscript
zpm "load /tmp/sam-in-slack-1.1.3.tgz"
```

Look for **Activate SUCCESS**. Run the [one-record check](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#install-the-sco-component-with-ipm) to verify Golden Oven Bakery returns one quick reply and a 15-minute median. Check the [registry version](https://pm.community.intersystems.com/packages/sam-in-slack) before using `zpm "install sam-in-slack"`. The IPM package contains the IRIS calculation. The Slack listener runs separately. Docker setup loads the same module from source.

## Verification

- `npm test` exercises a simulated Bolt receiver, private responses, stale buttons, persistence, simultaneous claims, team isolation, holds, date boundaries, scheduler restarts, takeovers and mocked closure receipts.
- `npm run build` type-checks the project and builds the preview.
- `npm run check:live` checks five tools against the public demo or the configured SCO endpoint.
- `node scripts/check-preview.ts --replay` exercises both roles against a running local replay preview. Omit `--replay` for a fresh live SCO instance.
- `npm run capture` replaces the recorded dataset with a new projection from the public demo. Review the diff before distributing.

The local preview server listens on loopback only. The public demo serves the standalone replay. Its identity switcher only changes the simulated user in your browser.

## License

Sam in Slack is available under the [MIT License](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/LICENSE). The standalone demo includes notices for its bundled libraries. The [contest data](https://github.com/isc-chlangle/sc-developer-contest-setup) and InterSystems products come from their respective providers.

## Bonus Table

| Bonus Title | Proof | Added |
| --- | --- | --- |
| Docker Container Usage | [Sam Dockerfile](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/Dockerfile), [Compose configuration](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/compose.yaml), [SCO setup](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/scripts/setup-sco.sh) and [two-person verification](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/scripts/check-preview.ts). Follow [Run Sam and SCO with Docker](https://github.com/Xuefeng-Zhu/sam-in-slack#run-sam-and-sco-with-docker). | + |
| Build Your Own Dataset | [64 synthetic supplier callbacks](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/data/callbacks.json), [generator](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/scripts/callbacks.py) and [provenance](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#data-provenance-and-limits). The new `requested` and `replied` timestamps link to SCO shipments. Under No ETA, removing Golden Oven replies moves the backup call to Harvest Hollow. | + |
| Business Intelligence Visualization | [Interactive Tableau report](https://public.tableau.com/app/profile/frank.zhu7691/viz/SaminSlack-HolidayRushsuppliercallsandblockedorders/HolidayRush) and [SCO export instructions](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/bi/README.md). Hold the lot to see why 50 packs still leave seven orders blocked. | + |
| Embedded Python | [SamSlack.Callbacks](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/iris/SamSlack/Callbacks.cls) joins the new observations to shipments and suppliers in SC. [Verify four profiles](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#embedded-python-in-sco). | + |
| IPM Package Deployment | [Published archive](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.3/sam-in-slack-1.1.3.tgz), [module](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/module.xml) and [installation and verification](https://github.com/Xuefeng-Zhu/sam-in-slack#install-the-sco-component-with-ipm). | + |
| Online Demo | [Open Sam](https://xuefeng-zhu.github.io/sam-in-slack/) and [try a handoff](https://github.com/Xuefeng-Zhu/sam-in-slack#try-a-handoff-in-90-seconds). Recorded SCO responses, simulated Slack users, no credentials. | + |
| Implement an InterSystems Community Idea | [DPI-I-1077](https://ideas.intersystems.com/ideas/DPI-I-1077). [Compare the two JSON scorecards](https://xuefeng-zhu.github.io/sam-in-slack/pyprod/) · [Docker run](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/clean-install.md). [WarehouseExport and SlackInbox](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/pyprod/dispatch.py) deliver four callback profiles as JSON. [Replay both decisions](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#verify-the-backup-decision). With Golden Oven silent, the brief and Follow-up switch to Harvest Hollow. A promise of 20 reduces the request from 50 to 30 while 117 orders remain ready. [Transfer test](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/callbacks.md#run-the-file-adapters). | + |
| Find a Bug in Supply Chain Orchestrator | [#98](https://github.com/intersystems-community/sco-bug-reports/issues/98) blocks resolution of four inventory responses. [#99](https://github.com/intersystems-community/sco-bug-reports/issues/99) blocks validation of a scenario request and two result models. [Reproduce both on the published SCO 2026.1 documents](https://github.com/Xuefeng-Zhu/sam-in-slack/blob/main/docs/sco-contracts.md) with independent checks and in-memory controls. | + |
| First Article on Developer Community | [Why 50 More Packs Still Leave Seven Orders Waiting in Sam in Slack](https://community.intersystems.com/post/why-50-more-packs-still-leave-seven-orders-waiting-sam-slack) | + |
| Second Article on Developer Community | [Chinese translation · Sam in Slack 里的周一发货难题，为什么多了 50 包糖果，仍有 7 单要等？](https://cn.community.intersystems.com/post/sam-slack-%E9%87%8C%E7%9A%84%E5%91%A8%E4%B8%80%E5%8F%91%E8%B4%A7%E9%9A%BE%E9%A2%98%EF%BC%8C%E4%B8%BA%E4%BB%80%E4%B9%88%E5%A4%9A%E4%BA%86-50-%E5%8C%85%E7%B3%96%E6%9E%9C%EF%BC%8C%E4%BB%8D%E6%9C%89-7-%E5%8D%95%E8%A6%81%E7%AD%89%EF%BC%9F) | + |
| Video | [Watch Sam in Slack (4:19)](https://www.youtube.com/watch?v=30OpjKoYkwI). Follow the supplier call and lot inspection in a Slack demo workspace. At 3:27, the 1.1.5 browser preview simulates a handoff between Jordan and Riley. | + |

These eleven categories total up to 28 points, subject to organizer review. The [SCO MCP dependency](https://github.com/Xuefeng-Zhu/sco-mcp/tree/9950f1372e3ac66295ab3f3f90287aed64151a6b) supplies the existing analytics and data integration. The [contest requirements](https://community.intersystems.com/post/intersystems-programming-contest-holiday-rush-supply-chain) and [bonus rules](https://community.intersystems.com/post/technology-bonuses-intersystems-programming-contest-holiday-rush-supply-chain) govern eligibility.
