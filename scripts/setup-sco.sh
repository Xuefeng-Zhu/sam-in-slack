#!/usr/bin/env bash
# Provision the contest backend only when explicitly run on a disposable Linux host.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $(uname -sm) != "Linux x86_64" ]]; then
  echo "The SCO container needs x86-64 Linux. Use npm start for replay on this machine." >&2
  exit 1
fi
if [[ $# -gt 2 || ( $# -gt 0 && $1 != --docker ) || ( $# -eq 2 && $2 != --pyprod && $2 != --direct ) ]]; then
  echo "Usage: ./scripts/setup-sco.sh [--docker [--pyprod | --direct]]" >&2
  exit 2
fi
docker compose version
if [[ ${1:-} == --docker ]]; then
  docker compose build preview
fi
revision=9950f1372e3ac66295ab3f3f90287aed64151a6b
backend=.runtime/sco-mcp
mkdir -p .runtime
if [[ ! -d "$backend/.git" ]]; then
  git clone --no-checkout https://github.com/Xuefeng-Zhu/sco-mcp.git "$backend"
  git -C "$backend" checkout --detach "$revision"
fi
if [[ $(git -C "$backend" rev-parse HEAD) != "$revision" || -n $(git -C "$backend" status --porcelain --untracked-files=no) ]]; then
  echo "The existing SCO checkout differs from the pinned version. Leaving it untouched." >&2
  exit 1
fi
(
  cd "$backend"
  export COMPOSE_PROJECT_NAME=samdispatch
  ./setup.sh
)
./scripts/install-callbacks.sh
if [[ ${1:-} == --docker ]]; then
  if [[ ${2:-} == --direct ]]; then
    export SAM_SCORECARD=callbacks.json
  else
    ./scripts/check-bridge.sh
    export SAM_SCORECARD=delivered.json
  fi
  docker compose run --rm --no-deps preview node scripts/check-callbacks.ts
  docker compose run --rm --no-deps preview node scripts/verify.ts
  docker compose up -d --force-recreate --wait preview
  docker compose exec -T preview node scripts/check-preview.ts
  echo "Sam in Slack at http://127.0.0.1:${SAM_PREVIEW_PORT:-4178}/"
  exit 0
fi
node scripts/check-callbacks.ts .runtime/callbacks.json
SCO_URL=http://127.0.0.1:52773/rush/mcp SCO_PASSWORD="${SCO_PASSWORD:-SYS}" npm run check:live
echo 'For the local preview, run SCO_URL=http://127.0.0.1:52773/rush/mcp SCO_PASSWORD=SYS npm start'
