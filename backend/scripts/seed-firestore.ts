/**
 * Seed dữ liệu mẫu NHẤT QUÁN cho cả 5 Firestore named database + Auth emulator (BE-05 mục 11).
 *
 *   pnpm seed:firestore --dry-run   # chỉ tính toán + kiểm tra bất biến, không ghi gì
 *   pnpm seed:firestore             # ghi vào Firebase Emulator (cần `pnpm emulators` đang chạy)
 *
 * An toàn: luôn trỏ vào emulator (đặt *_EMULATOR_HOST nếu chưa có) và từ chối project không bắt đầu bằng `demo-`.
 * Chạy lại nhiều lần cho cùng kết quả: ID cố định, document được ghi đè (set).
 * Phép chia và số dư tính bằng chính @gombill/domain-core → bất biến Σ = 0 luôn đúng.
 */
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import {
  applyDelta,
  assertZeroSum,
  compactBalances,
  computeSplits,
  encodeCrockford,
  expenseContribution,
  settlementContribution,
  simplifyDebts,
  suggestedAmount,
  type Balances,
  type Split,
  type SplitInput,
  type Transfer,
} from '@gombill/domain-core';

const DRY_RUN = process.argv.includes('--dry-run');
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT ?? 'demo-gombill';
/** Mật khẩu thử nghiệm cho tài khoản mẫu — CHỈ dùng trên Auth emulator. */
const SEED_PASSWORD = 'gombill-local-123';

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (days: number, hours = 0) => Timestamp.fromMillis(NOW - days * DAY - hours * 3_600_000);

type DbName = 'identity-db' | 'group-db' | 'expense-db' | 'ledger-db' | 'notification-db';
interface Write {
  db: DbName;
  path: string;
  data: Record<string, unknown>;
}
const writes: Write[] = [];
const put = (db: DbName, path: string, data: Record<string, unknown>) => writes.push({ db, path, data });

