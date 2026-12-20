import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ROUTES, matchRoute } from '@gombill/contracts';
import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import { auth } from '@/data/firebase';
import { useBootstrapMe } from '@/features/auth/api/useBootstrapMe';
import * as groups from '@/features/groups/api/useGroupCommands';
import * as expenses from '@/features/expenses/api/useExpenseCommands';
import * as balances from '@/features/balances/api/useBalanceCommands';
import * as settlements from '@/features/settlements/api/useSettlementCommands';
import * as profile from '@/features/profile/api/useProfileCommands';
import * as bank from '@/features/profile/api/usePaymentAccount';
import * as notifications from '@/features/notifications/api/useNotificationCommands';
import { useRegisterDevice, unregisterThisDevice } from '@/features/notifications/api/useRegisterDevice';
import { putImage } from '@/shared/lib/imageUpload';

vi.mock('react', async (original) => ({
  ...await original(),
  useCallback: (fn) => fn,
  useRef: (current) => ({ current }),
  useEffect: () => {},
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...await original(),
  useQueryClient: () => client,
  useQuery: (options) => options,
  useInfiniteQuery: (options) => options,
  useMutation: (options) => options,
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useUid: () => 'uid1',
  useAuth: () => ({ signOut }),
  useDemo: () => demo,
}));
vi.mock('@/data/firebase', () => ({ auth: { currentUser: null } }));
vi.mock('@/shared/lib/imageUpload', () => ({ putImage: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('expo-device', () => ({ isDevice: true }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-notifications', () => ({
  requestPermissionsAsync: async () => ({ status: 'granted' }),
  getExpoPushTokenAsync: async () => ({ data: 'ExpoPushToken[test]' }),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => 'test-device' },
}));

let client, demo, requests;
const signOut = vi.fn();
const getIdToken = vi.fn(async (force) => force ? 'fresh' : 'first');
const fetchMock = vi.fn();
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});
const run = (options, value) => new MutationObserver(client, options).mutate(value);
const read = (options) => client.fetchQuery(options);
const pages = (options) => client.fetchInfiniteQuery(options);
const image = { uri: 'file:///local.jpg', contentType: 'image/jpeg', sizeBytes: 1024, width: 800, height: 600 };
const fileName = '01ABCD12345678901234567890.jpg';
const split = { totalAmount: 25000, paidBy: 'm1', split: { type: 'EQUAL', memberIds: ['m1', 'm2'] } };
const expense = { ...split, title: 'Ăn sáng', expenseDate: '2026-01-02T05:00:00.000Z' };
const prefs = { autoReminder: { default: false, byGroup: { g1: true } }, quietHours: { start: '22:00', end: '07:00' } };

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  auth.currentUser = { uid: 'uid1', getIdToken };
  demo = undefined;
  requests = [];
  fetchMock.mockReset().mockImplementation(async (request) => {
    const url = new URL(request.url);
    const route = matchRoute(request.method, url.pathname);
    if (!route) throw new Error('Không có route ' + url.pathname);
    const body = request.body ? await request.json() : undefined;
    requests.push({ route, body, url, headers: request.headers });
    if (route.status === 204) return new Response(null, { status: 204 });
    return json({
      ok: true, items: [], nextCursor: null, uploadUrl: 'https://storage.invalid/put',
      receiptPath: 'receipts/g1/' + fileName, avatarPath: 'avatars/uid1/' + fileName,
      proofPath: 'proofs/g1/' + fileName,
      ...(route.operationId === 'putNotificationPreferences' ? prefs : {}),
    }, route.status);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
});

it('mỗi BIN chỉ hiện ngân hàng đầu tiên hỗ trợ chuyển khoản, kể cả khi đọc cache', async () => {
  const baoKim = { bin: '971022', shortName: 'BaoKim', name: 'Bảo Kim', transferSupported: true, logo: null };
  const viCasso = { ...baoKim, shortName: 'ViCasso', name: 'Ví Casso by Bảo Kim' };
  const mb = { ...baoKim, bin: '970422', shortName: 'MB', name: 'MB Bank' };
  const data = {
    items: [
      { ...baoKim, shortName: 'Không hỗ trợ', transferSupported: false },
      baoKim, mb, viCasso,
      { ...mb, bin: '970000', transferSupported: false },
    ],
    refreshedAt: '2026-01-02T05:00:00.000Z',
  };
  fetchMock.mockResolvedValueOnce(json(data));
  const options = bank.useBanks();
  const result = await new QueryObserver(client, options).refetch();
  expect(result.data).toEqual({ ...data, items: [baoKim, mb] });
  expect(new QueryObserver(client, options).getCurrentResult().data).toEqual(result.data);
  expect(client.getQueryData(options.queryKey)).toEqual(data);
});

