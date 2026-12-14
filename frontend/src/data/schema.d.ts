/**
 * FILE SINH TỰ ĐỘNG — KHÔNG SỬA TAY.
 *
 * Sinh lại bằng:
 *   pnpm gen:openapi                     # backend: contracts → backend/infra/gateway/openapi.yaml
 *   pnpm --filter @gombill/mobile gen:api  # frontend: openapi.yaml → file này
 *
 * Bản đang commit là chỗ giữ chỗ cho tới lần sinh đầu tiên; CI (frontend.yml) sẽ báo
 * nếu file này lệch với openapi.yaml.
 */
export interface paths {}
export interface components {}
export type operations = Record<string, never>;
