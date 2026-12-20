/**
 * `pnpm demo` — bật cả stack local bằng một lệnh để demo trên điện thoại (FE-05 mục 7):
 *   build → Firebase Emulator → nạp dữ liệu đã lưu → Pub/Sub topic → seed nếu chưa có → 5 service → dev-gateway.
 * Ctrl+C một lần: lưu dữ liệu vào backend/emulator-data rồi tắt hết. `--fresh`: bỏ dữ liệu cũ, seed lại từ đầu.
 *
 * Vì sao không dùng `--export-on-exit` của firebase: bản export đó chỉ có database (default), còn GomBill dùng 5
 * named database (identity-db, group-db, …) → Auth được lưu nhưng dữ liệu nghiệp vụ mất. Nên script tự lưu:
 *   firebase/            ← `firebase emulators:export` (Auth, Storage)
 *   firestore/<db>/      ← REST :export của Firestore emulator, từng named database
 * Emulator chạy ở console riêng (detached) để Ctrl+C không tắt nó trước khi kịp lưu; lưu vào thư mục tạm rồi mới
 * thay bản cũ, nên tắt giữa chừng cũng không làm hỏng bản lưu trước.
 * pnpm.cmd bên ngoài vẫn có thể hỏi "Terminate batch job (Y/N)?" — gõ Y.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATEWAY_PORT, LOCAL_PORTS } from './ports.js';

const require = createRequire(import.meta.url);
const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const BACKEND = resolve(SCRIPTS, '..');
const ROOT = resolve(BACKEND, '..');
const DATA_DIR = join(BACKEND, 'emulator-data'); // đã nằm trong .gitignore
const SAVING_DIR = `${DATA_DIR}.saving`;
const PID_FILE = join(tmpdir(), 'gombill-demo-emulator.pid');
const PROJECT = 'demo-gombill';
const SEED_EMAIL = 'an@example.com';
const SEED_PASSWORD = 'gombill-local-123'; // khớp seed-firestore.ts
const EMULATOR_PORTS = { hub: 4400, auth: 9099, firestore: 8080, pubsub: 8085, functions: 5001, ui: 4000 };
const FIRESTORE = `http://127.0.0.1:${EMULATOR_PORTS.firestore}`;
const SERVICES = Object.keys(LOCAL_PORTS) as (keyof typeof LOCAL_PORTS)[];
const DATABASES = SERVICES.map((s) => `${s}-db`);
const FRESH = process.argv.includes('--fresh');
const CTRL_C_EXIT = 3221225786; // 0xC000013A: Windows báo tiến trình con dừng vì Ctrl+C

const bin = {
  firebase: join(dirname(require.resolve('firebase-tools/package.json')), 'lib/bin/firebase.js'),
  tsx: join(dirname(require.resolve('tsx/package.json')), 'dist/cli.mjs'),
  turbo: join(dirname(require.resolve('turbo/package.json')), 'bin/turbo'),
};

// ───────────────────────────── log ─────────────────────────────

const COLORS = [36, 35, 33, 32, 34, 95, 96];
const paint = (code: number, s: string) => `\x1b[${code}m${s}\x1b[0m`;
const say = (s: string) => console.log(paint(1, `▸ ${s}`));
const fail = (s: string): never => {
  console.error(paint(31, `✘ ${s}`));
  process.exit(1);
};

function pipe(child: ChildProcess, name: string, color: number, onLine?: (line: string) => void) {
  const tag = paint(color, `[${name}]`.padEnd(15));
  for (const stream of [child.stdout, child.stderr]) {
    let buf = '';
    stream?.setEncoding('utf8');
    stream?.on('data', (chunk: string) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        console.log(`${tag} ${line}`);
        onLine?.(line);
      }
    });
  }
}

// ───────────────────────────── tiến trình ─────────────────────────────

const running: { name: string; child: ChildProcess }[] = [];
let stopping = false;

const alive = (c: ChildProcess) => c.exitCode === null && c.signalCode === null;
const exited = (c: ChildProcess, ms: number) =>
  alive(c) ? Promise.race([new Promise((r) => c.once('exit', r)), new Promise((r) => setTimeout(r, ms))]) : Promise.resolve();

/** Tắt cả cây tiến trình: trên Windows child.kill() chỉ tắt node của firebase, để lại Java (Firestore/Pub/Sub) giữ cổng. */
function killTree(pid: number | undefined) {
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM'); // tiến trình detached là trưởng nhóm
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* đã tắt */
    }
  }
}

