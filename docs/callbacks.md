# When should Sam call a second supplier?

Try **Follow-up** in the [browser replay](https://xuefeng-zhu.github.io/sam-in-slack/) or type `/sam followup` in Slack. The initial call stays with Cocoa Ridge because it can unblock 23 orders and is two days overdue. For a backup, Sam considers other shipments by potential orders unblocked, then by the proportion of calls answered within 30 minutes, then due date and shipment ID.

| Supplier | Replies within 30 minutes | Median of replies | No reply in two hours |
| --- | ---: | ---: | ---: |
| Cocoa Ridge Chocolatiers | 5/16 | 37 min | 3 |
| Golden Oven Bakery | 13/16 | 18 min | 1 |
| Harvest Hollow Nut Co. | 10/16 | 27 min | 1 |
| Prairie Crunch Snacks | 8/16 | 27 min | 2 |

**Decision to reproduce.** Start a new shift. Claim the supplier call and choose **No ETA**. Open **Follow-up** to see Golden Oven and a request for 50 packs. Alternatively, leave the task claimed and advance the preview clock by 30 minutes from **Dispatch alerts**. If the first supplier promises 20, the remaining request drops to 30. A promise of 50 changes the advice to verifying delivery. No button places a purchase order, contacts a supplier or changes stock. A response rate measures speed of communication, not fulfillment.

## Data provenance and limits

The [64 new records](../data/callbacks.json) simulate follow-ups for four alternative candy cane suppliers. They link to historical shipment IDs in the [organizer snapshot](https://github.com/isc-chlangle/sc-developer-contest-setup/tree/90f15b90705043aab2cd79092db925acc3604a62/dataset) under the [contest data license](../data/CONTEST-LICENSE). Each supplier contributes 16 distinct shipping dates. The [generator](../scripts/callbacks.py) chooses the last shipment by time and ID on each date from the eligible delivered rows. It adds 15 minutes to the dispatch time, then assigns a fixed synthetic response delay or null. Times use a single warehouse clock without timezone conversion. No Slack messages, usernames or supplier contact details were collected.

Each row adds a callback to the shipment history. `shipment` identifies the SCO shipment, `supplier` identifies the supplier and `name` is a display label. The new fields `requested` and `replied` capture the call and answer times. A null reply means no answer in two hours. In the alternate batch only Golden Oven’s replies become null. Its 30-minute score falls from 13/16 to 0/16 and Harvest Hollow wins with 10/16.

A response at exactly 30 minutes counts. Silence counts in the denominator and is excluded from the median. This deliberately small scenario tests the effect of quick replies on escalation. It does not estimate future arrivals. To regenerate with the pinned dataset after Docker setup, run from the project root:

```bash
python3 scripts/callbacks.py .runtime/sco-mcp/.runtime/data/dataset/supplyShipments.csv
git diff --exit-code -- data/callbacks.json
```

## Embedded Python in SCO

The [SamSlack.Callbacks class](../iris/SamSlack/Callbacks.cls) joins the supplied shipment IDs to SC_Data.SupplyShipment and SC_Data.Supplier inside IRIS. It rejects unknown or duplicate shipments, mismatched supplier IDs or dates and invalid reply intervals. It derives supplier names from SCO. The Node replay computes the same measures independently. The [installer](../scripts/install-callbacks.sh) loads the module, runs the entire fixture in SC and exports four aggregate rows. The Docker preview reads the result from a read-only volume. With a configured file, a missing or malformed report fails startup.

After [Docker setup](../README.md#run-sam-and-sco-with-docker), check the aggregate and verify Sam's decision:

```bash
docker compose exec -T preview node scripts/check-callbacks.ts
```

Expect four matching profiles and a successful follow-up check. For a local Slack listener on the same host, set `SAM_CALLBACK_FILE=.runtime/delivered.json` after Docker setup, or `.runtime/callbacks.json` for a direct IRIS export. When omitted, Sam labels the built-in replay **Recorded callbacks**. Refresh a configured feed by regenerating the report and restarting the reader.

## Install the SCO component with IPM

Download the [IPM archive](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.3/sam-in-slack-1.1.3.tgz) to the IRIS host. Its SHA-256 is `a033c106325470042822a955a0062fab26e3b885c68292824bd5f0ff1db373a6`. From the SC terminal run `zpm "load /tmp/sam-in-slack-1.1.3.tgz"` with the actual file path. Loading the 1.1.0 archive on a disposable SCO instance restored all four profiles. The 1.1.3 archive contains the same callback class and updates only the module version.

Local Docker setup already loads [module.xml](../module.xml) using `zpm "load /tmp/sam-ipm"`. Use a separate disposable SCO Community 2026.1-1.7.3 installation with IPM enabled in SC and the Dec 11 contest tables populated for the registry path. In an SC terminal, check the repository list. Add the community repository only if missing.

```objectscript
zpm "repo -list"
zpm "repo -n community -remote -url https://pm.community.intersystems.com/ -publish 0"
zpm "search sam-in-slack"
zpm "install sam-in-slack"
```

If the registry does not yet list this release, use the archive above. The module installs the SCO calculation only. The Slack client runs under Node.js. Verify either installation with this single-record example in SC:

```objectscript
set sample=[{"supplier":"SUP-0002","shipment":"e437833e-3478-435c-b480-dc419452a2b7","requested":"2026-11-21T09:15:00","replied":"2026-11-21T09:30:00"}]
write ##class(SamSlack.Callbacks).Report(sample.%ToJSON()),!
```

Expect Golden Oven Bakery, one call, one response within 30 minutes, zero unanswered and a median of 15 minutes.

## Two file adapters with PyProd

[Community Opportunity DPI-I-1077](https://ideas.intersystems.com/ideas/DPI-I-1077) asks for working examples of incoming and outgoing PyProd adapters. The [production definition](../pyprod/dispatch.py) connects two external file locations. It lets an operator send the SCO aggregate to a Slack host that has no database credentials. Only the aggregate crosses this boundary.

### Verify the backup decision

**Whom should the next shift call?** WarehouseExport consumes a JSON scorecard with four supplier profiles from 64 simulated callbacks. SlackInbox delivers it to the read-only preview. The scores track reply speed. No supplier capacity file, Sheets bridge or issue write is involved.

Hold the shipment list and stock constant. Jordan claims the first call and records No ETA. Riley opens the Monday brief. Both people should see the same backup in Follow-up and the brief. When Jordan later records a promise of 20, the request drops by 20 and the ready count stays at 117.

| Delivered file | Golden Oven replies within 30 minutes | No ETA | After 20 promised |
| --- | ---: | --- | --- |
| delivered.json | 13/16 | Golden Oven, 50 packs | Golden Oven, 30 packs |
| delivered-outage.json | 0/16 | Harvest Hollow, 50 packs | Harvest Hollow, 30 packs |

The [offline replay](../test/callbacks.test.ts) creates each scorecard from the recorded events and launches the [same decision check](../scripts/check-callbacks.ts) used after delivery. It uses a local snapshot and simulated members. Run it from the repository root with Node 24.

```sh
npm ci
node --test --test-name-pattern="replay both PyProd" test/callbacks.test.ts
```

The offline test starts at the reader. To verify the actual inbound and outbound adapters, use the Docker path below. [Installation transcript](clean-install.md) covers both deliveries and the partial promise.

### Run the file adapters

On main, run `./scripts/setup-sco.sh --docker` on a fresh x86-64 Linux host. The earlier `--docker --pyprod` spelling still works. The installer checks the contents and recommendations from both deliveries before starting the preview with `delivered.json`. It stops on a failed transfer or score check. Rerun the installer to regenerate both batches.

For an explicit direct IRIS export use `./scripts/setup-sco.sh --docker --direct`. For subsequent Compose commands in that mode set `SAM_SCORECARD=callbacks.json`. Without an override Compose selects `delivered.json`. The preview reads its file at startup. Recreate the container when changing batches.

For a controlled comparison on the same host, switch the preview between the two verified deliveries. Reload the preview after each command. Choose **Claim call → No ETA → Follow-up**. Both runs show 117 ready. The baseline recommends Golden Oven (13/16). The alternate simulates no replies from Golden Oven and recommends Harvest Hollow (10/16). No shipment or inventory changes. Restore the normal feed with the second command.

```sh
SAM_SCORECARD=delivered-outage.json docker compose up -d --force-recreate --wait preview
SAM_SCORECARD=delivered.json docker compose up -d --force-recreate --wait preview
```

A local Slack listener can read either file with `SAM_CALLBACK_FILE=.runtime/delivered.json npm run slack` or the corresponding outage filename. The preview displays **IRIS callbacks via PyProd** when reading these deliveries. [Clean installation transcript](clean-install.md).

To test the transfer separately on the disposable Docker installation run the [bridge check](../scripts/check-bridge.sh) from the project root. It requires the unused, interoperability-enabled USER namespace in the supplied image. It leaves the active SC production alone.

```bash
./scripts/check-bridge.sh
```

1. The check verifies the PyProd 0.2.0 wheel checksum, loads the production into USER and starts SamBridge.Dispatch. It stops if another production is active there.
2. WarehouseExport uses the inbound file adapter to consume a uniquely named JSON file in `/tmp/sam-bridge/in/`. Only submit a copy. The adapter removes the input after taking it.
3. SlackInbox uses the outbound file adapter to write the scorecard to `/tmp/sam-bridge/out/`. IRIS adds a timestamp. The check uses the current batch name and compares the delivered content byte for byte.
4. A fresh Sam process reads that delivered file, verifies all four scores, and exercises the same follow-up handler as the bot. The check stops its own production. To use the output next time the real listener starts, set `SAM_CALLBACK_FILE=.runtime/delivered.json`.

The check uses local inboxes in the isolated container to demonstrate the exchange. It never posts to Slack. The [PyProd SDK](https://github.com/intersystems/pyprod) defines the production and IRIS provides the file adapters.
