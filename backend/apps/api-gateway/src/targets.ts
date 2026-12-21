import type { ServiceName } from '@gombill/contracts';

export const SERVICES: readonly ServiceName[] = ['identity', 'group', 'expense', 'ledger', 'notification'];

/** Biến môi trường chứa địa chỉ từng service, vd IDENTITY_URL. */
export const envKey = (service: ServiceName) => `${service.toUpperCase()}_URL`;

/**
 * Đọc địa chỉ upstream của 5 service. Chấp nhận URL đầy đủ (https://identity.onrender.com)
 * hoặc `host:port` như Render trả về cho `fromService.property: hostport` (khi đó dùng http trong private network).
 */
export function loadTargets(env: NodeJS.ProcessEnv): Record<ServiceName, URL> {
  const missing: string[] = [];
  const targets = {} as Record<ServiceName, URL>;
  for (const service of SERVICES) {
    const raw = env[envKey(service)]?.trim();
    if (!raw) {
      missing.push(envKey(service));
      continue;
    }
    targets[service] = new URL(/^https?:\/\//.test(raw) ? raw : `http://${raw}`);
  }
  if (missing.length > 0) throw new Error(`Thiếu biến môi trường: ${missing.join(', ')}`);
  return targets;
}

/** Header hop-by-hop không được chuyển tiếp qua proxy (RFC 9110 §7.6.1). */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export function forwardHeaders(
  headers: Record<string, string | string[] | undefined>,
  target: URL,
  clientIp: string | undefined,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && !HOP_BY_HOP.has(k.toLowerCase())) out[k] = v;
  }
  out.host = target.host;
  const prior = headers['x-forwarded-for'];
  const priorStr = Array.isArray(prior) ? prior.join(', ') : prior;
  if (clientIp) out['x-forwarded-for'] = priorStr ? `${priorStr}, ${clientIp}` : clientIp;
  return out;
}
