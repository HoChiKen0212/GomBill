import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SERVICE_NAMES } from '../packages/contracts/dist/index.js';
import { createServiceApp } from '../packages/platform/dist/index.js';
import { createGateway } from './render-gateway.mjs';

const env = process.env;
const dataEnabled = env.GOMBILL_DATA_ENABLED === 'true';
env.APP_ENV = 'prod';
if (env.FIRESTORE_DATABASE_ID || env.INTERNAL_AUTH_DISABLED === 'true' ||
    Object.keys(env).some((key) => key.endsWith('_EMULATOR_HOST') && env[key])) {
  throw new Error('Render không dùng emulator, database chung hoặc tắt xác thực nội bộ.');
}

// PlatformModule đọc cấu hình ngay khi import app.module.js.
if (dataEnabled) {
  if (env.RENDER_EXTERNAL_URL) env.INTERNAL_AUTH_AUDIENCE ||= env.RENDER_EXTERNAL_URL;
  for (const key of ['GOOGLE_CLOUD_PROJECT', 'GOOGLE_APPLICATION_CREDENTIALS', 'STORAGE_BUCKET',
    'PAYMENT_TOKEN_SECRET', 'INTERNAL_AUTH_AUDIENCE', 'INTERNAL_ALLOWED_INVOKERS']) {
    if (!env[key]?.trim()) throw new Error(`Thiếu ${key}`);
  }
  if (env.GOOGLE_CLOUD_PROJECT.startsWith('demo-') || env.PAYMENT_TOKEN_SECRET.length < 32 ||
      !env.INTERNAL_ALLOWED_INVOKERS.split(',').some((s) => s.trim())) {
    throw new Error('Kiểm tra project Firebase, khóa thanh toán và tài khoản gọi nội bộ.');
  }
  let credentials;
  try {
    credentials = JSON.parse(readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  } catch {
    throw new Error('Không đọc được JSON của tài khoản dịch vụ Firebase.');
  }
  if (credentials?.type !== 'service_account' || credentials.project_id !== env.GOOGLE_CLOUD_PROJECT ||
      !credentials.private_key || !credentials.client_email) {
    throw new Error('Tài khoản dịch vụ không khớp với project Firebase.');
  }
} else {
  // Ledger cần khóa để khởi tạo. Khóa tạm này không bao giờ dùng cho giao dịch.
  env.PAYMENT_TOKEN_SECRET = randomBytes(32).toString('hex');
  console.warn('Chưa bật dữ liệu. Các API /v1 trả về 503.');
}

const apps = [];
const handlers = new Map();
for (const name of SERVICE_NAMES) {
  const { AppModule, SERVICE } = await import(`../apps/${name}-service/dist/app.module.js`);
  const { app } = await createServiceApp(AppModule, SERVICE);
  await app.init();
  apps.push(app);
  handlers.set(name, app.getHttpAdapter().getInstance());
}

const server = createGateway(handlers, dataEnabled);
server.listen(Number(env.PORT || 10000), '0.0.0.0', () => {
  console.log(`GomBill: ${handlers.size} services, port ${server.address().port}, dataEnabled=${dataEnabled}`);
});

function shutdown() {
  server.close(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