/** Tiến trình chạy suốt phiên demo; nếu một cái chết giữa chừng thì lưu dữ liệu rồi tắt cả stack. */
function start(name: string, args: string[], cwd: string, opts: { detached?: boolean; onLine?: (l: string) => void } = {}) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, FORCE_COLOR: '1' },
    detached: opts.detached ?? false,
    windowsHide: true,
  });
  pipe(child, name, COLORS[running.length % COLORS.length]!, opts.onLine);
  running.push({ name, child });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    // Ctrl+C tới service trước khi tới script này → không phải lỗi
    if (signal === 'SIGINT' || code === CTRL_C_EXIT || code === 130) return void shutdown(0);
    void shutdown(1, `${name} đã dừng (mã ${code ?? signal}).`);
  });
  return child;
}

/** Chạy một lần rồi đợi (build, pubsub, seed). Bất đồng bộ để log emulator vẫn được đọc — pipe đầy là emulator treo. */
function exec(args: string[], cwd: string, timeoutMs = 0): Promise<number | null> {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' });
    const timer = timeoutMs ? setTimeout(() => (killTree(child.pid), done(null)), timeoutMs) : undefined;
    child.on('exit', (code) => (clearTimeout(timer), done(code)));
    child.on('error', () => (clearTimeout(timer), done(-1)));
  });
}

async function runOnce(name: string, args: string[], cwd: string) {
  if (stopping) throw new Error('stop');
  say(name);
  const code = await exec(args, cwd);
  if (stopping) throw new Error('stop');
  if (code !== 0) {
    void shutdown(1, `${name} thất bại (mã ${code}).`);
    throw new Error('stop');
  }
}

// ───────────────────────────── lưu / nạp dữ liệu ─────────────────────────────

async function firestoreAdmin(action: 'export' | 'import', database: string, path: string) {
  const r = await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT}:${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ database: `projects/${PROJECT}/databases/${database}`, export_directory: path }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`${action} ${database}: HTTP ${r.status} ${await r.text()}`);
}

/** File metadata của bản export mới nhất trong firestore/<db>/ (emulator đặt tên firestore_export_<thời điểm>). */
function exportMetadata(dbDir: string): string | undefined {
  if (!existsSync(dbDir)) return undefined;
  const last = readdirSync(dbDir).filter((d) => d.startsWith('firestore_export_')).sort().at(-1);
  const file = last && join(dbDir, last, `${last}.overall_export_metadata`);
  return file && existsSync(file) ? file : undefined;
}

/** Lưu Auth/Storage + 5 named database vào thư mục tạm; chỉ khi đủ cả mới thay bản cũ (ở swapSaved). */
async function save(): Promise<boolean> {
  rmSync(SAVING_DIR, { recursive: true, force: true });
  const code = await exec([bin.firebase, 'emulators:export', join(SAVING_DIR, 'firebase'), '--project', PROJECT, '--force'], BACKEND, 60_000);
  if (code !== 0) return false;
  for (const db of DATABASES) {
    const dir = join(SAVING_DIR, 'firestore', db);
    mkdirSync(dir, { recursive: true });
    await firestoreAdmin('export', db, dir);
  }
  writeFileSync(join(SAVING_DIR, 'complete'), new Date().toISOString());
  return true;
}

function swapSaved() {
  if (!existsSync(join(SAVING_DIR, 'complete'))) return;
  rmSync(DATA_DIR, { recursive: true, force: true });
  renameSync(SAVING_DIR, DATA_DIR);
}

const hasSavedData = () => existsSync(join(DATA_DIR, 'complete'));

async function restoreFirestore() {
  let n = 0;
  for (const db of DATABASES) {
    const meta = exportMetadata(join(DATA_DIR, 'firestore', db));
    if (!meta) continue;
    await firestoreAdmin('import', db, meta);
    n++;
  }
  console.log(`  đã nạp ${n}/${DATABASES.length} database`);
}

// ───────────────────────────── tắt ─────────────────────────────

