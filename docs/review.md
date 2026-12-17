# Review Sam in Slack

Start with the [setup paths](../README.md#choose-a-review-path). The Slack app and preview use the same [command parser](../src/commands.ts), [decision logic](../src/sam.ts) and [ownership checks](../src/shift.ts). Slack stores events in [SQLite](../src/sqlite.ts). The preview starts a fresh [simulation](../src/simulation.ts) per session. It never sends a Slack message or writes an SCO issue.

## Who gets the second call?

In the [online replay](https://xuefeng-zhu.github.io/sam-in-slack/), claim the call, choose **No ETA** and open **Follow-up**. Cocoa Ridge is the first call because its shipment is overdue. Golden Oven is the fallback because it responded quickly in 13 of 16 simulated calls. Try **Expect 20** instead and check the remaining request drops to 30 packs. See [the original dataset, IPM check and PyProd transfer](callbacks.md).

In the [Tableau report](https://public.tableau.com/app/profile/frank.zhu7691/viz/SaminSlack-HolidayRushsuppliercallsandblockedorders/HolidayRush), deselect **Clear gingerbread**. The three orange bars should show 24, 16 and 7 blocked orders. Then select two suppliers and compare their reply counts with their on-time delivery rates. See [data and reproduction](../bi/README.md).

## Monday’s dispatch decision

Use the supplied Dec 11, 2026 snapshot at LOC-WARE-001. The ship date is Dec 14. All figures count complete orders, using committed ship date and order ID.

| Action | Ready from usable stock | Ready if promised packs arrive | What to verify |
| --- | ---: | ---: | --- |
| Start fresh | 117 | — | The first call is Cocoa Ridge. A shipment of 440 packs is two days overdue. |
| Jordan chooses **Claim call → Expect 50** | 117 | 140 | The team needs 50 usable packs. A promise leaves on-hand inventory unchanged. |
| Switch to Riley. Choose **Claim inspection → Flag hold → Shift dashboard** | 116 | 133 | The first eligible gingerbread lot is held. The active hold costs one order now and seven after the delivery. |
| Select **Inspect → Reopen inspection → Passed → Shift dashboard** | 117 | 140 | An inspection pass lifts the hold. The expected packs are still conditional. |

**Why the loss changes.** Before the delivery, most of the affected baskets are already blocked by the candy cane shortage. After the delivery, seven orders would depend on the gingerbread lot. Adding the losses independently would double-count blocked orders.

## Follow each result into SCO

Run the Docker path for these local endpoints. Use the starter account only inside the isolated SCO installation. The gateway listens at `http://127.0.0.1:52773`. The links below identify the pinned dependency used by the installer.

| Contest task | Try in Sam | Verify in the SCO installation |
| --- | --- | --- |
| Supplier performance | `/sam rates` shows 169 of 304 on time for North Pole (55.6%). `/sam calls` ranks Cocoa Ridge first by the potential gain of 23 complete orders. | [Supplier KPI](https://github.com/Xuefeng-Zhu/sco-mcp/blob/9950f1372e3ac66295ab3f3f90287aed64151a6b/src/Rush/SupplierKPI.cls) and `GET /rush/api/supplier_on_time` |
| Next-expiring lot | `/sam lot PART004 today` then **Check Monday**. The 93-unit lot expiring Jan 4 is excluded on Dec 14, when exactly 21 days remain. The next eligible lot contains 50 units expiring Jan 14. | [REST routes](https://github.com/Xuefeng-Zhu/sco-mcp/blob/9950f1372e3ac66295ab3f3f90287aed64151a6b/src/Rush/API.cls) and `GET /rush/api/next_lot?product=PART004&location=LOC-WARE-001&today=2026-12-14` |
| Humidity alerts | `/sam humidity` shows three high days with open issues in a fresh install. The peak is 89%. Exactly 75% does not trigger an alert. | [Weather ingestion](https://github.com/Xuefeng-Zhu/sco-mcp/blob/9950f1372e3ac66295ab3f3f90287aed64151a6b/src/Rush/Weather.cls), `GET /rush/api/humidity_risk` and `GET /rush/api/list_issues` |
| Warehouse dashboard | `/sam dashboard` combines the supplier KPI and peak humidity with task owners, lot status, current readiness and a conditional supply plan. | [Native DeepSee dashboard](https://github.com/Xuefeng-Zhu/sco-mcp/blob/9950f1372e3ac66295ab3f3f90287aed64151a6b/src/Rush/Dispatch.cls) and [local viewer instructions](https://github.com/Xuefeng-Zhu/sco-mcp/tree/9950f1372e3ac66295ab3f3f90287aed64151a6b#native-deepsee-dashboard-and-inspections) |

## Check the handoff safeguards

Start a new preview, claim inspection and open **Dispatch alerts**. Advance the clock twice. The first step reminds the owner and the second lets another teammate take over. Switch users and take over the inspection. A previous owner's controls cannot change the new assignment. Pass the inspection and simulate closing the Dec 14 issue. Check that two issues remain open and three days still exceed the threshold.

For real Slack use two members in the same private channel. Enter `/sam log` as each person before claiming the same task. The first claim succeeds. The second person sees the current owner when they try the stale button. Release the test claim when finished. A private response is visible only to the requester, but anyone in the channel with command access can retrieve the shift log.
