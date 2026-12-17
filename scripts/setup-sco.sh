#!/usr/bin/env bash
# Provision the contest backend only when explicitly run on a disposable Linux host.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $(uname -sm) != "Linux x86_64" ]]; then
  echo "The SCO container needs x86-64 Linux. Use npm start for replay on this machine." >&2
  exit 1
fi
docker compose version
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
SCO_URL=http://127.0.0.1:52773/rush/mcp SCO_PASSWORD="${SCO_PASSWORD:-SYS}" npm run check:live
echo 'For the local preview, run SCO_URL=http://127.0.0.1:52773/rush/mcp SCO_PASSWORD=SYS npm start'
