FROM node:24-bookworm-slim AS build
WORKDIR /sam
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY test ./test
COPY data ./data
COPY web ./web
RUN npm test && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /sam
ENV NODE_ENV=production
COPY --from=build /sam/node_modules ./node_modules
COPY --from=build /sam/web/dist ./web/dist
COPY --from=build /sam/src ./src
COPY --from=build /sam/scripts ./scripts
COPY --from=build /sam/data ./data
COPY package.json ./
USER node
CMD ["node", "src/preview.ts"]
