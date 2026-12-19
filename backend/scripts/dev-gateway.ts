/**
 * dev-gateway — giả lập Cloud API Gateway ở local (http://localhost:3000):
 * định tuyến theo ROUTES của @gombill/contracts tới đúng service trên localhost:3001..3005.
 * Không kiểm tra token (service tự kiểm tra Firebase ID token qua Auth emulator).
 * Chỉ dùng cho phát triển; production dùng Cloud API Gateway (infra/gateway/api-config.yaml).
 *
 * Thêm: proxy Storage emulator tại /__storage/o/{path} (xem StorageService trong platform):
 * - PUT  → upload vào emulator (emulator chỉ nhận POST; app PUT giống signed URL thật).
 * - GET  → đọc ảnh bằng API GCS của emulator (storage.rules chặn client đọc trực tiếp).
 * - Trong response JSON của service, URL http://localhost:3000/__storage/... được đổi sang host
 *   mà app đang gọi (vd 192.168.1.20:3000) để điện thoại thật tải được.
 */
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { matchRoute } from '@gombill/contracts';
import { GATEWAY_PORT, LOCAL_PORTS } from './ports.js';

const STORAGE_PREFIX = '/__storage/o/';
const STORAGE_EMULATOR = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199';
const STORAGE_BUCKET = process.env.STORAGE_BUCKET ?? 'demo-gombill.appspot.com';
/** Chỉ các thư mục service cấp URL: hóa đơn, avatar, ảnh chuyển khoản */
const STORAGE_FOLDERS = /^(receipts|avatars|proofs)\/[\w-]+\/[\w-]+\.(jpg|png|heic)$/;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const LOCAL_STORAGE_URL = /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/__storage\/o\//g;

function problem(res: ServerResponse, status: number, title: string, code: string, detail?: string) {
  res.writeHead(status, { 'content-type': 'application/problem+json' });
  res.end(JSON.stringify({ type: 'about:blank', title, status, code, detail }));
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        resolve(null);
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleStorage(req: IncomingMessage, res: ServerResponse, encodedPath: string) {
  let path: string;
  try {
    path = decodeURIComponent(encodedPath);
  } catch {
    return problem(res, 400, 'Đường dẫn ảnh không hợp lệ', 'VALIDATION_FAILED');
  }
  if (!STORAGE_FOLDERS.test(path)) return problem(res, 400, 'Đường dẫn ảnh không hợp lệ', 'VALIDATION_FAILED');
  const bucket = encodeURIComponent(STORAGE_BUCKET);
  const name = encodeURIComponent(path);
  const started = Date.now();
  try {
    if (req.method === 'PUT') {
      const body = await readBody(req, MAX_UPLOAD_BYTES);
      if (!body) return problem(res, 413, 'Ảnh vượt quá 5 MB', 'VALIDATION_FAILED');
      const up = await fetch(`http://${STORAGE_EMULATOR}/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${name}`, {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] ?? 'application/octet-stream' },
        body,
      });
      if (!up.ok) return problem(res, 502, 'Storage emulator từ chối ảnh', 'INTERNAL', await up.text());
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } else if (req.method === 'GET') {
      const down = await fetch(`http://${STORAGE_EMULATOR}/storage/v1/b/${bucket}/o/${name}?alt=media`, {
        headers: { authorization: 'Bearer owner' },
      });
      if (!down.ok) return problem(res, down.status === 404 ? 404 : 502, 'Không đọc được ảnh', 'NOT_FOUND');
      res.writeHead(200, { 'content-type': down.headers.get('content-type') ?? 'application/octet-stream' });
      res.end(Buffer.from(await down.arrayBuffer()));
    } else {
      return problem(res, 405, 'Chỉ hỗ trợ PUT/GET', 'VALIDATION_FAILED');
    }
    console.log(`${req.method} ${STORAGE_PREFIX}${path} → storage-emulator ${res.statusCode} ${Date.now() - started}ms`);
  } catch (e) {
    problem(res, 502, 'Storage emulator chưa chạy', 'INTERNAL', e instanceof Error ? e.message : String(e));
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith(STORAGE_PREFIX)) {
    void handleStorage(req, res, url.pathname.slice(STORAGE_PREFIX.length));
    return;
  }
  const route = matchRoute(req.method ?? 'GET', url.pathname);
  if (!route) return problem(res, 404, 'Không có route', 'NOT_FOUND');
  const port = LOCAL_PORTS[route.service];
  const started = Date.now();
  const publicStorageUrl = `http://${req.headers.host ?? `localhost:${GATEWAY_PORT}`}${STORAGE_PREFIX}`;
  const upstream = request(
    { host: '127.0.0.1', port, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${port}` } },
    (up) => {
      const log = () => console.log(`${req.method} ${url.pathname} → ${route.service}:${port} ${up.statusCode} ${Date.now() - started}ms`);
      if (!String(up.headers['content-type'] ?? '').includes('json')) {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
        up.on('end', log);
        return;
      }
      // Response JSON (nhỏ): đổi URL proxy Storage sang host mà app đang gọi
      const chunks: Buffer[] = [];
      up.on('data', (c: Buffer) => chunks.push(c));
      up.on('end', () => {
        const body = Buffer.from(Buffer.concat(chunks).toString('utf8').replace(LOCAL_STORAGE_URL, publicStorageUrl), 'utf8');
        const headers = { ...up.headers };
        delete headers['content-length'];
        delete headers['transfer-encoding'];
        res.writeHead(up.statusCode ?? 502, { ...headers, 'content-length': body.length });
        res.end(body);
        log();
      });
    },
  );
  upstream.on('error', (e) => problem(res, 502, `${route.service}-service chưa chạy`, 'INTERNAL', e.message));
  req.pipe(upstream);
});

server.listen(GATEWAY_PORT, () => {
  console.log(`dev-gateway: http://localhost:${GATEWAY_PORT} → ${Object.entries(LOCAL_PORTS).map(([s, p]) => `${s}:${p}`).join(', ')}`);
  console.log(`  Storage emulator: ${STORAGE_PREFIX}* → ${STORAGE_EMULATOR} (bucket ${STORAGE_BUCKET})`);
});
