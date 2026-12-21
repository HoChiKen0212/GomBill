import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { ROUTES, SERVICE_NAMES } from '../packages/contracts/dist/index.js';
import { createGateway } from './render-gateway.mjs';

async function serve(t, dataEnabled) {
  const handlers = new Map(SERVICE_NAMES.map((name) => [name, (req, res) => {
    assert.equal(req.headers['x-forwarded-authorization'], undefined);
    assert.equal(req.headers.authorization, 'Bearer client');
    res.end(JSON.stringify({ name, url: req.url }));
  }]));
  const server = createGateway(handlers, dataEnabled);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return (path, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method,
    headers: { authorization: 'Bearer client', 'x-forwarded-authorization': 'Bearer ignored' },
  });
}

test('Khóa tất cả API khi chưa bật dữ liệu, chỉ mở health check', async (t) => {
  const request = await serve(t, false);
  const health = await request('/healthz');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).dataEnabled, false);
  for (const { path, method } of ROUTES) {
    const response = await request(path.replace(/\{\w+\}/g, 'id'), method.toUpperCase());
    assert.equal(response.status, 503, path);
  }
  for (const path of ['/internal/ledger/events', '/internal/jobs/reconcile', '/__storage/o/test']) {
    assert.equal((await request(path, 'POST')).status, 404, path);
  }
});

test('Định tuyến theo contracts, giữ query, chỉ mở các đường dẫn nội bộ đã khai báo', async (t) => {
  const request = await serve(t, true);
  for (const route of ROUTES) {
    const url = route.path.replace(/\{\w+\}/g, 'id') + '?limit=2';
    const response = await request(url, route.method.toUpperCase());
    assert.deepEqual(await response.json(), { name: route.service, url });
  }
  for (const name of SERVICE_NAMES) {
    const response = await request(`/internal/${name}/events`, 'POST');
    assert.deepEqual(await response.json(), { name, url: '/internal/events' });
  }
  const job = await request('/internal/jobs/reconcile?dryRun=true', 'POST');
  assert.deepEqual(await job.json(), { name: 'ledger', url: '/internal/jobs/reconcile?dryRun=true' });
  for (const path of ['/internal/events', '/internal/unknown/events', '/__storage/o/test']) {
    assert.equal((await request(path, 'POST')).status, 404, path);
  }
});
