import type { ServiceName } from '@gombill/contracts';

/** Cổng local của từng service — khớp defaultPort trong app.module.ts và .env.example. */
export const LOCAL_PORTS: Record<ServiceName, number> = {
  identity: 3001,
  group: 3002,
  expense: 3003,
  ledger: 3004,
  notification: 3005,
};

export const GATEWAY_PORT = Number(process.env.GATEWAY_PORT ?? 3000);
