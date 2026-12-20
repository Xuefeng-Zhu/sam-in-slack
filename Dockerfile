# Developer Cloud init method SC:##class(SamSlack.Cloud).Init()
FROM node:24.14.1-bookworm-slim@sha256:b506e7321f176aae77317f99d67a24b272c1f09f1d10f1761f2773447d8da26c AS build
WORKDIR /sam
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json LICENSE ./
COPY src ./src
COPY scripts ./scripts
COPY test ./test
COPY data ./data
COPY web ./web
RUN npm test && npm run build && npm run demo && npm prune --omit=dev --no-audit --no-fund

FROM containers.intersystems.com/intersystems/supplychainorchestrator-community:2026.1-1.7.3
LABEL org.opencontainers.image.source="https://github.com/Xuefeng-Zhu/sam-in-slack" \
      org.opencontainers.image.version="1.1.5"
ENV SNAPSHOT_DATE=2026-12-11 HUMIDITY_THRESHOLD=75 WEATHER_URL=builtin RUSH_PUBLIC=1 RUSH_READ_ONLY=1
USER root
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /sam/node_modules /sam/node_modules
COPY --from=build /sam/outputs/Sam-in-Slack.html /sam/replay.html
COPY package.json /sam/
COPY src /sam/src
COPY scripts/verify.ts scripts/check-callbacks.ts /sam/scripts/
COPY data /sam/data
COPY cloud/start.mjs /sam/cloud/
COPY module.xml /sam-ipm/
COPY iris /sam-ipm/iris
COPY cloud/Cloud.cls /sam-ipm/iris/SamSlack/
COPY cloud/build.script /tmp/build.script
COPY cloud/httpd-local.conf /usr/irissys/httpd/conf/httpd-local.conf
RUN mkdir -p /data /dataset /rush /sam/.runtime \
 && /usr/local/bin/node --version && /usr/local/bin/node --check /sam/cloud/start.mjs \
 && curl -fsSL --retry 3 https://pm.community.intersystems.com/download/sco-mcp/-/sco-mcp-1.2.0.tgz -o /tmp/rush.tgz \
 && echo "2edac424f486bf8722276dbcfe5854d4a1d3305adf8223597a8648907f508868  /tmp/rush.tgz" | sha256sum -c - \
 && tar -xzf /tmp/rush.tgz -C /rush ./module.xml ./src \
 && curl -fsSL --retry 3 https://github.com/isc-chlangle/sc-developer-contest-setup/archive/90f15b90705043aab2cd79092db925acc3604a62.tar.gz -o /tmp/dataset.tgz \
 && tar -xzf /tmp/dataset.tgz -C /dataset --strip-components=2 sc-developer-contest-setup-90f15b90705043aab2cd79092db925acc3604a62/dataset \
 && curl -fsSL --retry 3 https://pm.community.intersystems.com/packages/zpm/0.10.11/installer -o /tmp/zpm.xml \
 && echo "dd992e92e0958c5cbcb304d7cb73abece561a1b35e76bf1e83746e5fdc070908  /tmp/zpm.xml" | sha256sum -c - \
 && sed -i 's/^    set body=""$/    if (%request.CgiEnvs("REMOTE_ADDR")="127.0.0.1")=0 set %response.Status="403 Forbidden" quit 1\n    set body=""/' /rush/src/Rush/API.cls \
 && grep -Fq 'REMOTE_ADDR' /rush/src/Rush/API.cls \
 && cp /sam/data/callbacks.json /tmp/sam-callbacks.json \
 && cp /sam/replay.html /rush/src/index.html \
 && rm -f /tmp/rush.tgz /tmp/dataset.tgz \
 && chown -R irisowner:irisowner /data /dataset /rush /sam-ipm /sam/.runtime /tmp/zpm.xml /tmp/build.script /usr/irissys/httpd/conf/httpd-local.conf \
 && chmod 700 /sam/.runtime
USER irisowner
RUN iris start IRIS quietly \
 && for i in $(seq 1 180); do echo 'write ##class(Ens.Director).IsProductionRunning()_"ready" halt' | iris session IRIS -U SC 2>/dev/null | grep -q 1ready && break; sleep 2; done \
 && iris session IRIS -U %SYS < /tmp/build.script | tee /tmp/build.log \
 && grep -q '^SAM IMAGE READY' /tmp/build.log \
 && sed -n 's/^SAMRESULT=\(\[.*\]\).*/\1/p' /tmp/build.log > /sam/.runtime/callbacks.json \
 && cd /sam && /usr/local/bin/node scripts/check-callbacks.ts .runtime/callbacks.json \
 && curl -fsS --max-time 30 http://127.0.0.1:52773/rush/ -o /tmp/sam-index.html \
 && test "$(wc -c < /tmp/sam-index.html)" -gt 1000000 \
 && SCO_URL=http://127.0.0.1:52773/rush/mcp /usr/local/bin/node scripts/verify.ts \
 && iris stop IRIS quietly
EXPOSE 52773
