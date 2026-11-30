# API 서버와 수집기가 같이 쓰는 이미지. 웹 빌드(apps/web/dist)를 API 서버가 함께 내려준다.
#   API:    기본 CMD
#   수집기: sh -c "cd apps/collector && exec node_modules/.bin/tsx src/run.ts"
FROM node:22-slim

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /app

# 의존성 먼저(레이어 캐시)
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/collector/package.json apps/collector/
COPY packages/schema/package.json packages/schema/
COPY packages/eligibility/package.json packages/eligibility/
COPY packages/db/package.json packages/db/
RUN pnpm install --frozen-lockfile

COPY . .
# 웹은 같은 출처에서 API 를 부르므로 VITE_API_BASE 는 비워 둔다
RUN VITE_TARGET=web pnpm --filter @yh/web build

ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "cd apps/api && exec node_modules/.bin/tsx src/index.ts"]
