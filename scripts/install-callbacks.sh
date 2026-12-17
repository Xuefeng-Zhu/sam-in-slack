#!/usr/bin/env bash
# Run only against the isolated backend installed by setup-sco.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
dc() { docker compose -p samdispatch -f .runtime/sco-mcp/compose.yaml "$@"; }
dc exec -T sco mkdir -p /tmp/sam-ipm
dc cp module.xml sco:/tmp/sam-ipm/module.xml
dc cp iris sco:/tmp/sam-ipm/
dc cp data/callbacks.json sco:/tmp/sam-callbacks.json
dc exec -T sco iris session IRIS -U SC <<'IRIS' | tee .runtime/sam-ipm.log
zpm "load /tmp/sam-ipm"
write !,"SAMRESULT=",##class(SamSlack.Callbacks).Demo(),!
halt
IRIS
grep -q 'Activate SUCCESS' .runtime/sam-ipm.log
sed -n 's/^SAMRESULT=\(\[.*\]\).*/\1/p' .runtime/sam-ipm.log > .runtime/callbacks.tmp
grep -q 'Cocoa Ridge' .runtime/callbacks.tmp
mv .runtime/callbacks.tmp .runtime/callbacks.json
