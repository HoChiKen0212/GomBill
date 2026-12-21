import type { ServiceName } from '@gombill/contracts';

export type AppEnv = 'local' | 'dev' | 'prod';

export interface ServiceConfig {
  serviceName: ServiceName;
  port: number;
  env: AppEnv;
  projectId: string;
  /** Firestore named database của service, mặc định `<service>-db` (ADR-03). */
  databaseId: string;
  /** Tên miền deep link: https://gombill.app */
  publicAppUrl: string;
  internalAuth: {
    /** Chỉ bật ở local (emulator) — Pub/Sub emulator không gửi OIDC token. */
    disabled: boolean;
    /** Audience của OIDC token = URL Cloud Run của service. */
    audience: string | undefined;
    /** Email service account được gọi /internal/* (Pub/Sub push, Scheduler). */
    allowedInvokers: string[];
  };
}

export function optionalEnv(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

export function requireEnv(name: string): string {
  const v = optionalEnv(name);
  if (v === undefined) throw new Error(`Thiếu biến môi trường ${name}`);
  return v;
}

export function loadServiceConfig(serviceName: ServiceName, defaultPort: number): ServiceConfig {
  const env = (optionalEnv('APP_ENV', 'local') as AppEnv) ?? 'local';
  const projectId = optionalEnv('GOOGLE_CLOUD_PROJECT') ?? optionalEnv('GCLOUD_PROJECT') ?? 'demo-gombill';
  const disabled = optionalEnv('INTERNAL_AUTH_DISABLED') === 'true';
  if (disabled && env === 'prod') throw new Error('INTERNAL_AUTH_DISABLED không được bật ở prod');

  return {
    serviceName,
    port: Number(optionalEnv('PORT', String(defaultPort))),
    env,
    projectId,
    databaseId: optionalEnv('FIRESTORE_DATABASE_ID', `${serviceName}-db`)!,
    publicAppUrl: optionalEnv('PUBLIC_APP_URL', 'https://gombill.app')!,
    internalAuth: {
      disabled,
      // Render tự đặt RENDER_EXTERNAL_URL (https://<service>.onrender.com) — đúng audience Pub/Sub/Scheduler ký OIDC token
      audience: optionalEnv('INTERNAL_AUTH_AUDIENCE') ?? optionalEnv('RENDER_EXTERNAL_URL'),
      allowedInvokers: (optionalEnv('INTERNAL_ALLOWED_INVOKERS', '') ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  };
}