it('đối chiếu các request của mobile với toàn bộ route và schema của gateway', async () => {
  await run(useBootstrapMe(), { fullName: 'Minh Anh' });
  await read(profile.useProfile());
  await run(profile.useUpdateProfile(), { fullName: 'GomBill', phone: '0912345678' });
  await read(bank.useBanks());
  await run(bank.usePutPaymentAccount(), { bankBin: '970422', accountNumber: '00000123', accountName: 'DEMO' });
  await run(bank.useDeletePaymentAccount());
  await run(profile.useUploadAvatar(), image);
  await read(profile.useAvatarUrl('avatars/uid1/' + fileName));
  expect(profile.useAvatarUrl(null).enabled).toBe(false);
  await run(groups.useCreateGroup(), 'Du lịch');
  await run(groups.useJoinGroup(), 'ABC123');
  await read(groups.useGroupDetails('g1'));
  await run(groups.useUpdateGroup('g1'), { version: 7, name: 'Đi chơi' });
  await run(groups.useRotateInviteCode('g1'));
  await run(groups.useAddGuest('g1'), { displayName: 'An' });
  await run(groups.useUpdateMember('g1', 'm2'), { version: 7, role: 'ADMIN' });
  await run(groups.useCreateClaimLink('g1', 'm2'));
  await run(groups.useAcceptClaim(), 'example-claim-token');
  await run(groups.useRemoveMember('g1', 'm2'));
  await run(groups.useArchiveGroup('g1'));
  await run(groups.useLeaveGroup('g1'));
  await run(expenses.useUploadReceipt('g1'), image);
  expect(putImage).toHaveBeenCalledTimes(2);
  expect(putImage).toHaveBeenCalledWith('https://storage.invalid/put', image.uri, image.contentType);
  await read(expenses.useReceiptDownloadUrl('g1', 'receipts/g1/' + fileName));
  await run(expenses.usePreviewExpense('g1'), split);
  await run(expenses.useCreateExpense('g1'), expense);
  await run(expenses.useUpdateExpense('g1', 'e1'), { ...expense, version: 7 });
  await pages(expenses.useExpenseHistory('g1', 'e1'));
  await run(expenses.useDeleteExpense('g1', 'e1'), 7);
  await read(balances.useGroupBalances('g1'));
  await read(balances.useSummary());
  await run(balances.useSendReminder('g1'), 'm2');
  await read(settlements.usePaymentQr('g1', 'm2', 25000));
  await run(settlements.useCreateSettlement('g1'), 'payment-token-placeholder');
  await run(settlements.useUploadSettlementProof('g1'), image);
  expect(putImage).toHaveBeenCalledTimes(3);
  const uploads = requests.filter(({ route }) => route.path.endsWith(':upload-url'));
  expect(uploads).toHaveLength(3);
  for (const request of uploads) {
    expect(request.body).toEqual({ contentType: image.contentType, sizeBytes: image.sizeBytes });
  }
  await run(settlements.useCreateSettlement('g1'), { paymentToken: 'payment-token-placeholder', proofPath: 'proofs/g1/' + fileName });
  await read(settlements.useSettlementProofUrl('g1', 's1'));
  await run(settlements.useRecordSettlement('g1'), { fromMemberId: 'm1', toMemberId: 'm2', amount: 2000 });
  await pages(settlements.useSettlementHistory('g1'));
  const transitions = settlements.useSettlementTransitions('g1', 's1');
  await run(transitions.confirm);
  await run(transitions.reject, 'Chưa nhận được');
  await run(transitions.cancel);
  await run(useRegisterDevice(true));
  await unregisterThisDevice();
  await pages(notifications.useNotificationPages());
  await run(notifications.useMarkNotificationsRead(), { ids: ['n1'] });
  await run(notifications.useMarkNotificationsRead(), { all: true });
  await read(notifications.useNotificationPreferences());
  await run(notifications.useUpdateNotificationPreferences(), prefs);
  expect(client.getQueryData(['notificationPreferences', 'uid1'])).toMatchObject(prefs);
  await run(profile.useDeleteAccount());
  expect(signOut).toHaveBeenCalledOnce();
  expect(new Set(requests.map(({ route }) => route.operationId))).toEqual(new Set(ROUTES.map((r) => r.operationId)));
  for (const { route, headers, body, url } of requests) {
    expect(headers.get('Authorization')).toBe('Bearer first');
    if (route.body) expect(route.body.safeParse(body).success, route.operationId).toBe(true);
    else expect(body).toBeUndefined();
    if (route.query) expect(route.query.safeParse(Object.fromEntries(url.searchParams)).success, route.operationId).toBe(true);
    if (route.ifMatch) expect(headers.get('If-Match')).toBe('"7"');
    if (route.idempotencyKey) expect(headers.get('Idempotency-Key')).toMatch(/^[\da-f-]{36}$/);
    expect(body?.version).toBeUndefined();
    expect(body?.uri).toBeUndefined();
  }
});