async function shutdown(code: number, reason?: string) {
  if (stopping) return;
  stopping = true;
  if (reason) console.error(paint(31, `✘ ${reason}`));
  console.log(paint(1, '\n▸ Đang lưu dữ liệu rồi tắt (vài giây, đừng đóng cửa sổ). Nếu Windows hỏi "Terminate batch job (Y/N)?" thì gõ Y.'));

  const emulator = running.find((p) => p.name === 'emulators')?.child;
  let saved = false;
  if (emulator && alive(emulator) && emulatorsReady) {
    saved = await save().catch((e: unknown) => {
      console.error(paint(31, `  lưu thất bại: ${e instanceof Error ? e.message : String(e)}`));
      return false;
    });
  }
  for (const { child } of running) {
    if (child !== emulator) await exited(child, 3_000);
    killTree(child.pid);
  }
  if (emulator) await exited(emulator, 10_000);
  rmSync(PID_FILE, { force: true });
  if (saved) swapSaved();
  rmSync(SAVING_DIR, { recursive: true, force: true });

  if (saved) console.log(paint(32, '✔ Đã lưu dữ liệu và tắt hết. Lần sau chạy pnpm demo là có lại.'));
  else if (emulatorsReady) console.log(paint(33, '! Không lưu được dữ liệu lần này — lần sau sẽ nạp bản lưu trước đó (nếu có).'));
  process.exit(code);
}

process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGHUP', () => void shutdown(0));

// ───────────────────────────── kiểm tra ─────────────────────────────

function portInUse(port: number): Promise<boolean> {
  return new Promise((done) => {
    const s = connect({ port, host: '127.0.0.1' });
    s.once('connect', () => (s.destroy(), done(true)));
    s.once('error', () => done(false));
    s.setTimeout(500, () => (s.destroy(), done(false)));
  });
}

