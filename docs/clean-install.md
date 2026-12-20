# Docker installation with PyProd · December 20, 2026

[Sam in Slack source tested on main](https://github.com/Xuefeng-Zhu/sam-in-slack/tree/e1a7b4253bd8f05f1c9645ab20e119f8b5fa7a82) · [Transfer script](../scripts/check-bridge.sh) · [Decision checks](../scripts/check-callbacks.ts)

On disposable x86-64 Linux, the default Docker installer ran the IRIS inbound and outbound file adapters. The first JSON batch selected Golden Oven. With Golden Oven silent, the second selected Harvest Hollow. Both kept 117 orders ready. Promising 20 packs reduced the follow-up request from 50 to 30. The installer compared each delivery byte for byte with its IRIS export before starting the preview.

## Reproduce the check

Use the [Docker prerequisites](../README.md#run-sam-and-sco-with-docker) and a fresh checkout of the tested commit. Run the commands at the repository root. This exercises the local preview without Slack credentials. The public browser replay and the hosted Slack service are separate.

```sh
./scripts/setup-sco.sh --docker
docker compose exec -T preview printenv SAM_SCORECARD
cmp .runtime/callbacks.json .runtime/delivered.json
cmp .runtime/outage.json .runtime/delivered-outage.json
SAM_SCORECARD=delivered-outage.json docker compose up -d --force-recreate --wait preview
docker compose exec -T preview node scripts/check-callbacks.ts --outage
docker compose up -d --force-recreate --wait preview
docker compose exec -T preview node scripts/check-callbacks.ts
```

## Selected output

The timestamps are UTC. Build progress and container lifecycle logs are omitted. The harness checked the mounted filename and printed it after the preview passed.

```text
Sun Dec 20 19:51:28 UTC 2026
Linux x86_64
Docker Compose version v2.39.4
Python 3.9.25
BRIDGE RUNNING
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Golden Oven Bakery · 50 requested, then 30 after a 20-pack promise · 117 ready
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Harvest Hollow Nut Co. · 50 requested, then 30 after a 20-pack promise · 117 ready
Both PyProd deliveries verified. Use delivered.json for the normal shift.
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Golden Oven Bakery · 50 requested, then 30 after a 20-pack promise · 117 ready
Verified all five tools. Monday starts at 117 ready. With 50 packs and a hold: 133 ready.
20 packs · ship-date priority 127 · SCO Sheets 129
Verified 117 from stock, 116 with hold, 133 with delivery and hold, 140 after clearance. Handoff, simulation isolation and origin checks passed.
Default mounted scorecard: delivered.json
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Harvest Hollow Nut Co. · 50 requested, then 30 after a 20-pack promise · 117 ready
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Golden Oven Bakery · 50 requested, then 30 after a 20-pack promise · 117 ready
Sun Dec 20 19:54:42 UTC 2026
```

## Clean install from v1.1.2

[Tagged source](https://github.com/Xuefeng-Zhu/sam-in-slack/tree/v1.1.2) · [Installation log, Friday REST response and local closure receipt](https://github.com/Xuefeng-Zhu/sam-in-slack/releases/download/v1.1.2/verification.txt)

On a fresh disposable x86-64 Linux host with the Docker prerequisites in the README, run the following. The last command performs one real write to the disposable SCO installation. It records a simulated inspector passing the Monday check and closes the seeded Monday humidity issue through Sam. Never run that step on a shared warehouse. No Slack tokens are needed.

```bash
git clone --branch v1.1.2 --depth 1 https://github.com/Xuefeng-Zhu/sam-in-slack.git
cd sam-in-slack
git rev-parse HEAD
./scripts/setup-sco.sh --docker --pyprod
docker compose exec -T preview printenv SAM_SCORECARD
docker compose exec -T preview node scripts/check-disposable.ts --disposable
```

Friday's REST lookup should return 93 units of PART004 expiring January 4. Monday's cutoff excludes that batch. The final line prints the local issue ID and status only after Sam checks the server reply and confirms Monday disappeared from the open list. IDs differ by installation.

## Earlier main-branch run · December 17, 2026

A fresh x86-64 Linux host ran Docker Compose 2.39.4 with a new SCO database. The input was the [1.1.1 source](https://github.com/Xuefeng-Zhu/sam-in-slack/tree/7ee4f72680cb7c1772f5d13734a2ef015125419f) with the eight files identified by SHA-256 below. The host used contest data only and was destroyed after verification. No Slack token was present.

To reproduce on a fresh disposable host, clone the current repository and run these commands from the checkout.

```bash
./scripts/setup-sco.sh --docker --pyprod
docker compose exec -T preview printenv SAM_SCORECARD
```

The first transfer carries the original scores. The second removes every Golden Oven response in a separate synthetic input, recomputes the scores in SC and delivers them through both file adapters. Both test sessions first claim the call and record **No ETA**. Only the backup changes. The running preview uses the original delivered scores. Open **Follow-up** to see the source.

## Selected terminal output

The installation and verification ran for 162 seconds after prerequisites and source staging. Repeated progress output and the individual container build steps are omitted.

```text
Thu Dec 17 18:42:12 UTC 2026
a20dffc977acfdb9ef2a397cb971c82427c731cf1e024cd0715f572031108c84  compose.yaml
400e33d4e961b015ac9eb43f1ce54030aa23c0b858aeaf8b789ecbed62631b72  scripts/check-bridge.sh
afe7806ba0895a72360b61a970ea26270d9adc14a8d95deec77478637022d987  scripts/check-callbacks.ts
d3b68b103bbefbc657a3a3ec6c791158082fa1e23bfd0c6d37896173a9a3e29a  scripts/check-preview.ts
6aec6eed3d43c04bb5e814b5b0a2258f9db393a975967ede7de9be65b910ff47  scripts/setup-sco.sh
cbb621c97e6049dad47cf0c1b6a1d1c3d597c69cf88101be952aa2840bc42239  src/feed.ts
3eeafbc713735683a0d02d6ad03647dcae1ffe625bfc23de984a47753b71d440  src/sam.ts
aa6dfb9d6f64cfb089f12fec746ebd8b07c4d01606f3f20a356dd6f304d03073  test/sam.test.ts
Docker Compose version v2.39.4
Docker Compose version v2.39.4
[SC|sco-mcp]	Activate SUCCESS
[SC|sam-in-slack]	Activate SUCCESS
BRIDGE RUNNING
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Golden Oven Bakery · 117 ready
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Harvest Hollow Nut Co. · 117 ready
Both PyProd deliveries verified. Use delivered.json for the normal shift.
IRIS callbacks via PyProd · 4 profiles verified · No ETA → Try Golden Oven Bakery · 117 ready
Verified all five tools. Monday starts at 117 ready. With 50 packs and a hold: 133 ready.
 Container sam-review-preview-1  Healthy
20 packs · ship-date priority 127 · SCO Sheets 129
SCO MCP · LOC-WARE-001 · Dec 11 snapshot
Verified 117 from stock, 116 with hold, 133 with delivery and hold, 140 after clearance. Handoff, simulation isolation and origin checks passed.
Sam in Slack at http://127.0.0.1:4178/
delivered.json
Thu Dec 17 18:44:54 UTC 2026
 
exit 0
```
