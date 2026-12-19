import { Timestamp } from 'firebase/firestore';
import type { BalancesDoc, ExpenseDoc, GroupDoc, InboxDoc, UserDoc, WithId } from '@/data/models';
import type { components } from '@/data/schema';

export const demoEmail = 'demo@gmail.com';
export const demoPassword = __DEV__ ? (process.env.EXPO_PUBLIC_LOCAL_DEMO_PASSWORD ?? 'gombill-local-123') : '';
const uid = 'preview-user';

function example(id: string, name: string, title: string, other: string, myNet: number, at: Timestamp) {
  const paidBy = myNet > 0 ? 'me' : 'friend';
  const debtor = paidBy === 'me' ? 'friend' : 'me';
  const share = Math.abs(myNet);
  const friendUid = 'preview-' + id;
  const memberUids = [uid, friendUid];
  const group: WithId<GroupDoc> = {
    id,
    name,
    memberUids,
    createdBy: friendUid,
    status: 'ACTIVE',
    inviteCode: '',
    createdAt: at,
    updatedAt: at,
    version: 1,
    members: {
      me: { displayName: 'GomBill Demo', userId: uid, role: 'MEMBER', status: 'ACTIVE', joinedAt: at, order: 1 },
      friend: { displayName: other, userId: friendUid, role: 'ADMIN', status: 'ACTIVE', joinedAt: at, order: 0 },
    },
  };
  const participantIds = ['me', 'friend'];
  const expense: WithId<ExpenseDoc> = {
    id: 'bill-' + id,
    title,
    paidBy,
    totalAmount: share * 2,
    participantIds,
    splitType: 'EQUAL',
    splitInput: { type: 'EQUAL', memberIds: participantIds },
    splits: participantIds.map((memberId) => ({ memberId, owedAmount: share })),
    receiptPath: null,
    note: null,
    expenseDate: at,
    status: 'ACTIVE',
    createdBy: paidBy,
    updatedBy: paidBy,
    version: 1,
    createdAt: at,
    updatedAt: at,
  };
  const net = { me: myNet, friend: -myNet };
  const balances: WithId<BalancesDoc> = {
    id,
    memberUids,
    net,
    provisional: net,
    suggestions: [{ from: debtor, to: paidBy, amount: share }],
    pending: [],
    debtSince: { [debtor]: at },
    lastExpenseVersionAt: at,
    version: 1,
    updatedAt: at,
  };
  return { group, expense, balances, myNet };
}

export function createLocalDemo() {
  const now = Timestamp.now();
  const me: WithId<UserDoc> = {
    id: uid,
    uid,
    fullName: 'GomBill Demo',
    email: demoEmail,
    phone: null,
    avatarPath: null,
    paymentAccount: null,
    version: 1,
    updatedAt: now,
  };
  const trip = example('dalat', 'Đà Lạt cuối tuần', 'Tiền homestay', 'Minh Anh', 450000, now);
  const lunch = example(
    'lunch',
    'Ăn trưa văn phòng',
    'Cơm trưa',
    'Hoàng Nam',
    -65000,
    Timestamp.fromMillis(now.toMillis() - 86400000),
  );
  const home = example(
    'home',
    'Nhà chung',
    'Tiền điện tháng này',
    'Gia Hân',
    180000,
    Timestamp.fromMillis(now.toMillis() - 2 * 86400000),
  );
  const party = example(
    'party',
    'Sinh nhật hội bạn',
    'Bánh kem',
    'An',
    0,
    Timestamp.fromMillis(now.toMillis() - 10 * 86400000),
  );
  party.group.status = 'ARCHIVED';
  party.expense.totalAmount = 360000;
  party.expense.splits.forEach((s) => {
    s.owedAmount = 180000;
  });
  party.balances.suggestions = [];
  party.balances.debtSince = {};
  const samples = [trip, lunch, home, party];
  const groups = samples.map(({ group, myNet }) => ({
    groupId: group.id,
    myMemberId: 'me',
    net: myNet,
    owing: Math.max(0, -myNet),
    receiving: Math.max(0, myNet),
  }));
  const summary: components['schemas']['MeSummary'] = {
    totalReceiving: groups.reduce((sum, g) => sum + g.receiving, 0),
    totalOwing: groups.reduce((sum, g) => sum + g.owing, 0),
    groups,
  };
  const expiresAfter90Days = (at: Timestamp) => Timestamp.fromMillis(at.toMillis() + 90 * 86_400_000);
  const inbox: WithId<InboxDoc>[] = [
    {
      id: 'notice-trip',
      type: 'EXPENSE_CREATED',
      title: trip.group.name,
      body: 'Bạn đã thêm khoản tiền homestay.',
      read: true,
      createdAt: now,
      expireAt: expiresAfter90Days(now),
      data: { type: 'EXPENSE_CREATED', groupId: trip.group.id, expenseId: trip.expense.id },
    },
    {
      id: 'notice-lunch',
      type: 'EXPENSE_CREATED',
      title: lunch.group.name,
      body: 'Hoàng Nam đã thêm khoản chi Cơm trưa.',
      read: true,
      createdAt: lunch.expense.createdAt,
      expireAt: expiresAfter90Days(lunch.expense.createdAt),
      data: { type: 'EXPENSE_CREATED', groupId: lunch.group.id, expenseId: lunch.expense.id },
    },
    {
      id: 'notice-home',
      type: 'REMINDER',
      title: 'Nhà chung',
      body: 'Bạn còn một khoản tiền điện cần nhận từ Gia Hân.',
      read: true,
      createdAt: home.expense.createdAt,
      expireAt: expiresAfter90Days(home.expense.createdAt),
      data: { type: 'REMINDER', groupId: home.group.id },
    },
    {
      id: 'notice-party',
      type: 'SETTLEMENT_CONFIRMED',
      title: party.group.name,
      body: 'Mọi khoản chi trong nhóm đã được thanh toán.',
      read: true,
      createdAt: party.expense.createdAt,
      expireAt: expiresAfter90Days(party.expense.createdAt),
      data: { type: 'SETTLEMENT_CONFIRMED', groupId: party.group.id },
    },
  ];
  return {
    me,
    summary,
    inbox,
    groups: samples.map(({ group }) => group),
    find: (id: string) => samples.find(({ group }) => group.id === id),
  };
}
