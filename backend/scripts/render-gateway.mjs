import { createServer } from 'node:http';
import { matchRoute, SERVICE_NAMES } from '../packages/contracts/dist/index.js';

// Giữ nguyên đường dẫn nhận Pub/Sub bên trong mỗi ứng dụng Nest.
const internalRoutes = new Map([
  ...SERVICE_NAMES.map((name) => [`/internal/${name}/events`, [name, '/internal/events']]),
  ['/internal/jobs/reconcile', ['ledger', '/internal/jobs/reconcile']],
  ['/internal/jobs/auto-reminders', ['notification', '/internal/jobs/auto-reminders']],
]);

function json(res, status, body) {
  res.writeHead(status, {
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

export function createGateway(handlers, dataEnabled) {
  return createServer((req, res) => {
    const [path] = req.url.split('?', 1);
    if ((req.method === 'GET' || req.method === 'HEAD') && (path === '/' || path === '/healthz')) {
      return json(res, 200, { ok: true, service: 'GomBill', dataEnabled });
    }

    const route = matchRoute(req.method, path);
    const internal = dataEnabled && req.method === 'POST' && internalRoutes.get(path);
    if (!route && !internal) {
      return json(res, 404, { type: 'about:blank', title: 'Không có route', status: 404, code: 'NOT_FOUND' });
    }
    if (!dataEnabled) {
      return json(res, 503, {
        type: 'about:blank', title: 'GomBill chưa kết nối Firebase', status: 503, code: 'SERVICE_UNAVAILABLE',
      });
    }

    // Chỉ nhận Authorization trực tiếp từ client trên Render.
    delete req.headers['x-forwarded-authorization'];
    if (internal) req.url = internal[1] + req.url.slice(path.length);
    handlers.get(internal ? internal[0] : route.service)(req, res);
  });
}
