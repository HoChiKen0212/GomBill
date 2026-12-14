/**
 * seed:firestore — tạo dữ liệu mẫu cho môi trường LOCAL bằng cách gọi API thật qua dev-gateway.
 *
 * Vì sao qua API thay vì ghi thẳng Firestore: mỗi service sở hữu database của mình và các bản sao
 * (groupAccess, memberDirectory, balances, openDebts…) được dựng qua sự kiện outbox → Pub/Sub.
 * Ghi tay vào 5 database sẽ dễ lệch; gọi API thì mọi projection đúng như khi người dùng thật thao tác.
 *
 * Cần chạy trước: pnpm emulators · pnpm dev:pubsub · 5 service · pnpm dev:gateway  (backend/README.md)
 *
 *   pnpm seed:firestore --dry-run     # chỉ in kế hoạch + kiểm tra emulator/gateway có chạy không
 *   pnpm seed:firestore               # tạo dữ liệu (chạy lại được: dùng Idempotency-Key cố định)
 *
 * Chỉ chạy với Firebase Auth EMULATOR — script từ chối nếu không phải host local.
 */
import { createHash } from 'node:crypto';
import { GATEWAY_PORT } from './ports.js';

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const API = process.env.SEED_API_URL ?? `http://localhost:${GATEWAY_PORT}`;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

/** Tài khoản thử nghiệm — chỉ tồn tại trong Auth emulator */
const PASSWORD = 'gombill-local-123';
const USERS = [
  { key: 'an', email: 'an@gombill.test', fullName: 'Nguyễn Văn An', bank: { bankBin: '970436', accountNumber: '0001234567' } },
  { key: 'binh', email: 'binh@gombill.test', fullName: 'Trần Thị Bình', bank: { bankBin: '970415', accountNumber: '0007654321' } },
  { key: 'chi', email: 'chi@gombill.test', fullName: 'Lê Minh Chi', bank: null },
] as const;
type UserKey = (typeof USERS)[number]['key'];

const GROUP_NAME = 'Du lịch Đà Lạt 2026';
const GUEST_NAME = 'Dũng (khách)';

const PLAN = [
  `Auth emulator ${AUTH_HOST}: tạo/đăng nhập ${USERS.length} tài khoản (${USERS.map((u) => u.email).join(', ')}), mật khẩu "${PASSWORD}"`,
  'identity: POST /v1/me:bootstrap cho cả 3; PUT /v1/me/payment-account cho An (VCB) và Bình (VietinBank) — Chi để trống để thử PAYEE_NO_BANK_ACCOUNT',
  `group: An tạo nhóm "${GROUP_NAME}" → Bình, Chi tham gia bằng mã mời → An thêm khách "${GUEST_NAME}"`,
  'expense: 3 khoản chi đủ 3 kiểu chia — EQUAL 600.000đ (An trả, 4 người) · EXACT 450.000đ (Bình trả) · PERCENT 100.000đ (Chi trả)',
  'ledger: chờ số dư được tính (sự kiện expense → ledger), rồi Chi báo đã chuyển khoản cho An theo gợi ý → 1 tất toán PENDING',
];

// ---------------------------------------------------------------------------

function assertLocal(): void {
  const host = AUTH_HOST.split(':')[0] ?? '';
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    throw new Error(`Chỉ seed vào Auth emulator local (đang là ${AUTH_HOST}). Không chạy script này với project thật.`);
  }
}