async function waitFor(what: string, check: () => Promise<boolean>, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (stopping) throw new Error('stop');
    if (await check().catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  await shutdown(1, `Hết ${timeoutMs / 1000}s chờ ${what}. Xem log phía trên.`);
  throw new Error('stop');
}

const httpStatus = (url: string, want: number) =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then((r) => r.status === want);

async function seedUserExists(): Promise<boolean> {
  const url = `http://127.0.0.1:${EMULATOR_PORTS.auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: SEED_EMAIL, password: SEED_PASSWORD, returnSecureToken: true }),
  });
  return r.ok;
}

/** Emulator của lần trước còn sót (đóng cửa sổ thay vì Ctrl+C) → tắt nó, chỉ khi PID đó vẫn là node. */
function killLeftoverEmulator() {
  if (!existsSync(PID_FILE)) return;
  const pid = Number(readFileSync(PID_FILE, 'utf8'));
  rmSync(PID_FILE, { force: true });
  if (!pid) return;
  const isNode =
    process.platform === 'win32'
      ? /node\.exe/i.test(spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).stdout ?? '')
      : spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).stdout?.includes('node');
  if (!isNode) return;
  console.log(`  tắt emulator còn sót từ lần trước (PID ${pid}) — dữ liệu của phiên đó không được lưu`);
  killTree(pid);
}

function phoneAddresses(): { label: string; ip: string }[] {
  const out: { label: string; ip: string }[] = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      if (/vEthernet|WSL|Hyper-V|VirtualBox|VMware/i.test(name)) continue;
      out.push({ label: a.address.startsWith('100.') ? `Tailscale (${name})` : name, ip: a.address });
    }
  }
  return out.sort((x, y) => Number(y.ip.startsWith('100.')) - Number(x.ip.startsWith('100.')));
}

// ───────────────────────────── chạy ─────────────────────────────

let emulatorsReady = false;

async function main() {
  console.log(paint(1, 'GomBill demo — bật cả stack local\n'));

  const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
  if (java.error || java.status !== 0) fail('Không tìm thấy Java (Firebase Emulator cần Java 21+). Cài Temurin 21 rồi mở terminal mới.');

  killLeftoverEmulator();
  const busy = [];
  for (const [name, port] of [
    ...Object.entries(EMULATOR_PORTS),
    ...SERVICES.map((s) => [`${s}-service`, LOCAL_PORTS[s]] as const),
    ['gateway', GATEWAY_PORT] as const,
  ]) {
    if (await portInUse(port)) busy.push(`${name}:${port}`);
  }
  if (busy.length) {
    fail(`Cổng đang bận: ${busy.join(', ')}. Có thể stack đang chạy ở terminal khác — tắt nó (Ctrl+C) rồi chạy lại.`);
  }

  for (const s of SERVICES) {
    const dir = join(BACKEND, 'apps', `${s}-service`);
    if (!existsSync(join(dir, '.env'))) {
      copyFileSync(join(dir, '.env.example'), join(dir, '.env'));
      console.log(`  tạo apps/${s}-service/.env từ .env.example`);
    }
  }

  await runOnce('Build backend (turbo, dùng cache nếu không đổi)', [bin.turbo, 'run', 'build', '--filter=./backend/**', '--output-logs=errors-only'], ROOT);

  if (FRESH) {
    rmSync(DATA_DIR, { recursive: true, force: true });
    console.log('  --fresh: đã xóa dữ liệu đã lưu');
  }
  const restore = hasSavedData();
  say(restore ? 'Firebase Emulator (sẽ nạp dữ liệu đã lưu)' : 'Firebase Emulator');
  const emulator = start(
    'emulators',
    [bin.firebase, 'emulators:start', '--project', PROJECT, ...(restore ? ['--import', join(DATA_DIR, 'firebase')] : [])],
    BACKEND,
    {
      detached: true,
      // Hub liệt kê emulator trước khi chúng nhận kết nối và trước khi outbox-relay nạp xong → đợi đúng dòng này
      onLine: (line) => {
        if (line.includes('All emulators ready')) emulatorsReady = true;
      },
    },
  );
  if (emulator.pid) writeFileSync(PID_FILE, String(emulator.pid));
  await waitFor('emulator sẵn sàng (lần đầu có thể tải ~250MB)', async () => emulatorsReady, 300_000);

  if (restore) {
    say('Nạp dữ liệu Firestore đã lưu');
    await restoreFirestore();
  }
  await runOnce('Tạo topic + subscription Pub/Sub', [bin.tsx, 'setup-local-pubsub.ts'], SCRIPTS);
  if (await seedUserExists()) console.log(`  đã có dữ liệu (${SEED_EMAIL}) — bỏ qua seed`);
  else await runOnce('Seed dữ liệu mẫu', [bin.tsx, 'seed-firestore.ts'], SCRIPTS);

  say('5 service');
  // Không dùng `node --watch` như lệnh dev: demo không cần tự khởi động lại khi sửa code
  for (const s of SERVICES) {
    start(s, ['--env-file-if-exists=.env', 'dist/main.js'], join(BACKEND, 'apps', `${s}-service`));
  }
  await waitFor(
    '5 service trả lời /healthz',
    async () => (await Promise.all(SERVICES.map((s) => httpStatus(`http://127.0.0.1:${LOCAL_PORTS[s]}/healthz`, 200)))).every(Boolean),
    60_000,
  );

  say('dev-gateway');
  start('gateway', [bin.tsx, 'dev-gateway.ts'], SCRIPTS);
  await waitFor('gateway', () => httpStatus(`http://127.0.0.1:${GATEWAY_PORT}/v1/me`, 401), 30_000);

  const ips = phoneAddresses();
  const line = '─'.repeat(64);
  console.log(`\n${paint(32, line)}`);
  console.log(paint(32, '✔ Stack đã sẵn sàng. Để nguyên cửa sổ này trong lúc demo.'));
  console.log(`\n  Địa chỉ iPhone gọi tới (phải trùng lan_host lúc build .ipa):`);
  for (const { label, ip } of ips) console.log(`    ${ip.padEnd(16)} ${paint(2, label)}`);
  const first = ips[0]?.ip ?? '<IP-laptop>';
  console.log(`\n  Thử trên Safari của iPhone: http://${first}:${GATEWAY_PORT}/v1/me  → thấy JSON lỗi 401 là được`);
  console.log(`  Đăng nhập app: ${SEED_EMAIL} / ${SEED_PASSWORD}  (thêm binh@, chi@, dung@example.com)`);
  console.log(`  Xem dữ liệu:   http://127.0.0.1:${EMULATOR_PORTS.ui}`);
  console.log(`\n  Ctrl+C để lưu dữ liệu và tắt. ${paint(2, 'Bắt đầu lại từ đầu: pnpm demo --fresh')}`);
  console.log(`${paint(32, line)}\n`);
}

main().catch((e: unknown) => {
  if (e instanceof Error && e.message === 'stop') return;
  void shutdown(1, e instanceof Error ? (e.stack ?? e.message) : String(e));
});
