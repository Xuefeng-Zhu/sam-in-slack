#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dc() { docker compose -p samdispatch -f .runtime/sco-mcp/compose.yaml "$@"; }
test -s .runtime/callbacks.json
wheel=.runtime/pyprod.whl
curl -fsSL --retry 2 https://files.pythonhosted.org/packages/6f/4f/78be7dfd8b45d903f4778bc8a251f1e1ebe1ed361427436ab49b7ea762b0/intersystems_pyprod-0.2.0-py3-none-any.whl -o "$wheel"
echo "843b6384d3fbb04462795c83d6638e400d60fcc383c64e9d0dd3a1acf391243b  $wheel" | sha256sum -c -
dc cp "$wheel" sco:/tmp/sam-pyprod.whl
dc cp pyprod/dispatch.py sco:/tmp/dispatch.py
dc exec -T sco sh -ec 'mkdir -p /tmp/sam-bridge/in /tmp/sam-bridge/out; python3 -m zipfile -e /tmp/sam-pyprod.whl /tmp/sam-sdk'

dc exec -T sco iris session IRIS -U USER <<'IRIS' | tee .runtime/sam-bridge.log
if ##class(Ens.Director).IsProductionRunning() write "Another production is running" halt
do ##class(%SYS.Python).Shell()
import sys
sys.path.insert(0,"/tmp/sam-sdk")
from intersystems_pyprod import _parser
_parser.main(["/tmp/dispatch.py"])
quit()
set sc=##class(Ens.Director).StartProduction("SamBridge.Dispatch") do $system.Status.DisplayError(sc) if sc write "BRIDGE RUNNING",!
halt
IRIS
grep -q '^BRIDGE RUNNING' .runtime/sam-bridge.log
stop() {
  dc exec -T sco iris session IRIS -U USER <<'IRIS'
if ##class(Ens.Director).GetActiveProductionName()="SamBridge.Dispatch" do $system.Status.DisplayError(##class(Ens.Director).StopProduction(10))
halt
IRIS
}
trap stop EXIT
grep -q 'Load finished successfully' .runtime/sam-bridge.log
batch="scores-$(date +%s)-$$.json"
dc cp .runtime/callbacks.json "sco:/tmp/sam-bridge/in/$batch"
dc exec -T sco sh -ec '
  for i in $(seq 1 40); do
    for f in /tmp/sam-bridge/out/"$1"*; do
      if test -s "$f"; then cat "$f"; exit 0; fi
    done
    sleep 1
  done
  exit 1
' sh "$batch" > .runtime/delivered.tmp
cmp .runtime/callbacks.json .runtime/delivered.tmp
mv .runtime/delivered.tmp .runtime/delivered.json
docker compose run --rm --no-deps -T -v "$PWD/.runtime/delivered.json:/sam/inbox.json:ro" -e SAM_CALLBACK_FILE=/sam/inbox.json preview node scripts/check-callbacks.ts
echo "PyProd delivered the verified scorecard to the Slack inbox."
