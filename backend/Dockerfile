# Image Cloud Run dùng chung cho 5 service. Build từ GỐC repo:
#   docker build -f backend/Dockerfile --build-arg SERVICE=ledger -t ledger-service .
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-slim AS build
ARG SERVICE
RUN npm install -g pnpm@12
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@gombill/${SERVICE}-service..."
RUN pnpm turbo run build --filter="@gombill/${SERVICE}-service"
RUN pnpm --filter "@gombill/${SERVICE}-service" deploy --prod --legacy /out

FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 8080
ENV PORT=8080
CMD ["node", "dist/main.js"]
