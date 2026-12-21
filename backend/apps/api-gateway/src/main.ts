/**
 * api-gateway — thay Cloud API Gateway khi deploy ngoài GCP (Render). Chỉ định tuyến: /v1/* → service theo
 * contracts/routes.ts; route không có trong hợp đồng (kể cả /internal/*) trả 404. Không kiểm tra token vì
 * FirebaseAuthGuard của từng service đã xác thực Firebase ID token.
 */
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { matchRoute } from '@gombill/contracts';
import { forwardHeaders, loadTargets } from './targets.js';

const targets = loadTargets(process.env);
const port = Number(process.env.PORT ?? 3000);
const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS ?? 30_000);

function problem(res: ServerResponse, status: number, title: string, code: string, detail?: string) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'content-type': 'application/problem+json; charset=utf-8' });
  res.end(JSON.stringify({ type: 'about:blank', title, status, code, ...(detail ? { detail } : {}) }));
}

function log(fields: Record<string, unknown>) {
  console.log(JSON.stringify({ severity: 'INFO', component: 'api-gateway', ...fields }));
}

function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://gateway');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end('{"ok":true}');
  }
  const route = matchRoute(req.method ?? 'GET', url.pathname);
  if (!route) return problem(res, 404, 'Không có route', 'NOT_FOUND');

  const target = targets[route.service];
  const started = Date.now();
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = send(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || undefined,
      method: req.method,
      path: `${target.pathname.replace(/\/$/, '')}${url.pathname}${url.search}`,
      headers: forwardHeaders(req.headers, target, req.socket.remoteAddress),
      timeout: UPSTREAM_TIMEOUT_MS,
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
      up.on('end', () =>
        log({ method: req.method, path: url.pathname, service: route.service, status: up.statusCode, ms: Date.now() - started }),
      );
    },
  );
  upstream.on('timeout', () => upstream.destroy(new Error(`quá ${UPSTREAM_TIMEOUT_MS}ms`)));
  upstream.on('error', (e) => {
    log({ method: req.method, path: url.pathname, service: route.service, error: e.message });
    problem(res, 502, `${route.service}-service không phản hồi`, 'INTERNAL', e.message);
  });
  req.pipe(upstream);
}

const server = createServer(handle);
server.listen(port, '0.0.0.0', () => {
  log({ message: `api-gateway lắng nghe cổng ${port}`, targets: Object.fromEntries(Object.entries(targets).map(([s, u]) => [s, u.origin])) });
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
