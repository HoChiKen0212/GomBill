/**
 * Kiểm thử toàn luồng qua dev-gateway (không cần app): nhóm → thành viên → khoản chi → số dư → tất toán.
 * Tập trung vào BR-12 (ghi nhận tiền mặt) và BR-13 / BR-13b (xác nhận, từ chối, hủy, 1 PENDING mỗi cặp).
 *
 * Cần đang chạy: pnpm emulators · pnpm dev:pubsub · pnpm seed:firestore (tạo tài khoản An/Bình/Chi)
 *               · 5 service · pnpm dev:gateway
 * Chạy (ở gốc repo): pnpm smoke:flow
 *
 * Mỗi lần chạy tạo một nhóm mới nên chạy lại bao nhiêu lần cũng được; dữ liệu chỉ nằm trong emulator.
 */
import { randomUUID } from 'node:crypto';
import type {
  BalancesResponse,
  ErrorCode,
  Expense,
  Group,
  Me,
  MeSummary,
  PaymentQrResponse,
  PreviewExpenseResponse,
  Settlement,
} from '@gombill/contracts';
import { GATEWAY_PORT } from './ports.js';

const BASE = process.env.GATEWAY_URL ?? `http://localhost:${GATEWAY_PORT}`;
const AUTH_EMULATOR = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const SEED_PASSWORD = 'gombill-local-123'; // khớp scripts/seed-firestore.ts
/** Thời gian chờ sự kiện đi qua outbox → Pub/Sub → service khác. */
const EVENT_TIMEOUT_MS = Number(process.env.SMOKE_EVENT_TIMEOUT_MS ?? 30_000);

// ───────────────────────────── tiện ích ─────────────────────────────

const c = {
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};
const vnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly body: unknown,
    label: string,
  ) {
    super(`${label} → ${status}${code ? ` ${code}` : ''}: ${JSON.stringify(body)}`);
  }
}

interface Actor {
  name: string;
  email: string;
  uid: string;
  token: string;
}

interface CallOptions {
  body?: unknown;
  idempotencyKey?: string;
}

async function call<T>(actor: Actor, method: string, path: string, opts: CallOptions = {}): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = { authorization: `Bearer ${actor.token}` };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  const body = text ? (JSON.parse(text) as unknown) : undefined;
  if (!res.ok) {
    const code = (body as { code?: string } | undefined)?.code;
    throw new ApiError(res.status, code, body, `${actor.name} ${method} ${path}`);
  }
  return { status: res.status, body: body as T };
}

const api = {
  get: <T>(a: Actor, path: string) => call<T>(a, 'GET', path).then((r) => r.body),
  post: <T>(a: Actor, path: string, body?: unknown, extra: Omit<CallOptions, 'body'> = {}) =>
    call<T>(a, 'POST', path, { ...extra, body }).then((r) => r.body),
};

/** Gọi và mong đợi lỗi có mã `code`; trả lỗi để kiểm tra thêm. */
async function expectError(code: ErrorCode, fn: () => Promise<unknown>): Promise<ApiError> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ApiError && e.code === code) return e;
    throw new Error(`Mong đợi lỗi ${code}, nhận: ${e instanceof Error ? e.message : String(e)}`);
  }
  throw new Error(`Mong đợi lỗi ${code}, nhưng gọi thành công`);
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function assertEq<T>(actual: T, expected: T, what: string) {
  assert(actual === expected, `${what}: mong đợi ${String(expected)}, nhận ${String(actual)}`);
}

/** Thử lại `fn` tới khi `done` đúng — dùng cho dữ liệu đồng bộ qua sự kiện (bất đồng bộ). */
async function waitFor<T>(what: string, fn: () => Promise<T>, done: (v: T) => boolean, retryOn: string[] = []): Promise<T> {
  const deadline = Date.now() + EVENT_TIMEOUT_MS;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (done(v)) return v;
      last = v;
    } catch (e) {
      if (!(e instanceof ApiError && e.code && retryOn.includes(e.code))) throw e;
      last = e.message;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `Hết ${EVENT_TIMEOUT_MS / 1000}s chờ ${what}. Sự kiện có thể không tới được service — kiểm tra pnpm dev:pubsub ` +
      `và log function outbox-relay ở http://127.0.0.1:4000/functions. Kết quả cuối: ${JSON.stringify(last)}`,
  );
}