it('giữ khóa chống trùng khi thử lại và đổi khóa khi sửa nội dung hoặc đã thành công', async () => {
  const add = groups.useAddGuest('g1');
  fetchMock.mockResolvedValueOnce(json({ code: 'INTERNAL' }, 500));
  await expect(run(add, { displayName: 'An' })).rejects.toMatchObject({ status: 500 });
  await run(add, { displayName: 'An' });
  await run(add, { displayName: 'An' });
  fetchMock.mockResolvedValueOnce(json({ code: 'INTERNAL' }, 500));
  await expect(run(add, { displayName: 'An' })).rejects.toMatchObject({ status: 500 });
  await run(add, { displayName: 'Bình' });
  const keys = fetchMock.mock.calls.map(([r]) => r.headers.get('Idempotency-Key'));
  expect(keys[0]).toBe(keys[1]);
  expect(keys[1]).not.toBe(keys[2]);
  expect(keys[3]).not.toBe(keys[4]);
});

it('401 chỉ thử lại một lần với token mới và giữ nguyên dữ liệu', async () => {
  fetchMock.mockResolvedValueOnce(json({ code: 'UNAUTHENTICATED' }, 401));
  await run(groups.useUpdateGroup('g1'), { version: 7, name: 'Tên mới' });
  expect(getIdToken.mock.calls).toEqual([[false], [true]]);
  expect(requests[0].headers.get('Authorization')).toBe('Bearer fresh');
  expect(requests[0].body).toEqual({ name: 'Tên mới' });
  expect(requests[0].headers.get('If-Match')).toBe('"7"');
});

it('trả đúng lỗi khi phiên bản nhóm bị thay đổi', async () => {
  fetchMock.mockResolvedValueOnce(json({ code: 'VERSION_MISMATCH' }, 412));
  await expect(run(groups.useUpdateMember('g1', 'm2'), { version: 3, displayName: 'An' }))
    .rejects.toMatchObject({ status: 412, code: 'VERSION_MISMATCH' });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('không gửi lại lệnh của tài khoản cũ sau khi đổi phiên', async () => {
  fetchMock.mockImplementationOnce(async () => {
    auth.currentUser = { uid: 'uid2', getIdToken };
    return json({ code: 'UNAUTHENTICATED' }, 401);
  });
  await expect(run(groups.useArchiveGroup('g1'))).rejects.toMatchObject({ status: 401 });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(getIdToken).toHaveBeenCalledExactlyOnceWith(false);
});

it('không đăng xuất khi xóa tài khoản thất bại', async () => {
  fetchMock.mockResolvedValueOnce(json({ code: 'INVALID_STATE' }, 409));
  await expect(run(profile.useDeleteAccount())).rejects.toMatchObject({ status: 409, code: 'INVALID_STATE' });
  expect(signOut).not.toHaveBeenCalled();
});

it('không gửi request trong bản demo, kể cả khi có lệnh ghi ngoài ý muốn', async () => {
  demo = { summary: { groups: [] } };
  expect(profile.useAvatarUrl('avatars/uid1/a.jpg').enabled).toBe(false);
  auth.currentUser = null;
  for (const opts of [balances.useSummary(), balances.useGroupBalances('g1'), groups.useGroupDetails('g1'),
    expenses.useExpenseHistory('g1', 'e1'), settlements.useSettlementHistory('g1'),
    notifications.useNotificationPages(), profile.useProfile()]) expect(opts.enabled).toBe(false);
  await expect(run(notifications.useMarkNotificationsRead(), { all: true }))
    .rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('giới hạn tên tệp hóa đơn đúng nhóm và phân trang bằng cursor trả về', async () => {
  expect(expenses.receiptFileName('g1', 'receipts/g1/' + fileName)).toBe(fileName);
  expect(expenses.receiptFileName('g1', 'receipts/g2/' + fileName)).toBeUndefined();
  expect(expenses.receiptFileName('g1', 'receipts/g1/../' + fileName)).toBeUndefined();
  const opts = expenses.useExpenseHistory('g1', 'e1');
  fetchMock.mockResolvedValueOnce(json({ items: [], nextCursor: 'opaque+1' }));
  const result = await pages({ ...opts, pages: 2 });
  expect(result.pages).toHaveLength(2);
  expect(requests[0].url.searchParams.get('cursor')).toBe('opaque+1');
  expect(requests[0].url.searchParams.get('limit')).toBe('20');
});
