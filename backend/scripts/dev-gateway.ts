/**
 * dev-gateway — giả lập Cloud API Gateway ở local (http://localhost:3000):
 * định tuyến theo ROUTES của @gombill/contracts tới đúng service trên localhost:3001..3005.
 * Không kiểm tra token (service tự kiểm tra Firebase ID token qua Auth emulator).
 * Chỉ dùng cho phát triển; production dùng Cloud API Gateway (infra/gateway/api-config.yaml).
 */
import { createServer, request } from 'node:http';
import { matchRoute } from '@gombill/contracts';
import { GATEWAY_PORT, LOCAL_PORTS } from './ports.js';

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = matchRoute(req.method ?? 'GET', url.pathname);
  if (!route) {
    res.writeHead(404, { 'content-type': 'application/problem+json' });
    res.end(JSON.stringify({ type: 'about:blank', title: 'Không có route', status: 404, code: 'NOT_FOUND' }));
    return;
  }
  const port = LOCAL_PORTS[route.service];
  const started = Date.now();
  const upstream = request(
    { host: '127.0.0.1', port, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${port}` } },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
      up.on('end', () =>
        console.log(`${req.method} ${url.pathname} → ${route.service}:${port} ${up.statusCode} ${Date.now() - started}ms`),
      );
    },
  );
  upstream.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'application/problem+json' });
    res.end(JSON.stringify({ type: 'about:blank', title: `${route.service}-service chưa chạy`, status: 502, code: 'INTERNAL', detail: e.message }));
  });
  req.pipe(upstream);
});

server.listen(GATEWAY_PORT, () => {
  console.log(`dev-gateway: http://localhost:${GATEWAY_PORT} → ${Object.entries(LOCAL_PORTS).map(([s, p]) => `${s}:${p}`).join(', ')}`);
});