let passed = 0;
const failures: string[] = [];

async function step(title: string, fn: () => Promise<string | void>): Promise<void> {
  const started = Date.now();
  try {
    const note = await fn();
    passed++;
    console.log(`  ${c.green('✔')} ${title}${note ? c.dim(` — ${note}`) : ''} ${c.dim(`(${Date.now() - started}ms)`)}`);
  } catch (e) {
    failures.push(title);
    console.log(`  ${c.red('✘')} ${title}`);
    console.log(`    ${c.red(e instanceof Error ? e.message : String(e))}`);
    throw new StopFlow();
  }
}

/** Bước sau phụ thuộc bước trước nên dừng ở lỗi đầu tiên. */
class StopFlow extends Error {}

function section(title: string) {
  console.log(`\n${c.bold(`▸ ${title}`)}`);
}

async function signIn(name: string, email: string): Promise<Actor> {
  const url = `http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: SEED_PASSWORD, returnSecureToken: true }),
  });
  const body = (await res.json()) as { idToken?: string; localId?: string; error?: { message: string } };
  if (!res.ok || !body.idToken || !body.localId) {
    throw new Error(`Đăng nhập ${email} thất bại (${body.error?.message ?? res.status}). Đã chạy pnpm seed:firestore chưa?`);
  }
  return { name, email, uid: body.localId, token: body.idToken };
}

// ───────────────────────────── luồng kiểm thử ─────────────────────────────

async function main() {
  console.log(c.bold(`GomBill smoke test — ${BASE}`));

  let an!: Actor, binh!: Actor, chi!: Actor;
  let group!: Group;
  const id = { an: '', binh: '', chi: '', guest: '' };
  const g = () => `/v1/groups/${group.groupId}`;
  const balances = () => api.get<BalancesResponse>(an, `${g()}/balances`);

  section('Chuẩn bị');
  await step('Gateway đang chạy', async () => {
    const res = await fetch(`${BASE}/v1/me`).catch(() => {
      throw new Error(`Không kết nối được ${BASE}. Đã chạy pnpm dev:gateway chưa?`);
    });
    assertEq(res.status, 401, 'GET /v1/me không có token');
  });
  await step('Đăng nhập An, Bình, Chi qua Auth emulator', async () => {
    [an, binh, chi] = await Promise.all([
      signIn('An', 'an@example.com'),
      signIn('Bình', 'binh@example.com'),
      signIn('Chi', 'chi@example.com'),
    ]);
  });
  await step('GET /v1/me trả về hồ sơ', async () => {
    const me = await api.get<Me>(an, '/v1/me');
    assertEq(me.uid, an.uid, 'uid');
    return me.fullName;
  });

  section('Nhóm & thành viên');
  await step('An tạo nhóm (Admin)', async () => {
    group = await api.post<Group>(an, '/v1/groups', { name: `Smoke ${new Date().toISOString().slice(0, 19)}` }, { idempotencyKey: randomUUID() });
    assert(group.inviteCode, 'Admin phải nhận được inviteCode');
    return `groupId ${group.groupId}, mã mời ${group.inviteCode}`;
  });
  await step('Bình và Chi tham gia bằng mã mời', async () => {
    await api.post<Group>(binh, '/v1/groups:join', { inviteCode: group.inviteCode });
    await api.post<Group>(chi, '/v1/groups:join', { inviteCode: group.inviteCode });
  });
  await step('Tham gia lại → idempotent, không thêm thành viên trùng', async () => {
    // ALREADY_MEMBER chỉ dùng khi nhận hồ sơ khách (docs/03); join gọi lại trả về nhóm như cũ
    const again = await api.post<Group>(binh, '/v1/groups:join', { inviteCode: group.inviteCode });
    const binhRows = Object.values(again.members).filter((m) => m.userId === binh.uid);
    assertEq(binhRows.length, 1, 'số dòng thành viên của Bình');
  });
  await step('An thêm thành viên khách', async () => {
    group = await api.post<Group>(an, `${g()}/guests`, { displayName: 'Khách Smoke' }, { idempotencyKey: randomUUID() });
    for (const [memberId, m] of Object.entries(group.members)) {
      if (m.userId === an.uid) id.an = memberId;
      else if (m.userId === binh.uid) id.binh = memberId;
      else if (m.userId === chi.uid) id.chi = memberId;
      else if (m.status === 'GUEST') id.guest = memberId;
    }
    assert(id.an && id.binh && id.chi && id.guest, `Thiếu thành viên: ${JSON.stringify(group.members)}`);
    return `${Object.keys(group.members).length} thành viên`;
  });

  section('Khoản chi (expense-service → ledger-service qua sự kiện)');
  const split = { type: 'EQUAL' as const, memberIds: [id.an, id.binh, id.chi, id.guest] };
  await step('Tính thử phép chia 400.000đ cho 4 người', async () => {
    // expense-service biết thành viên qua sự kiện group.* → chờ bản sao đồng bộ
    const preview = await waitFor(
      'expense-service nhận danh sách thành viên',
      () => api.post<PreviewExpenseResponse>(an, `${g()}/expenses:preview`, { totalAmount: 400_000, paidBy: id.an, split }),
      () => true,
      ['NOT_GROUP_MEMBER', 'VALIDATION_FAILED'],
    );
    assert(preview.splits.every((s) => s.owedAmount === 100_000), `Mỗi người 100.000đ, nhận ${JSON.stringify(preview.splits)}`);
  });
  let expense!: Expense;
  await step('An tạo khoản chi "Lẩu" — An trả', async () => {
    expense = await api.post<Expense>(
      an,
      `${g()}/expenses`,
      { title: 'Lẩu', totalAmount: 400_000, paidBy: id.an, expenseDate: new Date().toISOString(), split },
      { idempotencyKey: randomUUID() },
    );
    return `expenseId ${expense.expenseId}`;
  });
  await step('ledger-service cập nhật số dư', async () => {
    const b = await waitFor(
      'ledger-service nhận expense.created',
      balances,
      (v) => v.net[id.an] === 300_000,
      ['NOT_GROUP_MEMBER', 'NOT_FOUND'],
    );
    assertEq(b.net[id.binh], -100_000, 'net Bình');
    assertEq(b.net[id.chi], -100_000, 'net Chi');
    assertEq(b.net[id.guest], -100_000, 'net khách');
    return `An +${vnd(300_000)}, mỗi người còn lại −${vnd(100_000)}`;
  });

  section('BR-12 — người nợ ghi nhận tiền mặt cho chủ nợ là User → PENDING');
  let pendingCash!: Settlement;
  await step('Bình ghi nhận đã trả An 40.000đ tiền mặt → PENDING', async () => {
    pendingCash = await api.post<Settlement>(binh, `${g()}/settlements:record`, { fromMemberId: id.binh, toMemberId: id.an, amount: 40_000 });
    assertEq(pendingCash.status, 'PENDING', 'status');
    assertEq(pendingCash.method, 'CASH', 'method');
    const b = await balances();
    assert(b.pending.some((p) => p.settlementId === pendingCash.settlementId), 'Khoản PENDING phải nằm trong balances.pending');
    assertEq(b.net[id.binh], -100_000, 'net Bình (chưa đổi khi PENDING)');
    assertEq(b.provisional[id.binh], -60_000, 'provisional Bình');
    return `settlementId ${pendingCash.settlementId}`;
  });
  await step('BR-13b: ghi thêm cho cùng cặp → SETTLEMENT_PENDING_EXISTS', async () => {
    await expectError('SETTLEMENT_PENDING_EXISTS', () =>
      api.post(binh, `${g()}/settlements:record`, { fromMemberId: id.binh, toMemberId: id.an, amount: 10_000 }),
    );
  });
  await step('Chỉ chủ nợ được xác nhận: Bình và Chi → FORBIDDEN', async () => {
    await expectError('FORBIDDEN', () => api.post(binh, `${g()}/settlements/${pendingCash.settlementId}:confirm`));
    await expectError('FORBIDDEN', () => api.post(chi, `${g()}/settlements/${pendingCash.settlementId}:confirm`));
  });
  await step('An xác nhận → CONFIRMED, số dư Bình còn −60.000đ', async () => {
    const s = await api.post<Settlement>(an, `${g()}/settlements/${pendingCash.settlementId}:confirm`);
    assertEq(s.status, 'CONFIRMED', 'status');
    const b = await balances();
    assertEq(b.net[id.binh], -60_000, 'net Bình');
    assertEq(b.pending.length, 0, 'số khoản PENDING');
  });
  await step('Xác nhận lại → idempotent (vẫn CONFIRMED)', async () => {
    const s = await api.post<Settlement>(an, `${g()}/settlements/${pendingCash.settlementId}:confirm`);
    assertEq(s.status, 'CONFIRMED', 'status');
  });

  section('BR-12 — các trường hợp khác');
  await step('Chi (không phải Admin, không phải một bên) ghi Bình → An → FORBIDDEN', async () => {
    await expectError('FORBIDDEN', () =>
      api.post(chi, `${g()}/settlements:record`, { fromMemberId: id.binh, toMemberId: id.an, amount: 10_000 }),
    );
  });
  await step('Vượt quá gợi ý → AMOUNT_EXCEEDS_SUGGESTION', async () => {
    await expectError('AMOUNT_EXCEEDS_SUGGESTION', () =>
      api.post(binh, `${g()}/settlements:record`, { fromMemberId: id.binh, toMemberId: id.an, amount: 999_000 }),
    );
  });
  await step('An (chủ nợ) ghi nhận Chi trả 100.000đ → CONFIRMED ngay; gửi lại cùng Idempotency-Key → cùng bản ghi', async () => {
    const key = randomUUID();
    const body = { fromMemberId: id.chi, toMemberId: id.an, amount: 100_000, note: 'smoke' };
    const first = await api.post<Settlement>(an, `${g()}/settlements:record`, body, { idempotencyKey: key });
    const again = await api.post<Settlement>(an, `${g()}/settlements:record`, body, { idempotencyKey: key });
    assertEq(first.status, 'CONFIRMED', 'status');
    assertEq(again.settlementId, first.settlementId, 'settlementId khi gửi lại');
    const b = await balances();
    assertEq(b.net[id.chi] ?? 0, 0, 'net Chi (không bị trừ hai lần)');
  });
  await step('Cùng Idempotency-Key nhưng khác nội dung → IDEMPOTENCY_CONFLICT', async () => {
    const key = randomUUID();
    await api.post<Settlement>(an, `${g()}/settlements:record`, { fromMemberId: id.guest, toMemberId: id.an, amount: 30_000 }, { idempotencyKey: key });
    await expectError('IDEMPOTENCY_CONFLICT', () =>
      api.post(an, `${g()}/settlements:record`, { fromMemberId: id.guest, toMemberId: id.an, amount: 31_000 }, { idempotencyKey: key }),
    );
  });
  await step('Admin ghi nhận khách trả nốt 70.000đ → CONFIRMED', async () => {
    const s = await api.post<Settlement>(an, `${g()}/settlements:record`, { fromMemberId: id.guest, toMemberId: id.an, amount: 70_000 });
    assertEq(s.status, 'CONFIRMED', 'status');
    const b = await balances();
    assertEq(b.net[id.guest] ?? 0, 0, 'net khách');
  });

  section('BR-13 — chuyển khoản VietQR: hủy, từ chối, xác nhận');
  const qrSettle = async () => {
    const qr = await api.get<PaymentQrResponse>(binh, `${g()}/payment-qr?to=${id.an}&amount=60000`);
    return api.post<Settlement>(binh, `${g()}/settlements`, { paymentToken: qr.paymentToken });
  };
  await step('Bình lấy VietQR trả An 60.000đ', async () => {
    const qr = await api.get<PaymentQrResponse>(binh, `${g()}/payment-qr?to=${id.an}&amount=60000`);
    assert(qr.qrImageUrl.startsWith('http'), 'qrImageUrl');
    return `${qr.bankShortName} ${qr.accountNumberMasked}, nội dung "${qr.addInfo}"`;
  });
  await step('"Tôi đã chuyển khoản" → PENDING, Bình hủy → CANCELLED', async () => {
    const s = await qrSettle();
    assertEq(s.status, 'PENDING', 'status');
    assertEq(s.method, 'VIETQR', 'method');
    const cancelled = await api.post<Settlement>(binh, `${g()}/settlements/${s.settlementId}:cancel`);
    assertEq(cancelled.status, 'CANCELLED', 'status sau hủy');
  });
  await step('Chuyển lại → An từ chối → REJECTED; hủy sau đó → INVALID_STATE', async () => {
    const s = await qrSettle();
    const rejected = await api.post<Settlement>(an, `${g()}/settlements/${s.settlementId}:reject`, { reason: 'Chưa thấy tiền về' });
    assertEq(rejected.status, 'REJECTED', 'status');
    assertEq(rejected.rejectReason, 'Chưa thấy tiền về', 'rejectReason');
    await expectError('INVALID_STATE', () => api.post(binh, `${g()}/settlements/${s.settlementId}:cancel`));
    assertEq((await balances()).net[id.binh], -60_000, 'net Bình (không đổi)');
  });
  await step('Chuyển lần ba → An xác nhận → mọi người hết nợ', async () => {
    const s = await qrSettle();
    const confirmed = await api.post<Settlement>(an, `${g()}/settlements/${s.settlementId}:confirm`);
    assertEq(confirmed.status, 'CONFIRMED', 'status');
    const b = await balances();
    for (const [memberId, net] of Object.entries(b.net)) assertEq(net, 0, `net ${memberId}`);
    assertEq(b.suggestions.length, 0, 'số gợi ý còn lại');
  });

  section('Kiểm tra cuối');
  await step('Lịch sử tất toán đủ 7 bản ghi', async () => {
    const list = await api.get<{ items: Settlement[] }>(an, `${g()}/settlements?limit=50`);
    const count = (st: string) => list.items.filter((s) => s.status === st).length;
    assertEq(list.items.length, 7, 'số bản ghi');
    return `${count('CONFIRMED')} CONFIRMED, ${count('REJECTED')} REJECTED, ${count('CANCELLED')} CANCELLED`;
  });
  await step('Lịch sử phiên bản khoản chi', async () => {
    const h = await api.get<{ items: unknown[] }>(an, `${g()}/expenses/${expense.expenseId}/history`);
    assert(h.items.length >= 1, 'Phải có ít nhất 1 phiên bản');
    return `${h.items.length} phiên bản`;
  });
  await step('GET /v1/me/summary của An có nhóm này với net 0', async () => {
    const s = await api.get<MeSummary>(an, '/v1/me/summary');
    const row = s.groups.find((x) => x.groupId === group.groupId);
    assert(!row || row.net === 0, `net trong summary: ${JSON.stringify(row)}`);
    return `tổng sắp nhận ${vnd(s.totalReceiving)}, đang nợ ${vnd(s.totalOwing)} (gồm cả dữ liệu mẫu)`;
  });
  await step('Hộp thư của An nhận thông báo (notification-service qua sự kiện)', async () => {
    const list = await waitFor(
      'notification-service nhận sự kiện settlement.requested',
      () => api.get<{ items: { data: Record<string, string> }[] }>(an, '/v1/notifications?limit=50'),
      (v) => v.items.some((n) => n.data.groupId === group.groupId),
    );
    return `${list.items.filter((n) => n.data.groupId === group.groupId).length} thông báo của nhóm này`;
  });
}

main()
  .catch((e) => {
    if (!(e instanceof StopFlow)) {
      failures.push('lỗi ngoài dự kiến');
      console.error(c.red(e instanceof Error ? (e.stack ?? e.message) : String(e)));
    }
  })
  .finally(() => {
    console.log(
      `\n${failures.length ? c.red(`✘ Dừng ở: ${failures[0]}`) : c.green('✔ Toàn bộ luồng đạt')} ${c.dim(`(${passed} bước đạt)`)}`,
    );
    process.exitCode = failures.length ? 1 : 0;
  });
