import { beforeEach, expect, it, vi } from 'vitest';
import { Alert, Share } from 'react-native';
import { router } from 'expo-router';
import { ApiError } from '@/shared/lib/errors';
import { BalancesTab } from '@/features/balances/components/BalancesTab';
import { PaymentQrScreen } from '@/features/settlements/screens/PaymentQrScreen';
import Cash from '../app/groups/[groupId]/record-payment';
import Settlement from '../app/groups/[groupId]/settlements/[settlementId]';

let params, view, transfer, settlement, qr, upload, state, cursor, updating, allSettled, demo, remind, transitions;
let awaitingMyConfirmation;
const save = vi.fn(), create = vi.fn(), proofUrl = vi.fn(), claim = vi.fn();
const reject = vi.fn();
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
vi.mock('@/features/auth/AuthProvider', () => ({ useDemo: () => demo }));
vi.mock('@/features/groups/realtime/useGroup', () => ({ useGroup: () => ({ view }) }));
vi.mock('@/features/groups/api/useGroupCommands', () => ({ useCreateClaimLink: () => ({ mutate: claim }) }));
vi.mock('@/features/balances/api/useBalanceCommands', () => ({ useSendReminder: () => remind }));
vi.mock('@/features/balances/realtime/useBalances', () => ({
  useBalances: () => ({ updating, view: { allSettled, myNet: 25000, myProvisional: 25000, toPay: [], toReceive: [transfer],
    awaitingMyConfirmation, myPendingPayments: [] } }),
}));
vi.mock('@/features/settlements/components/SettlementHistory', () => ({ SettlementHistory: 'History' }));
vi.mock('@/features/settlements/realtime/useSettlement', () => ({ useSettlement: () => ({ data: settlement }) }));
vi.mock('@/features/settlements/api/useSettlementCommands', () => ({
  useRecordSettlement: () => ({ mutate: save }),
  usePaymentQr: () => qr,
  useCreateSettlement: () => ({ mutate: create, reset: vi.fn() }),
  useUploadSettlementProof: () => upload,
  useSettlementProofUrl: (...args) => proofUrl(...args),
  useSettlementTransitions: () => transitions,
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
  demo = undefined;
  remind = {};
  transitions = { confirm: { submittedAt: 0 }, reject: { mutate: reject, submittedAt: 0 }, cancel: { submittedAt: 0 } };
  updating = false;
  allSettled = false;
  awaitingMyConfirmation = [];
  state = [];
  params = { groupId: 'g1' };
  transfer = { from: 'guest', to: 'me', amount: 25000 };
  const members = {
    guest: { displayName: 'Bình', status: 'GUEST' },
    me: { displayName: 'An', status: 'ACTIVE' },
    other: { displayName: 'Chi', status: 'ACTIVE' },
  };
  view = {
    group: { id: 'g1', members }, myMemberId: 'me', isAdmin: false, isArchived: false, readOnly: false,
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

it('ghi chú tiền mặt tối đa 200 ký tự', () => {
  params = { groupId: 'g1', toMemberId: 'other', amount: '25000' };
  const field = render(Cash).find(n => n.label === 'Ghi chú');
  expect(field.maxLength).toBe(200);
  field.onChangeText('a'.repeat(201));
  expect(render(Cash).find(n => n.type === 'Button').disabled).toBe(true);
  field.onChangeText('a'.repeat(200));
  submit(Cash);
  expect(save.mock.lastCall[0].note).toBe('a'.repeat(200));
});

it('báo chưa nhận cần lý do từ 1 đến 200 ký tự sau khi bỏ khoảng trắng', () => {
  const field = render(Settlement).find(n => n.label === 'Lý do nếu chưa nhận');
  expect(field.maxLength).toBe(200);
  for (const text of ['   ', 'x'.repeat(201), ' x ', 'x'.repeat(200)]) {
    field.onChangeText(text);
    const button = render(Settlement).find(n => n.title === 'Báo chưa nhận');
    expect(button.disabled).toBe(!text.trim() || text.length > 200);
    button.onPress();
  }
  expect(reject.mock.calls.map(([reason]) => reason)).toEqual(['x', 'x'.repeat(200)]);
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

it('Công nợ nhóm lưu trữ cho người nhận mở xác nhận, bản demo chỉ cho xem chi tiết', () => {
  view.isArchived = true;
  view.readOnly = true;
  awaitingMyConfirmation = [{ settlementId: 's1', from: 'other', to: 'me', amount: 25000 }];
  const rows = render(BalancesTab);
  expect(rows.some(n => n.children === 'Xác nhận')).toBe(true);
  expect(rows.some(n => n.children === 'Ghi nhận tiền mặt')).toBe(false);
  rows.find(n => n.type === 'Tap').onPress();
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/groups/[groupId]/settlements/[settlementId]',
    params: { groupId: 'g1', settlementId: 's1' },
  });
  demo = { me: { uid: 'preview' } };
  const preview = render(BalancesTab);
  expect(preview.some(n => n.children === 'Chi tiết')).toBe(true);
  expect(preview.some(n => n.children === 'Xác nhận')).toBe(false);
});

it('nhóm lưu trữ vẫn cho hoàn tất giao dịch PENDING đúng quyền BR-13, chế độ demo giữ chỉ xem', () => {
  view.isArchived = true;
  view.readOnly = true;
  const payeeNodes = render(Settlement);
  expect(payeeNodes.some(n => n.title === 'Đã nhận tiền')).toBe(true);
  expect(payeeNodes.some(n => n.title === 'Báo chưa nhận')).toBe(true);
  expect(payeeNodes.some(n => n.title === 'Hủy yêu cầu')).toBe(false);

  view.myMemberId = 'other';
  const payerNodes = render(Settlement);
  expect(payerNodes.some(n => n.title === 'Hủy yêu cầu')).toBe(true);
  expect(payerNodes.some(n => n.title === 'Đã nhận tiền')).toBe(false);

  view.myMemberId = 'admin';
  view.isAdmin = true;
  const thirdPartyNodes = render(Settlement);
  expect(thirdPartyNodes.some(n => ['Đã nhận tiền', 'Báo chưa nhận', 'Hủy yêu cầu'].includes(n.title))).toBe(false);

  view.myMemberId = 'me';
  demo = { me: { uid: 'preview' } };
  const demoNodes = render(Settlement);
  expect(demoNodes.some(n => ['Đã nhận tiền', 'Báo chưa nhận', 'Hủy yêu cầu'].includes(n.title))).toBe(false);
});

it('ẩn lỗi ảnh cũ khi đang tải lại và chỉ hiện lỗi thao tác gần nhất', () => {
  proofUrl.mockReturnValue({ isFetching: true, error: new Error('timeout') });
  let nodes = render(Settlement);
  expect(nodes.some(n => n.children === 'Không tải được ảnh chuyển khoản.')).toBe(false);

  proofUrl.mockReturnValue({ isFetching: false, error: new Error('timeout') });
  nodes = render(Settlement);
  expect(nodes.some(n => n.children === 'Không tải được ảnh chuyển khoản.')).toBe(true);

  transitions = {
    confirm: { submittedAt: 200, error: null },
    reject: { mutate: reject, submittedAt: 100, error: new ApiError(409, 'INVALID_STATE', {}, null, null) },
    cancel: { submittedAt: 0, error: null },
  };
  nodes = render(Settlement);
  expect(nodes.some(n => n.accessibilityRole === 'alert' && n.children !== 'Không tải được ảnh chuyển khoản.')).toBe(false);
});

it('BalancesTab hiển thị lỗi nhắc nợ cả khi lỗi ngoài ApiError', () => {
  transfer.from = 'other';
  remind = { error: new Error('boom') };
  const nodes = render(BalancesTab);
  expect(nodes.some(n => n.children === 'Không gửi được nhắc nợ. Vui lòng thử lại.')).toBe(true);
});
