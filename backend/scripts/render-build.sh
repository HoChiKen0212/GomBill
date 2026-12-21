#!/usr/bin/env bash
set -euo pipefail

# Build từ gốc monorepo. Lấy bản pnpm đã ghim mà không phụ thuộc Corepack của máy chủ.
manager="$(node -p 'require("./package.json").packageManager')"
services='@gombill/*-service...'
export NODE_ENV=development
npx --yes "$manager" --filter "$services" install --frozen-lockfile
npx --yes "$manager" --filter "$services" run build
node --test backend/scripts/render-gateway.test.mjs
