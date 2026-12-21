# Image dùng chung cho 5 service (Cloud Run hoặc Render). Build từ GỐC repo:
#   docker build -f backend/Dockerfile --build-arg SERVICE=ledger -t ledger-service .
# Gói khác (vd gateway cho Render): --build-arg PACKAGE=@gombill/api-gateway
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-slim AS build
ARG SERVICE
ARG PACKAGE=@gombill/${SERVICE}-service
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "${PACKAGE}..."
RUN pnpm turbo run build --filter="${PACKAGE}"
RUN pnpm --filter "${PACKAGE}" deploy --prod --legacy /out

FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 8080
ENV PORT=8080
CMD ["node", "dist/main.js"]
