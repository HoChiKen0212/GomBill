import { beforeEach, expect, it, vi } from 'vitest';
import { Alert, Share } from 'react-native';
import { router } from 'expo-router';
import { ApiError } from '@/shared/lib/errors';
import { BalancesTab } from '@/features/balances/components/BalancesTab';
import { PaymentQrScreen } from '@/features/settlements/screens/PaymentQrScreen';
import Cash from '../app/groups/[groupId]/record-payment';
import Settlement from '../app/groups/[groupId]/settlements/[settlementId]';

let params, view, transfer, settlement, qr, upload, state, cursor, updating, allSettled;
const save = vi.fn(), create = vi.fn(), proofUrl = vi.fn(), claim = vi.fn();
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => params,
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
}));
vi.mock('react-native', () => ({
  View: 'View', ScrollView: 'ScrollView', Text: 'Text', Image: 'Image', StyleSheet: { create: s => s },
  Alert: { alert: vi.fn() }, Share: { share: vi.fn(async () => ({})) },
}));
vi.mock('react', async original => ({
  ...await original(),
  useEffect: fn => fn(),
  useState(initial) {
    const i = cursor++;
    if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
    return [state[i], value => { state[i] = value; }];
  },
}));
vi.mock('@/shared/ui/Kit', () => ({ Field: 'Field', Row: 'Row', ui: {} }));
vi.mock('@/shared/ui/Screen', () => ({ Screen: 'Screen' }));
vi.mock('@/shared/ui/States', () => ({ ErrorState: 'Error', LoadingState: 'Loading', EmptyState: 'Empty' }));
vi.mock('@/shared/ui/Motion', () => ({ Tap: 'Tap' }));
vi.mock('@/shared/ui/ImageField', () => ({ ImageField: 'ImageField' }));
vi.mock('@/shared/ui/SavingButton', () => ({ SavingButton: 'Button' }));
vi.mock('@/features/groups/realtime/useGroup', () => ({ useGroup: () => ({ view }) }));
vi.mock('@/features/groups/api/useGroupCommands', () => ({ useCreateClaimLink: () => ({ mutate: claim }) }));
vi.mock('@/features/balances/api/useBalanceCommands', () => ({ useSendReminder: () => ({}) }));
vi.mock('@/features/balances/realtime/useBalances', () => ({
  useBalances: () => ({ updating, view: { allSettled, myNet: 25000, myProvisional: 25000, toPay: [], toReceive: [transfer],
    awaitingMyConfirmation: [], myPendingPayments: [] } }),
}));
vi.mock('@/features/settlements/components/SettlementHistory', () => ({ SettlementHistory: 'History' }));
vi.mock('@/features/settlements/realtime/useSettlement', () => ({ useSettlement: () => ({ data: settlement }) }));
vi.mock('@/features/settlements/api/useSettlementCommands', () => ({
  useRecordSettlement: () => ({ mutate: save }),
  usePaymentQr: () => qr,
  useCreateSettlement: () => ({ mutate: create, reset: vi.fn() }),
  useUploadSettlementProof: () => upload,
  useSettlementProofUrl: (...args) => proofUrl(...args),
  useSettlementTransitions: () => ({ confirm: {}, reject: {}, cancel: {} }),
}));

function render(Screen) {
  cursor = 0;
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node?.props) return [];
    if (typeof node.type === 'function') return visit(node.type(node.props));
    return [{ type: node.type, ...node.props }, ...visit(node.props.children)];
  }
  return visit(Screen({ groupId: 'g1', view }));
}
const confirm = () => Alert.alert.mock.lastCall[2].at(-1).onPress();
const submit = screen => {
  const button = render(screen).find(n => n.type === 'Button');
  expect(button.disabled || button.saving).toBeFalsy();
  button.onPress();
  confirm();
};

beforeEach(() => {
  vi.clearAllMocks();
  updating = false;
  allSettled = false;
  state = [];
  params = { groupId: 'g1' };
  transfer = { from: 'guest', to: 'me', amount: 25000 };
  const members = {
    guest: { displayName: 'Bình', status: 'GUEST' },
    me: { displayName: 'An', status: 'ACTIVE' },
    other: { displayName: 'Chi', status: 'ACTIVE' },
  };
  view = {
    group: { id: 'g1', members }, myMemberId: 'me', isAdmin: false, readOnly: false,
    memberName: id => members[id].displayName,
    activeMembers: Object.entries(members).map(([memberId, member]) => ({ memberId, ...member })),
  };
  settlement = { fromMemberId: 'other', toMemberId: 'me', method: 'VIETQR', amount: 25000,
    status: 'PENDING', proofPath: 'proofs/g1/example.jpg' };
  qr = { data: { paymentToken: 'token', amount: 25000 } };
  upload = { mutate: vi.fn(), reset: vi.fn() };
  proofUrl.mockReturnValue({ data: { downloadUrl: 'https://example.invalid/proof' } });
});

it('hiện trạng thái đang cập nhật và không báo hết nợ khi chưa tính xong', () => {
  const notice = n => n.children === 'Đang cập nhật số dư…';
  updating = true;
  expect(render(BalancesTab).some(notice)).toBe(true);
  allSettled = true;
  const pending = render(BalancesTab);
  expect(pending.some(notice)).toBe(true);
  expect(pending.some(n => n.type === 'Empty')).toBe(false);
  updating = false;
  expect(render(BalancesTab).some(notice)).toBe(false);
  expect(render(BalancesTab).some(n => n.message === 'Mọi người đã hết nợ 🎉')).toBe(true);
});