function check(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(`[seed] Vi phạm: ${message}`);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** ULID cố định theo nhãn: 10 ký tự thời gian (cố định) + 16 ký tự Crockford từ SHA-256 của nhãn. */
function seedUlid(label: string, timeMs = Date.UTC(2026, 10, 1)): string {
  let time = '';
  let t = timeMs;
  for (let i = 0; i < 10; i++) {
    time = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[t % 32] + time;
    t = Math.floor(t / 32);
  }
  return time + encodeCrockford(createHash('sha256').update(label).digest(), 16);
}
const seedCode = (label: string, length: number) => encodeCrockford(createHash('sha256').update(label).digest(), length);

// ───────────────────────────── identity-db ─────────────────────────────

const BANKS = [
  { bin: '970422', shortName: 'MBBank', name: 'Ngân hàng TMCP Quân đội' },
  { bin: '970436', shortName: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại Thương Việt Nam' },
  { bin: '970407', shortName: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  { bin: '970418', shortName: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { bin: '970415', shortName: 'VietinBank', name: 'Ngân hàng TMCP Công thương Việt Nam' },
  { bin: '970416', shortName: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
  { bin: '970432', shortName: 'VPBank', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
] as const;

interface SeedUser {
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  bank: { bin: string; accountNumber: string } | null;
  createdDaysAgo: number;
}

const USERS = {
  an: { uid: 'seed-uid-an', fullName: 'Nguyễn Văn An', email: 'an@example.com', phone: '0901000001', bank: { bin: '970422', accountNumber: '0123456789' }, createdDaysAgo: 60 },
  binh: { uid: 'seed-uid-binh', fullName: 'Trần Thị Bình', email: 'binh@example.com', phone: null, bank: { bin: '970436', accountNumber: '1012345678' }, createdDaysAgo: 58 },
  chi: { uid: 'seed-uid-chi', fullName: 'Lê Minh Chi', email: 'chi@example.com', phone: null, bank: null, createdDaysAgo: 30 }, // US-01 AC3: chưa khai báo ngân hàng
  dung: { uid: 'seed-uid-dung', fullName: 'Phạm Quốc Dũng', email: 'dung@example.com', phone: '0901000004', bank: { bin: '970407', accountNumber: '19031234567890' }, createdDaysAgo: 20 },
} satisfies Record<string, SeedUser>;
type UserKey = keyof typeof USERS;

/** Giống normalizeAccountName của identity-service: IN HOA, không dấu. */
function accountNameOf(fullName: string): string {
  return fullName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

function seedIdentity() {
  for (const b of BANKS) put('identity-db', `banks/${b.bin}`, { ...b, logo: null, transferSupported: true });
  // refreshedAt cũ → identity-service sẽ tự làm mới danh sách thật từ VietQR khi cần
  put('identity-db', 'meta/banks', { refreshedAt: ago(2), count: BANKS.length });

  for (const u of Object.values(USERS) as SeedUser[]) {
    const created = ago(u.createdDaysAgo);
    const bank = u.bank ? BANKS.find((b) => b.bin === u.bank!.bin) : undefined;
    check(!u.bank || bank, `bankBin ${u.bank?.bin} không có trong banks`);
    check(!u.bank || /^\d{6,19}$/.test(u.bank.accountNumber), 'accountNumber 6–19 chữ số (US-01 AC2)');
    const paymentAccount = u.bank && bank
      ? { bankBin: bank.bin, bankShortName: bank.shortName, accountNumber: u.bank.accountNumber, accountName: accountNameOf(u.fullName), updatedAt: created }
      : null;
    put('identity-db', `users/${u.uid}`, {
      uid: u.uid,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      avatarPath: null,
      paymentAccount,
      status: 'ACTIVE',
      version: paymentAccount ? 2 : 1,
      createdAt: created,
      updatedAt: created,
    });
    // Bản sao ở service khác
    put('group-db', `userProfiles/${u.uid}`, { fullName: u.fullName, updatedAt: created });
    if (paymentAccount) {
      const { updatedAt: _ignored, ...profile } = paymentAccount;
      put('ledger-db', `paymentProfiles/${u.uid}`, profile);
    }
  }
}

// ───────────────────────────── kịch bản nhóm ─────────────────────────────

interface MemberSpec {
  key: string;
  displayName: string;
  user: UserKey | null;
  role: 'ADMIN' | 'MEMBER';
  status: 'ACTIVE' | 'GUEST' | 'REMOVED';
  joinedDaysAgo: number;
}

interface ExpenseVersionSpec {
  title: string;
  total: number;
  paidBy: string;
  split: (m: (key: string) => string) => SplitInput;
  note?: string;
}

interface ExpenseSpec {
  key: string;
  createdBy: string; // member key
  daysAgo: number; // expenseDate = createdAt
  versions: ExpenseVersionSpec[]; // v1, v2… (sửa)
  editedDaysAgo?: number[]; // thời điểm của v2, v3…
  deleted?: { daysAgo: number; by: string };
}

interface SettlementSpec {
  key: string;
  from: string;
  to: string;
  /** null = trả đúng số gợi ý hiện tại của cặp (from → to). */
  amount: number | null;
  method: 'VIETQR' | 'CASH';
  /** Chuỗi trạng thái theo thời gian; phần tử đầu là PENDING (VietQR) hoặc CONFIRMED (tiền mặt, BR-12). */
  flow: { status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED'; daysAgo: number; hoursAgo?: number; by: UserKey }[];
  rejectReason?: string;
  note?: string;
}

interface GroupSpec {
  key: string;
  name: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdBy: UserKey;
  createdDaysAgo: number;
  members: MemberSpec[];
  inviteCode: string;
  oldInviteCodes?: string[];
  expenses: ExpenseSpec[];
  settlements: SettlementSpec[];
  guestClaim?: { member: string; token: string; createdBy: UserKey; daysAgo: number };
}

const GROUPS: GroupSpec[] = [
  {
    key: 'dalat',
    name: 'Du lịch Đà Lạt 2026',
    status: 'ACTIVE',
    createdBy: 'an',
    createdDaysAgo: 14,
    inviteCode: seedCode('invite-dalat-v2', 6),
    oldInviteCodes: [seedCode('invite-dalat-v1', 6)], // US-03 AC3: mã cũ hết hiệu lực
    members: [
      { key: 'an', displayName: 'Nguyễn Văn An', user: 'an', role: 'ADMIN', status: 'ACTIVE', joinedDaysAgo: 14 },
      { key: 'binh', displayName: 'Trần Thị Bình', user: 'binh', role: 'MEMBER', status: 'ACTIVE', joinedDaysAgo: 14 },
      { key: 'chi', displayName: 'Lê Minh Chi', user: 'chi', role: 'MEMBER', status: 'ACTIVE', joinedDaysAgo: 13 },
      { key: 'em', displayName: 'Hoàng Em', user: null, role: 'MEMBER', status: 'GUEST', joinedDaysAgo: 13 },
      { key: 'phuc', displayName: 'Đỗ Gia Phúc', user: null, role: 'MEMBER', status: 'REMOVED', joinedDaysAgo: 13 }, // khách đã bị xóa khi số dư = 0
    ],
    expenses: [
      {
        key: 'homestay', createdBy: 'an', daysAgo: 12,
        versions: [{ title: 'Tiền phòng homestay 3 đêm', total: 2_400_000, paidBy: 'an', split: (m) => ({ type: 'EQUAL', memberIds: [m('an'), m('binh'), m('chi'), m('em')] }) }],
      },
      {
        // Sửa số tiền (v1 → v2) + làm tròn BR-05: 1.000.000 chia 3, Bình trả → Bình 333.334
        key: 'lau', createdBy: 'binh', daysAgo: 11, editedDaysAgo: [10],
        versions: [
          { title: 'Ăn lẩu', total: 900_000, paidBy: 'binh', split: (m) => ({ type: 'EQUAL', memberIds: [m('an'), m('binh'), m('chi')] }) },
          { title: 'Ăn lẩu gà lá é', total: 1_000_000, paidBy: 'binh', split: (m) => ({ type: 'EQUAL', memberIds: [m('an'), m('binh'), m('chi')] }), note: 'Sửa lại theo hóa đơn có VAT' },
        ],
      },
      {
        key: 'xemay', createdBy: 'chi', daysAgo: 11,
        versions: [{ title: 'Thuê xe máy 2 ngày', total: 600_000, paidBy: 'chi', split: (m) => ({ type: 'EXACT', items: [{ memberId: m('an'), amount: 200_000 }, { memberId: m('binh'), amount: 200_000 }, { memberId: m('em'), amount: 200_000 }] }) }],
      },
      {
        key: 've', createdBy: 'an', daysAgo: 10,
        versions: [{ title: 'Vé tham quan Langbiang', total: 450_000, paidBy: 'an', split: (m) => ({ type: 'PERCENT', items: [{ memberId: m('an'), basisPoints: 3000 }, { memberId: m('binh'), basisPoints: 2500 }, { memberId: m('chi'), basisPoints: 2500 }, { memberId: m('em'), basisPoints: 2000 }] }) }],
      },
      {
        // Xóa mềm: không còn ảnh hưởng số dư, vẫn có lịch sử v1 (ACTIVE) và v2 (DELETED)
        key: 'cafe', createdBy: 'binh', daysAgo: 9, deleted: { daysAgo: 9, by: 'binh' },
        versions: [{ title: 'Cà phê (nhập nhầm)', total: 120_000, paidBy: 'binh', split: (m) => ({ type: 'EQUAL', memberIds: [m('an'), m('binh')] }) }],
      },
    ],
    settlements: [
      // BR-12: giao dịch có guest → tiền mặt, User ghi nhận, CONFIRMED ngay
      { key: 'em-an-cash', from: 'em', to: 'an', amount: 500_000, method: 'CASH', flow: [{ status: 'CONFIRMED', daysAgo: 8, by: 'an' }], note: 'Em gửi tiền mặt lúc ở Đà Lạt' },
      // US-10 AC2: chủ nợ báo chưa nhận được
      { key: 'binh-an-rejected', from: 'binh', to: 'an', amount: null, method: 'VIETQR', flow: [{ status: 'PENDING', daysAgo: 7, by: 'binh' }, { status: 'REJECTED', daysAgo: 6, by: 'an' }], rejectReason: 'Chưa thấy tiền về tài khoản' },
      // PENDING quá 24 giờ → BR-17 sẽ nhắc An xác nhận
      { key: 'chi-an-pending', from: 'chi', to: 'an', amount: null, method: 'VIETQR', flow: [{ status: 'PENDING', daysAgo: 2, by: 'chi' }] },
    ],
    guestClaim: { member: 'em', token: 'seed-claim-hoang-em', createdBy: 'an', daysAgo: 1 },
  },
  {
    key: 'q7',
    name: 'Nhà trọ Q7 — tháng 12',
    status: 'ACTIVE',
    createdBy: 'dung',
    createdDaysAgo: 10,
    inviteCode: seedCode('invite-q7', 6),
    members: [
      { key: 'dung', displayName: 'Phạm Quốc Dũng', user: 'dung', role: 'ADMIN', status: 'ACTIVE', joinedDaysAgo: 10 },
      { key: 'an', displayName: 'Nguyễn Văn An', user: 'an', role: 'MEMBER', status: 'ACTIVE', joinedDaysAgo: 10 },
    ],
    expenses: [
      { key: 'dien', createdBy: 'dung', daysAgo: 6, versions: [{ title: 'Tiền điện tháng 12', total: 850_000, paidBy: 'dung', split: (m) => ({ type: 'EQUAL', memberIds: [m('dung'), m('an')] }) }] },
      { key: 'nuoc', createdBy: 'an', daysAgo: 5, versions: [{ title: 'Nước + internet', total: 330_000, paidBy: 'an', split: (m) => ({ type: 'EXACT', items: [{ memberId: m('dung'), amount: 165_000 }, { memberId: m('an'), amount: 165_000 }] }) }] },
    ],
    settlements: [],
  },
  {
    key: 'teambuilding',
    name: 'Team building 2025',
    status: 'ARCHIVED',
    createdBy: 'an',
    createdDaysAgo: 50,
    inviteCode: seedCode('invite-teambuilding', 6),
    members: [
      { key: 'an', displayName: 'Nguyễn Văn An', user: 'an', role: 'ADMIN', status: 'ACTIVE', joinedDaysAgo: 50 },
      { key: 'binh', displayName: 'Trần Thị Bình', user: 'binh', role: 'MEMBER', status: 'ACTIVE', joinedDaysAgo: 50 },
    ],
    expenses: [
      { key: 'san', createdBy: 'an', daysAgo: 45, versions: [{ title: 'Thuê sân bóng', total: 500_000, paidBy: 'an', split: (m) => ({ type: 'EQUAL', memberIds: [m('an'), m('binh')] }) }] },
    ],
    settlements: [
      { key: 'binh-an-done', from: 'binh', to: 'an', amount: null, method: 'VIETQR', flow: [{ status: 'PENDING', daysAgo: 44, by: 'binh' }, { status: 'CONFIRMED', daysAgo: 44, hoursAgo: -3, by: 'an' }] },
    ],
  },
];

// ───────────────────────────── trạng thái ledger ─────────────────────────────

interface LedgerState {
  net: Balances;
  provisional: Balances;
  pending: { settlementId: string; from: string; to: string; amount: number; createdAt: Timestamp }[];
  debtSince: Record<string, Timestamp>;
  version: number;
  lastExpenseVersionAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Giống recompute() của ledger-service: kiểm tra Σ=0, cập nhật debtSince theo provisional. */
function recompute(s: LedgerState, at: Timestamp): LedgerState {
  const net = compactBalances(s.net);
  const provisional = compactBalances(s.provisional);
  assertZeroSum(net);
  assertZeroSum(provisional);
  const debtSince: Record<string, Timestamp> = {};
  for (const [id, v] of Object.entries(provisional)) if (v < 0) debtSince[id] = s.debtSince[id] ?? at;
  return { ...s, net, provisional, debtSince, version: s.version + 1, updatedAt: at };
}

const sumOwed = (splits: Split[]) => splits.reduce((a, s) => a + s.owedAmount, 0);
const tsIso = (t: Timestamp) => t.toDate().toISOString();

interface Summary {
  group: string;
  members: Record<string, string>;
  net: Balances;
  provisional: Balances;
  suggestions: Transfer[];
}
const summaries: Summary[] = [];

function seedGroup(spec: GroupSpec) {
  const groupId = seedUlid(`group-${spec.key}`);
  const memberIds = Object.fromEntries(spec.members.map((m) => [m.key, `mem_${seedUlid(`member-${spec.key}-${m.key}`)}`]));
  const mid = (key: string) => {
    const id = memberIds[key];
    check(id, `member key "${key}" không có trong nhóm ${spec.key}`);
    return id;
  };
  const uidOf = (key: UserKey) => USERS[key].uid;
  const memberByKey = (key: string) => spec.members.find((m) => m.key === key)!;
  const created = ago(spec.createdDaysAgo);

  // ── group-db/groups ──
  const members = Object.fromEntries(
    spec.members.map((m, order) => [
      mid(m.key),
      { displayName: m.displayName, userId: m.user ? uidOf(m.user) : null, role: m.role, status: m.status, joinedAt: ago(m.joinedDaysAgo), order },
    ]),
  );
  const current = spec.members.filter((m) => m.status !== 'REMOVED');
  check(new Set(current.map((m) => m.displayName.toLocaleLowerCase('vi'))).size === current.length, `BR-14b tên trùng trong ${spec.key}`);
  check(spec.members.some((m) => m.role === 'ADMIN' && m.status === 'ACTIVE' && m.user), `BR-14 nhóm ${spec.key} thiếu Admin`);
  check(spec.name.length >= 1 && spec.name.length <= 60, 'US-02 tên nhóm 1–60 ký tự');
  const memberUids = [...new Set(spec.members.filter((m) => m.status === 'ACTIVE' && m.user).map((m) => uidOf(m.user!)))];
  // version nhóm: tạo + mỗi thành viên thêm vào + (lưu trữ) + (đổi mã mời)
  const groupVersion = spec.members.length + (spec.status === 'ARCHIVED' ? 1 : 0) + (spec.oldInviteCodes?.length ?? 0);
  const groupUpdated = spec.status === 'ARCHIVED' ? ago(30) : ago(Math.min(...spec.members.map((m) => m.joinedDaysAgo)));
  put('group-db', `groups/${groupId}`, {
    name: spec.name,
    status: spec.status,
    createdBy: uidOf(spec.createdBy),
    memberUids,
    members,
    inviteCode: spec.inviteCode,
    version: groupVersion,
    createdAt: created,
    updatedAt: groupUpdated,
  });
  put('group-db', `inviteCodes/${spec.inviteCode}`, { groupId, active: true, createdAt: created });
  for (const old of spec.oldInviteCodes ?? []) put('group-db', `inviteCodes/${old}`, { groupId, active: false, createdAt: created });
  if (spec.guestClaim) {
    const c = spec.guestClaim;
    check(memberByKey(c.member).status === 'GUEST', 'guestClaim phải trỏ tới thành viên GUEST');
    const expiresAt = Timestamp.fromMillis(ago(c.daysAgo).toMillis() + 7 * DAY);
    put('group-db', `guestClaims/${sha256(c.token)}`, {
      groupId, memberId: mid(c.member), createdBy: uidOf(c.createdBy), status: 'OPEN',
      expiresAt, purgeAt: Timestamp.fromMillis(expiresAt.toMillis() + 30 * DAY), usedBy: null, usedAt: null, // K3
    });
  }

  // ── bản sao groupAccess + memberDirectory (expense, ledger, notification) ──
  const directoryMembers = Object.fromEntries(
    Object.entries(members).map(([id, m]) => [id, { userId: m.userId, displayName: m.displayName, role: m.role, status: m.status, order: m.order }]),
  );
  for (const db of ['expense-db', 'ledger-db', 'notification-db'] as const) {
    put(db, `groupAccess/${groupId}`, { memberUids, archived: spec.status === 'ARCHIVED', version: groupVersion, updatedAt: groupUpdated });
    put(db, `memberDirectory/${groupId}`, { name: spec.name, members: directoryMembers, version: groupVersion, updatedAt: groupUpdated });
  }
  const order = spec.members.map((m) => mid(m.key));
  const removedIds = new Set(spec.members.filter((m) => m.status === 'REMOVED').map((m) => mid(m.key)));

  // ── dòng thời gian sự kiện tác động số dư ──
  type Ev =
    | { at: Timestamp; kind: 'expense'; expenseId: string; before: { paidBy: string; totalAmount: number; splits: Split[]; deleted?: boolean } | null; after: { paidBy: string; totalAmount: number; splits: Split[]; deleted?: boolean } }
    | { at: Timestamp; kind: 'settlement'; s: SettlementSpec; settlementId: string; step: number };
  const events: Ev[] = [];

  // ── expense-db ──
  for (const e of spec.expenses) {
    const expenseId = seedUlid(`expense-${spec.key}-${e.key}`);
    const createdAt = ago(e.daysAgo);
    let prev: { paidBy: string; totalAmount: number; splits: Split[]; deleted?: boolean } | null = null;
    let doc: Record<string, unknown> = {};
    const versionTimes = [createdAt, ...(e.editedDaysAgo ?? []).map((d) => ago(d))];
    check(versionTimes.length === e.versions.length, `editedDaysAgo của ${e.key} phải khớp số version`);

    e.versions.forEach((v, i) => {
      const split = v.split(mid);
      const splits = computeSplits(v.total, split, mid(v.paidBy), order);
      check(sumOwed(splits) === v.total, `BR-02 ${e.key} v${i + 1}`);
      for (const id of [mid(v.paidBy), ...splits.map((x) => x.memberId)]) {
        check(!removedIds.has(id), `${e.key}: thành viên REMOVED không dùng được trong khoản chi`);
      }
      const updatedAt = versionTimes[i]!;
      doc = {
        title: v.title,
        totalAmount: v.total,
        paidBy: mid(v.paidBy),
        splitType: split.type,
        splitInput: split,
        splits,
        participantIds: [...new Set([mid(v.paidBy), ...splits.filter((s) => s.owedAmount > 0).map((s) => s.memberId)])],
        receiptPath: null,
        note: v.note ?? null,
        expenseDate: createdAt,
        status: 'ACTIVE',
        createdBy: mid(e.createdBy),
        updatedBy: mid(i === 0 ? e.createdBy : v.paidBy),
        version: i + 1,
        createdAt,
        updatedAt,
      };
      put('expense-db', `groups/${groupId}/expenses/${expenseId}/history/${i + 1}`, { version: i + 1, snapshot: doc, changedBy: doc.updatedBy, changedAt: updatedAt });
      const after = { paidBy: mid(v.paidBy), totalAmount: v.total, splits };
      events.push({ at: updatedAt, kind: 'expense', expenseId, before: prev, after });
      prev = after;
    });

    if (e.deleted) {
      const at = ago(e.deleted.daysAgo, -1);
      doc = { ...doc, status: 'DELETED', updatedBy: mid(e.deleted.by), version: (doc.version as number) + 1, updatedAt: at };
      put('expense-db', `groups/${groupId}/expenses/${expenseId}/history/${doc.version}`, { version: doc.version, snapshot: doc, changedBy: doc.updatedBy, changedAt: at });
      events.push({ at, kind: 'expense', expenseId, before: prev, after: { ...prev!, deleted: true } });
      prev = { ...prev!, deleted: true };
    }
    put('expense-db', `groups/${groupId}/expenses/${expenseId}`, doc);
    put('ledger-db', `expenseSnapshots/${groupId}_${expenseId}`, { groupId, expenseId, version: doc.version, deleted: doc.status === 'DELETED', paidBy: prev!.paidBy, totalAmount: prev!.totalAmount, splits: prev!.splits });
  }

  for (const s of spec.settlements) {
    const settlementId = seedCode(`settlement-${spec.key}-${s.key}`, 8);
    s.flow.forEach((f, step) => events.push({ at: ago(f.daysAgo, f.hoursAgo ?? 0), kind: 'settlement', s, settlementId, step }));
  }
  events.sort((a, b) => a.at.toMillis() - b.at.toMillis());

  // ── chạy ledger theo thời gian (giống ledger-service) ──
  let st: LedgerState = { net: {}, provisional: {}, pending: [], debtSince: {}, version: 0, lastExpenseVersionAt: null, updatedAt: null };
  const settlementDocs = new Map<string, Record<string, unknown>>();
  for (const ev of events) {
    if (ev.kind === 'expense') {
      const delta = applyDelta(expenseContribution(ev.after), expenseContribution(ev.before), -1);
      st = { ...st, net: applyDelta(st.net, delta), provisional: applyDelta(st.provisional, delta), lastExpenseVersionAt: ev.at };
    } else {
      const { s, settlementId, step } = ev;
      const f = s.flow[step]!;
      const from = mid(s.from);
      const to = mid(s.to);
      const isGuestPair = memberByKey(s.from).user === null || memberByKey(s.to).user === null;
      let doc = settlementDocs.get(settlementId);
      if (step === 0) {
        const max = suggestedAmount(simplifyDebts(compactBalances(st.provisional)), from, to);
        const amount = s.amount ?? max;
        check(amount > 0 && amount <= max, `BR-11 ${s.key}: ${amount} > gợi ý ${max}`);
        check(!isGuestPair || s.method === 'CASH', `BR-12 ${s.key}: có guest phải ghi nhận tiền mặt`);
        if (s.method === 'VIETQR') {
          const payee = memberByKey(s.to).user;
          check(payee && USERS[payee].bank, `US-01 AC3 ${s.key}: người nhận chưa có tài khoản ngân hàng`);
        }
        const c = settlementContribution({ fromMemberId: from, toMemberId: to, amount });
        if (f.status === 'PENDING') {
          check(!st.pending.some((p) => p.from === from && p.to === to), `BR-13b ${s.key}: cặp đã có PENDING`);
          st = { ...st, provisional: applyDelta(st.provisional, c), pending: [...st.pending, { settlementId, from, to, amount, createdAt: ev.at }] };
        } else {
          check(f.status === 'CONFIRMED', `${s.key}: trạng thái đầu phải là PENDING hoặc CONFIRMED`);
          st = { ...st, net: applyDelta(st.net, c), provisional: applyDelta(st.provisional, c) };
        }
        doc = {
          fromMemberId: from, toMemberId: to, amount, method: s.method, status: f.status,
          createdByUid: uidOf(f.by), recordedByUid: f.status === 'CONFIRMED' ? uidOf(f.by) : null,
          rejectReason: null, note: s.note ?? null,
          statusHistory: [{ status: f.status, at: ev.at, byUid: uidOf(f.by) }],
          version: 1, createdAt: ev.at, updatedAt: ev.at,
        };
      } else {
        check(doc && doc.status === 'PENDING', `${s.key}: chỉ chuyển trạng thái từ PENDING`);
        const amount = doc.amount as number;
        const c = settlementContribution({ fromMemberId: from, toMemberId: to, amount });
        const pending = st.pending.filter((p) => p.settlementId !== settlementId);
        // BR-13: chủ nợ xác nhận/từ chối, người nợ hủy
        const expectedActor = f.status === 'CANCELLED' ? s.from : s.to;
        check(memberByKey(expectedActor).user === f.by, `BR-13 ${s.key}: ${f.status} sai người thao tác`);
        st = f.status === 'CONFIRMED'
          ? { ...st, net: applyDelta(st.net, c), pending }
          : { ...st, provisional: applyDelta(st.provisional, c, -1), pending };
        doc = {
          ...doc, status: f.status,
          rejectReason: f.status === 'REJECTED' ? s.rejectReason ?? null : null,
          statusHistory: [...(doc.statusHistory as unknown[]), { status: f.status, at: ev.at, byUid: uidOf(f.by) }],
          version: (doc.version as number) + 1, updatedAt: ev.at,
        };
      }
      settlementDocs.set(settlementId, doc);
    }
    st = recompute(st, ev.at);
  }
  for (const [id, doc] of settlementDocs) put('ledger-db', `groups/${groupId}/settlements/${id}`, doc);

  // ── đối soát: tính lại từ nguồn phải khớp tăng dần (NFR-02) ──
  let rebuilt: Balances = {};
  for (const e of spec.expenses) {
    const snap = writes.find((w) => w.path === `expenseSnapshots/${groupId}_${seedUlid(`expense-${spec.key}-${e.key}`)}`)!.data;
    rebuilt = applyDelta(rebuilt, expenseContribution(snap as never));
  }
  let rebuiltProv = { ...rebuilt };
  for (const d of settlementDocs.values()) {
    const c = settlementContribution(d as never);
    if (d.status === 'CONFIRMED') { rebuilt = applyDelta(rebuilt, c); rebuiltProv = applyDelta(rebuiltProv, c); }
    if (d.status === 'PENDING') rebuiltProv = applyDelta(rebuiltProv, c);
  }
  check(sameBalances(compactBalances(rebuilt), st.net), `đối soát net lệch ở ${spec.key}`);
  check(sameBalances(compactBalances(rebuiltProv), st.provisional), `đối soát provisional lệch ở ${spec.key}`);

  const suggestions = simplifyDebts(st.provisional);
  put('ledger-db', `balances/${groupId}`, {
    memberUids,
    net: st.net,
    provisional: st.provisional,
    suggestions,
    pending: st.pending,
    debtSince: st.debtSince,
    lastExpenseVersionAt: st.lastExpenseVersionAt,
    version: st.version,
    updatedAt: st.updatedAt,
  });

  // ── bản sao từ ledger ──
  const byMember: Record<string, { net: number; hasPending: boolean }> = {};
  for (const id of new Set([...Object.keys(st.net), ...st.pending.flatMap((p) => [p.from, p.to])])) {
    byMember[id] = { net: st.net[id] ?? 0, hasPending: st.pending.some((p) => p.from === id || p.to === id) };
  }
  for (const m of spec.members.filter((x) => x.status === 'REMOVED')) {
    check(!byMember[mid(m.key)] || (byMember[mid(m.key)]!.net === 0 && !byMember[mid(m.key)]!.hasPending), `BR-14 ${m.key} bị xóa khi còn số dư`);
  }
  put('group-db', `memberBalances/${groupId}`, { byMember });
  put('notification-db', `openDebts/${groupId}`, {
    suggestions,
    debtSince: Object.fromEntries(Object.entries(st.debtSince).map(([k, v]) => [k, tsIso(v)])),
    pending: st.pending.map((p) => ({ ...p, createdAt: tsIso(p.createdAt) })),
    version: st.version,
  });

  summaries.push({
    group: spec.name,
    members: Object.fromEntries(spec.members.map((m) => [mid(m.key), m.displayName])),
    net: st.net,
    provisional: st.provisional,
    suggestions,
  });
  return { groupId, mid, settlementIdOf: (key: string) => seedCode(`settlement-${spec.key}-${key}`, 8), expenseIdOf: (key: string) => seedUlid(`expense-${spec.key}-${key}`) };
}

function sameBalances(a: Balances, b: Balances): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
}

// ───────────────────────────── notification-db ─────────────────────────────

function seedNotifications(g: Record<string, ReturnType<typeof seedGroup>>) {
  const dalat = g.dalat!;
  const vnd = (n: number) => `${new Intl.NumberFormat('vi-VN').format(n)}đ`;
  const pendingAmount = (writes.find((w) => w.path === `groups/${dalat.groupId}/settlements/${dalat.settlementIdOf('chi-an-pending')}`)!.data.amount as number);

  const inbox = (uid: string, key: string, at: Timestamp, item: { type: string; title: string; body: string; data: Record<string, string>; read: boolean }) =>
    put('notification-db', `users/${uid}/inbox/${seedUlid(`inbox-${key}`, at.toMillis())}`, {
      ...item, data: { ...item.data, type: item.type }, createdAt: at,
      expireAt: Timestamp.fromMillis(at.toMillis() + 90 * DAY), // K5
    });

  inbox(USERS.an.uid, 'an-settlement-requested', ago(2), {
    type: 'SETTLEMENT_REQUESTED', title: `Lê Minh Chi báo đã chuyển ${vnd(pendingAmount)}`, body: 'Nhóm Du lịch Đà Lạt 2026 — bấm để xác nhận',
    data: { groupId: dalat.groupId, settlementId: dalat.settlementIdOf('chi-an-pending') }, read: false,
  });
  inbox(USERS.an.uid, 'an-expense-updated', ago(10), {
    type: 'EXPENSE_UPDATED', title: 'Trần Thị Bình đã sửa khoản chi "Ăn lẩu gà lá é"', body: 'Nhóm Du lịch Đà Lạt 2026',
    data: { groupId: dalat.groupId, expenseId: dalat.expenseIdOf('lau') }, read: true,
  });
  inbox(USERS.binh.uid, 'binh-settlement-rejected', ago(6), {
    type: 'SETTLEMENT_REJECTED', title: 'Nguyễn Văn An chưa nhận được tiền', body: 'Lý do: Chưa thấy tiền về tài khoản',
    data: { groupId: dalat.groupId, settlementId: dalat.settlementIdOf('binh-an-rejected') }, read: false,
  });
  inbox(USERS.binh.uid, 'binh-reminder', ago(1), {
    type: 'REMINDER', title: 'Nguyễn Văn An nhắc bạn thanh toán', body: 'Nhóm Du lịch Đà Lạt 2026',
    data: { groupId: dalat.groupId }, read: false,
  });
  inbox(USERS.chi.uid, 'chi-member-added', ago(13), {
    type: 'MEMBER_ADDED', title: 'Bạn đã được thêm vào nhóm Du lịch Đà Lạt 2026', body: 'Bấm để xem nhóm',
    data: { groupId: dalat.groupId }, read: true,
  });

  // BR-15: An đã nhắc Bình thủ công hôm qua → chưa được nhắc lại trong 24 giờ
  put('notification-db', `reminderLog/${dalat.groupId}_${dalat.mid('binh')}_${dalat.mid('an')}`, { lastManualAt: ago(1), count: 1 });
  // Bình tắt nhắc tự động cho nhóm Đà Lạt; Dũng đổi giờ yên tĩnh
  put('notification-db', `preferences/${USERS.binh.uid}`, { autoReminder: { default: true, byGroup: { [dalat.groupId]: false } }, quietHours: { start: '22:00', end: '08:00' } });
  put('notification-db', `preferences/${USERS.dung.uid}`, { autoReminder: { default: true, byGroup: {} }, quietHours: { start: '23:00', end: '07:00' } });
  // devices: không seed — app thật tự đăng ký Expo push token khi đăng nhập
}

// ───────────────────────────── main ─────────────────────────────

async function main() {
  seedIdentity();
  const groups = Object.fromEntries(GROUPS.map((spec) => [spec.key, seedGroup(spec)]));
  seedNotifications(groups);

  // Tóm tắt
  const counts = new Map<string, number>();
  for (const w of writes) {
    const col = w.path.split('/').filter((_, i) => i % 2 === 0).join('/');
    counts.set(`${w.db} · ${col}`, (counts.get(`${w.db} · ${col}`) ?? 0) + 1);
  }
  console.log(`\nGomBill seed — ${writes.length} document${DRY_RUN ? ' (dry-run, không ghi)' : ''}`);
  console.table(Object.fromEntries([...counts].sort().map(([k, v]) => [k, v])));
  for (const s of summaries) {
    const name = (id: string) => s.members[id] ?? id;
    console.log(`\n▸ ${s.group}`);
    console.table(Object.fromEntries(Object.keys(s.members).map((id) => [name(id), { net: s.net[id] ?? 0, provisional: s.provisional[id] ?? 0 }])));
    for (const t of s.suggestions) console.log(`  gợi ý: ${name(t.from)} → ${name(t.to)}: ${t.amount.toLocaleString('vi-VN')}đ`);
  }
  console.log('\n✔ Mọi bất biến đều đạt: Σ chia = tổng (BR-02), Σ số dư = 0 (BR-07), đối soát khớp (NFR-02), BR-11/12/13/13b/14/14b.');

  if (DRY_RUN) return;

  if (!PROJECT_ID.startsWith('demo-')) {
    throw new Error(`Từ chối seed project "${PROJECT_ID}": chỉ cho phép project emulator dạng demo-*`);
  }
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
  console.log(`\nGhi vào emulator ${process.env.FIRESTORE_EMULATOR_HOST} (project ${PROJECT_ID})…`);

  const app = initializeApp({ projectId: PROJECT_ID });
  const auth = getAuth(app);
  for (const u of Object.values(USERS)) {
    const props = { email: u.email, password: SEED_PASSWORD, displayName: u.fullName, emailVerified: true };
    try {
      await auth.updateUser(u.uid, props);
    } catch (e) {
      if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
      await auth.createUser({ uid: u.uid, ...props });
    }
  }

  for (const dbName of new Set(writes.map((w) => w.db))) {
    const db = getFirestore(app, dbName);
    const batchWrites = writes.filter((w) => w.db === dbName);
    for (let i = 0; i < batchWrites.length; i += 400) {
      const batch = db.batch();
      for (const w of batchWrites.slice(i, i + 400)) batch.set(db.doc(w.path), w.data);
      await batch.commit();
    }
    console.log(`  ${dbName}: ${batchWrites.length} document`);
  }
  console.log(`\nXong. Đăng nhập app bằng ${Object.values(USERS).map((u) => u.email).join(', ')} (mật khẩu trong scripts/seed-firestore.ts).`);
  console.log(`Link nhận hồ sơ guest "Hoàng Em": <PUBLIC_APP_URL>/claim/${GROUPS[0]!.guestClaim!.token}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