/** UUID cố định theo nội dung → chạy lại script không tạo bản ghi trùng (Idempotency-Key lưu 24h) */
function stableKey(...parts: string[]): string {
  const h = createHash('sha256').update(['gombill-seed', ...parts].join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function reachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

async function emulatorToken(email: string): Promise<{ idToken: string; uid: string }> {
  const base = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts`;
  const body = JSON.stringify({ email, password: PASSWORD, returnSecureToken: true });
  const headers = { 'content-type': 'application/json' };
  let res = await fetch(`${base}:signUp?key=demo-key`, { method: 'POST', headers, body });
  if (!res.ok) res = await fetch(`${base}:signInWithPassword?key=demo-key`, { method: 'POST', headers, body });
  if (!res.ok) throw new Error(`Auth emulator từ chối ${email}: ${await res.text()}`);
  const json = (await res.json()) as { idToken: string; localId: string };
  return { idToken: json.idToken, uid: json.localId };
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(`${status} ${code}${detail ? ` — ${detail}` : ''}`);
  }
}

async function call<T>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new ApiError(res.status, json?.code ?? 'UNKNOWN', json?.detail ?? '');
  return json as T;
}

/** Bỏ qua lỗi "đã làm rồi" để script chạy lại được */
async function tolerate<T>(codes: string[], fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && codes.includes(e.code)) return null;
    throw e;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface GroupDto {
  groupId: string;
  inviteCode?: string;
  members: Record<string, { displayName: string; userId: string | null; status: string }>;
}
interface BalancesDto {
  version: number;
  suggestions: { from: string; to: string; amount: number }[];
  pending: { settlementId: string; from: string; to: string }[];
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  assertLocal();
  console.log(`seed:firestore ${DRY_RUN ? '(dry-run) ' : ''}→ API ${API}, Auth ${AUTH_HOST}\n`);
  PLAN.forEach((step, i) => console.log(`  ${i + 1}. ${step}`));
  console.log();

  const authUp = await reachable(`http://${AUTH_HOST}/`);
  const apiUp = await reachable(`${API}/v1/banks`);
  console.log(`  Auth emulator: ${authUp ? 'OK' : 'CHƯA CHẠY (pnpm emulators)'}`);
  console.log(`  dev-gateway:   ${apiUp ? 'OK' : 'CHƯA CHẠY (pnpm dev:gateway + 5 service)'}\n`);
  if (DRY_RUN) {
    console.log('Dry-run: không ghi gì. Bỏ --dry-run để tạo dữ liệu.');
    return;
  }
  if (!authUp || !apiUp) throw new Error('Cần bật emulator, các service và dev-gateway trước (xem backend/README.md › Chạy local).');

  // 1–2. Người dùng
  const tokens = {} as Record<UserKey, string>;
  for (const u of USERS) {
    const { idToken } = await emulatorToken(u.email);
    tokens[u.key] = idToken;
    await call(idToken, 'POST', '/v1/me:bootstrap', { fullName: u.fullName });
    if (u.bank) {
      await call(idToken, 'PUT', '/v1/me/payment-account', { ...u.bank, accountName: u.fullName });
    }
    console.log(`✓ ${u.fullName} <${u.email}>${u.bank ? ' + tài khoản ngân hàng' : ''}`);
  }

  // 3. Nhóm, thành viên, khách
  let group = await call<GroupDto>(tokens.an, 'POST', '/v1/groups', { name: GROUP_NAME }, {
    'Idempotency-Key': stableKey('group', GROUP_NAME),
  });
  const { groupId } = group;
  const inviteCode = group.inviteCode;
  if (!inviteCode) throw new Error('Không nhận được mã mời (người tạo phải là Admin)');
  for (const key of ['binh', 'chi'] as const) {
    await tolerate(['ALREADY_MEMBER'], () => call(tokens[key], 'POST', '/v1/groups:join', { inviteCode }));
  }
  group = await call<GroupDto>(tokens.an, 'POST', `/v1/groups/${groupId}/guests`, { displayName: GUEST_NAME }, {
    'Idempotency-Key': stableKey('guest', groupId, GUEST_NAME),
  }).catch(async (e) => {
    if (e instanceof ApiError && e.code === 'DISPLAY_NAME_TAKEN') return call<GroupDto>(tokens.an, 'GET', `/v1/groups/${groupId}`);
    throw e;
  });
  group = await call<GroupDto>(tokens.an, 'GET', `/v1/groups/${groupId}`);
  console.log(`✓ Nhóm "${GROUP_NAME}" (${groupId}), mã mời ${inviteCode}`);

  const memberByName = (name: string) => {
    const entry = Object.entries(group.members).find(([, m]) => m.displayName === name && m.status !== 'REMOVED');
    if (!entry) throw new Error(`Không thấy thành viên "${name}" trong nhóm`);
    return entry[0];
  };
  const an = memberByName('Nguyễn Văn An');
  const binh = memberByName('Trần Thị Bình');
  const chi = memberByName('Lê Minh Chi');
  const dung = memberByName(GUEST_NAME);

  // 4. Khoản chi — đủ 3 kiểu chia
  const expenses = [
    { title: 'Ăn lẩu gà lá é', totalAmount: 600_000, paidBy: an, split: { type: 'EQUAL', memberIds: [an, binh, chi, dung] } },
    {
      title: 'Thuê xe máy 2 ngày',
      totalAmount: 450_000,
      paidBy: binh,
      split: { type: 'EXACT', items: [{ memberId: an, amount: 150_000 }, { memberId: binh, amount: 150_000 }, { memberId: chi, amount: 150_000 }] },
    },
    {
      title: 'Cà phê sáng',
      totalAmount: 100_000,
      paidBy: chi,
      split: { type: 'PERCENT', items: [{ memberId: an, basisPoints: 3334 }, { memberId: binh, basisPoints: 3333 }, { memberId: chi, basisPoints: 3333 }] },
    },
  ];
  for (const e of expenses) {
    await call(tokens.an, 'POST', `/v1/groups/${groupId}/expenses`, { ...e, expenseDate: new Date().toISOString() }, {
      'Idempotency-Key': stableKey('expense', groupId, e.title),
    });
    console.log(`✓ Khoản chi "${e.title}" ${e.totalAmount.toLocaleString('vi-VN')}đ (${e.split.type})`);
  }

  // 5. Chờ ledger tính số dư (bất đồng bộ qua Pub/Sub), rồi tạo một tất toán PENDING
  let balances: BalancesDto | null = null;
  for (let i = 0; i < 20; i++) {
    balances = await call<BalancesDto>(tokens.an, 'GET', `/v1/groups/${groupId}/balances`);
    if (balances.suggestions.length > 0 || balances.pending.length > 0) break;
    await sleep(1000);
  }
  if (!balances || (balances.suggestions.length === 0 && balances.pending.length === 0)) {
    console.log('! Số dư chưa được tính sau 20 giây — kiểm tra pnpm dev:pubsub và ledger-service. Bỏ qua bước tất toán.');
  } else if (balances.pending.some((p) => p.from === chi)) {
    console.log('✓ Đã có tất toán PENDING của Chi (lần chạy trước)');
  } else {
    const s = balances.suggestions.find((x) => x.from === chi && x.to === an) ?? balances.suggestions.find((x) => x.from === chi);
    if (s) {
      const qr = await call<{ paymentToken: string }>(tokens.chi, 'GET', `/v1/groups/${groupId}/payment-qr?to=${s.to}&amount=${s.amount}`);
      await tolerate(['SETTLEMENT_PENDING_EXISTS'], () =>
        call(tokens.chi, 'POST', `/v1/groups/${groupId}/settlements`, { paymentToken: qr.paymentToken }),
      );
      console.log(`✓ Chi báo đã chuyển ${s.amount.toLocaleString('vi-VN')}đ → chờ xác nhận`);
    }
  }

  console.log(`\nXong. Đăng nhập app bằng một trong: ${USERS.map((u) => u.email).join(', ')} — mật khẩu "${PASSWORD}".`);
  console.log('Xem dữ liệu: Emulator UI http://localhost:4000/firestore');
}

main().catch((e: unknown) => {
  console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
