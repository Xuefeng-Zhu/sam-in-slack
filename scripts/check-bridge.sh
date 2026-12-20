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
# Keep the original observations and export intact. The comparison batch simulates
# losing all Golden Oven replies and is scored by the same Embedded Python method.
dc exec -T sco python3 - <<'PYTHON'
import json
with open("/tmp/sam-callbacks.json") as source:
    events = json.load(source)
for event in events:
    if event["supplier"] == "SUP-0002":
        event["replied"] = None
with open("/tmp/sam-outage.json", "w") as out:
    json.dump(events, out)
PYTHON
dc exec -T sco iris session IRIS -U SC <<'IRIS' > .runtime/outage.log
set file=##class(%Stream.FileCharacter).%New()
do file.LinkToFile("/tmp/sam-outage.json")
write !,"SAMRESULT=",##class(SamSlack.Callbacks).Report(file.Read(32000)),!
halt
IRIS
sed -n 's/^SAMRESULT=\(\[.*\]\).*/\1/p' .runtime/outage.log > .runtime/outage.json
test -s .runtime/outage.json

deliver() {
  local input=$1 output=$2 batch="scores-$2-$(date +%s)-$$.json"
  shift 2
  # Publish only fully copied files to the polling adapter.
  dc cp ".runtime/$input.json" "sco:/tmp/sam-bridge/$batch"
  dc exec -T sco sh -ec '
    mv "/tmp/sam-bridge/$1" /tmp/sam-bridge/in/
    for i in $(seq 1 40); do
      for f in /tmp/sam-bridge/out/"$1"*; do
        if test -s "$f"; then cat "$f"; exit 0; fi
      done
      sleep 1
    done
    exit 1
  ' sh "$batch" > ".runtime/$output.tmp"
  cmp ".runtime/$input.json" ".runtime/$output.tmp"
  mv ".runtime/$output.tmp" ".runtime/$output.json"
  SAM_SCORECARD="$output.json" docker compose run --rm --no-deps -T preview node scripts/check-callbacks.ts "$@"
}
deliver callbacks delivered
deliver outage delivered-outage --outage
echo "Both PyProd deliveries verified. Use delivered.json for the normal shift."
