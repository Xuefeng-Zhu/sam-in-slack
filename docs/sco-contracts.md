# Checking two SCO 2026.1 client contracts

A warehouse integration may validate the published Swagger document before generating client code. These two checks show exactly where that step stops with Swagger Parser 13.1.0. Sam currently uses SCO MCP for its queries, so the demo can still run. The checks read public documentation only. They make no inventory requests and run no scenarios.

## Reproduce from the repository root

Use Node 24, npm and curl. This installs the parser in a temporary directory and leaves the app dependencies unchanged. Run either numbered check independently with the matching file.

```sh
work=$(mktemp -d)
cp scripts/check-sco-contracts.mjs "$work/"
(
  set -eu
  cd "$work"
  npm init -y >/dev/null
  npm install --ignore-scripts --no-audit --no-fund @apidevtools/swagger-parser@13.1.0
  base=https://docs.intersystems.com/supplychain20261/csp/docbook/framework-api
  curl -fsSL "$base/scdata.html" -o scdata.html
  node check-sco-contracts.mjs 98 scdata.html
  curl -fsSL "$base/scsam.html" -o scsam.html
  node check-sco-contracts.mjs 99 scsam.html
)
```

On December 19, 2026 both checks reproduced with Node 24.14.1. The [script](../scripts/check-sco-contracts.mjs) requires a specific failure on the published input and successful validation of a diagnostic copy. Exit zero means the reported behavior reproduced. A changed document, a different error or a fixed reference calls for a fresh review. Keep the original HTML unchanged.

## Inventory response models

[Report 98](https://github.com/intersystems-community/sco-bug-reports/issues/98) · [Data API reference](https://docs.intersystems.com/supplychain20261/csp/docbook/framework-api/scdata.html)

A planner comparing projected inventory against consolidated stock needs the record shape in each successful response. All four GET operations below describe an array whose item definition is absent. The parser cannot resolve the item type for a client handling either the list or a single inventory ID.

| GET collection | GET by ID | Missing 200 response item |
| --- | --- | --- |
| `/predictedinventories` | `/predictedinventories/{invId}` | `PredictedInventory` |
| `/consolidatedinventories` | `/consolidatedinventories/{invId}` | `ConsolidatedInventory` |

The first error names PredictedInventory. Supplying a temporary object definition exposes ConsolidatedInventory. Supplying both lets validation finish. Those empty definitions isolate the broken references. Only the publisher can specify the actual inventory fields.

## Scenario request and results

[Report 99](https://github.com/intersystems-community/sco-bug-reports/issues/99) · [Scenario Analysis reference](https://docs.intersystems.com/supplychain20261/csp/docbook/framework-api/scsam.html)

A planner preparing a what-if request needs to know which identifier to supply, then which fields are mandatory when reading its impact. Here the referenced models exist. Each lists a required key absent from its own properties.

| Parser stops at | Undeclared key | In-memory control |
| --- | --- | --- |
| `POST /scenarioanalysis` body, `ScenarioWithContext` | `uid` | Temporarily declare a string field |
| `ScenarioReport` | Empty string | Remove only the empty entry |
| `ImpactResultItem` | Empty string | Remove only the empty entry |

Each control exposes the next failure. After the third, validation succeeds. This cannot establish whether the server assigns a UID or whether any live request would succeed. The published contract needs to specify those semantics.