it('khách trả tiền: điền đúng cả ba thông tin, chỉ lưu sau khi xác nhận', () => {
  const rows = render(BalancesTab);
  expect(rows.some(n => n.children === 'Nhắc nợ' || n.children === 'Mời nhận hồ sơ')).toBe(false);
  rows.find(n => n.accessibilityLabel === 'Đã nhận tiền từ Bình').onPress();
  expect(save).not.toHaveBeenCalled();
  const route = router.push.mock.lastCall[0];
  expect(route.pathname).toBe('/groups/[groupId]/record-payment');
  params = route.params;
  submit(Cash);
  const [body, callbacks] = save.mock.lastCall;
  expect(body).toEqual({ fromMemberId: 'guest', toMemberId: 'me', amount: 25000 });
  callbacks.onSuccess({ status: 'CONFIRMED' });
  expect(Alert.alert.mock.lastCall[0]).toBe('Đã ghi nhận');
  confirm();
  expect(router.back).toHaveBeenCalledOnce();
});

it('chỉ admin được mời khách, nhóm chỉ đọc không có nút ghi nhận hay mời', () => {
  view.isAdmin = true;
  const rows = render(BalancesTab);
  expect(rows.some(n => n.children === 'Mời nhận hồ sơ')).toBe(true);
  rows.find(n => n.accessibilityLabel === 'Mời Bình nhận hồ sơ').onPress();
  claim.mock.lastCall[1].onSuccess({ claimLink: 'https://example.invalid/claim' });
  expect(Share.share).toHaveBeenCalledWith({ message: 'https://example.invalid/claim' });
  view.readOnly = true;
  expect(render(BalancesTab).some(n => n.type === 'Tap')).toBe(false);
});

it('thành viên đã có tài khoản vẫn nhận được nhắc nợ', () => {
  transfer.from = 'other';
  const rows = render(BalancesTab);
  expect(rows.some(n => n.children === 'Nhắc nợ')).toBe(true);
  expect(rows.some(n => n.children === 'Đã nhận')).toBe(false);
});

it('QR thiếu ngân hàng: người trả mặc định là mình và kết quả PENDING nêu tên người nhận', () => {
  params = { groupId: 'g1', toMemberId: 'other', amount: '25000' };
  qr = { error: new ApiError(422, 'PAYEE_NO_BANK_ACCOUNT', {}, null, null) };
  render(PaymentQrScreen);
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/groups/[groupId]/record-payment', params });
  state = [];
  params = router.replace.mock.lastCall[0].params;
  submit(Cash);
  expect(save.mock.lastCall[0]).toEqual({ fromMemberId: 'me', toMemberId: 'other', amount: 25000 });
  save.mock.lastCall[1].onSuccess({ status: 'PENDING' });
  expect(Alert.alert.mock.lastCall[1]).toContain('Chờ Chi xác nhận');
});

it.each([
  ['guest', 'other', '25000'],
  ['me', 'missing', '25000'],
  ['me', 'me', '25000'],
  ['me', 'other', '-25000'],
])('không cho lưu sai người hoặc số tiền (%s, %s, %s)', (fromMemberId, toMemberId, amount) => {
  Object.assign(params, { fromMemberId, toMemberId, amount });
  expect(render(Cash).find(n => n.type === 'Button').disabled).toBe(true);
});

it('QR không có ảnh vẫn gửi chuỗi token', () => {
  submit(PaymentQrScreen);
  expect(upload.mutate).not.toHaveBeenCalled();
  expect(create.mock.lastCall[0]).toBe('token');
});

it('khi ảnh lỗi, người dùng có thể gỡ ảnh và gửi lại không kèm ảnh', () => {
  const field = () => render(PaymentQrScreen).find(n => n.type === 'ImageField');
  field().onChange({ uri: 'file:///proof.jpg' });
  submit(PaymentQrScreen);
  upload.error = new Error('Upload failed');
  expect(create).not.toHaveBeenCalled();
  field().onChange(null);
  submit(PaymentQrScreen);
  expect(upload.mutate).toHaveBeenCalledOnce();
  expect(create.mock.lastCall[0]).toBe('token');
});

it('QR có ảnh phải chờ tải xong trước khi gửi, thử lại dùng đúng ảnh đã tải', () => {
  const image = { uri: 'file:///proof.jpg', contentType: 'image/jpeg', sizeBytes: 500 };
  render(PaymentQrScreen).find(n => n.type === 'ImageField').onChange(image);
  submit(PaymentQrScreen);
  expect(upload.mutate.mock.lastCall[0]).toBe(image);
  expect(create).not.toHaveBeenCalled();
  const proofPath = settlement.proofPath;
  upload.mutate.mock.lastCall[1].onSuccess(proofPath);
  expect(create.mock.lastCall[0]).toEqual({ paymentToken: 'token', proofPath });
  Object.assign(upload, { isSuccess: true, data: proofPath, variables: image });
  submit(PaymentQrScreen);
  expect(upload.mutate).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledTimes(2);
});

it.each([
  ['me', false, true, true],
  ['other', false, true, true],
  ['admin', true, true, true],
  ['third', false, true, false],
  ['me', false, false, false],
])('quyền xem ảnh của %s (admin=%s, có ảnh=%s)', (id, admin, hasProof, allowed) => {
  params.settlementId = 's1';
  view.myMemberId = id;
  view.isAdmin = admin;
  if (!hasProof) settlement.proofPath = null;
  const nodes = render(Settlement);
  const image = nodes.findIndex(n => n.type === 'Image');
  expect(image >= 0).toBe(allowed);
  if (allowed) expect(proofUrl).toHaveBeenCalledWith('g1', 's1');
  else expect(proofUrl).not.toHaveBeenCalled();
  if (id === 'me' && hasProof) expect(image).toBeLessThan(nodes.findIndex(n => n.title === 'Đã nhận tiền'));
});
