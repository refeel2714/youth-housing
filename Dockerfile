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
COPY packages/subway/package.json packages/subway/
RUN pnpm install --frozen-lockfile

COPY . .
# 약관·방침의 운영자 정보와 화면에 보이는 버전(fly.toml [build.args] 또는 --build-arg). 비우면 '출시 전 초안'으로 표시
ARG VITE_OPERATOR_NAME=
ARG VITE_CONTACT_EMAIL=
ARG VITE_LEGAL_EFFECTIVE_DATE=
ARG VITE_APP_VERSION=
ENV VITE_OPERATOR_NAME=$VITE_OPERATOR_NAME VITE_CONTACT_EMAIL=$VITE_CONTACT_EMAIL \
    VITE_LEGAL_EFFECTIVE_DATE=$VITE_LEGAL_EFFECTIVE_DATE VITE_APP_VERSION=$VITE_APP_VERSION
# 웹은 같은 출처에서 API 를 부르므로 VITE_API_BASE 는 비워 둔다
RUN VITE_TARGET=web pnpm --filter @yh/web build

ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "cd apps/api && exec node_modules/.bin/tsx src/index.ts"]
