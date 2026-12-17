# Holiday Rush in Tableau

[Open the interactive report](https://public.tableau.com/app/profile/frank.zhu7691/viz/SaminSlack-HolidayRushsuppliercallsandblockedorders/HolidayRush) · [Download the extract source](Followup.csv) · [Try Sam](https://xuefeng-zhu.github.io/sam-in-slack/)

## Two decisions

* **Can we release Monday’s orders?** In Lot decision, leave only Hold gingerbread selected. Even if all 50 extra candy cane packs arrive, seven baskets still lack gingerbread. Clearing the lot brings that count to zero.
* **Who can give us an ETA quickly?** Use Supplier to compare Golden Oven and Cocoa Ridge. Of 16 simulated calls each, they answered 13 and 5 within 30 minutes. Cocoa Ridge has the higher historical on-time rate (67% vs 56.5%). A fast response is useful when the first call gets no ETA. It does not guarantee delivery.

| Usable extra packs | Ready if clear | Ready on hold | Blocked if clear | Blocked on hold |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 117 | 116 | 23 | 24 |
| 20 | 127 | 124 | 13 | 16 |
| 50 | 140 | 133 | 0 | 7 |

## Rebuild the extract

The [exporter](../scripts/tableau.ts) queries SCO for lot eligibility, replenishment simulations and supplier performance and joins the [callback scores](../docs/callbacks.md). The published report uses a static CSV extract from the contest snapshot. No user data or server credentials are included.

After [Docker setup](../README.md#run-sam-and-sco-with-docker), run these commands from the project root to export directly from SCO with the IRIS scores and compare it with the published input.

```bash
docker compose exec -T preview node scripts/tableau.ts --live --stdout > .runtime/Followup.csv
cmp .runtime/Followup.csv bi/Followup.csv
```

With Node 24 and `npm ci`, use `node scripts/tableau.ts --stdout` for replay or add `--live` for the public SCO endpoint. All three exports produced SHA-256 `9ff7901bb7c6baac1d6c4d34db2cfb46ee11c83b6d79ed0b3749d16a3597cc3a`.

Each row represents one of four possible suppliers for one of six warehouse scenarios. These are alternatives. Summing rows would count the same orders or calls repeatedly. The first sheet groups by usable packs and lot decision and displays MAX(Orders blocked). The second groups by supplier and displays MAX(Synthetic replies within 30 min) and AVG(On time receipts pct). The two filters operate independently. Changing supplier does not change how many orders the same quantity of usable stock can cover.
