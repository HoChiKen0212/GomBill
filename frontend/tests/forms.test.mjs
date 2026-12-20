import { beforeEach, expect, it, vi } from 'vitest';
import { router } from 'expo-router';
import { AddExpenseScreen } from '@/features/expenses/screens/AddExpenseScreen';
import Bank from '../app/settings/bank';
import Notifications from '../app/settings/notifications';

let state, cursor, auth, groups, saveBank, removeBank, createExpense;
const create = vi.fn(), update = vi.fn(), save = vi.fn();
const prefs = {
  autoReminder: { default: true, byGroup: { a: false, archived: true } },
  quietHours: { start: '22:00', end: '07:00' },
};

vi.mock('react', async original => ({
  ...await original(),
  useMemo: fn => fn(),
  useState(initial) {
    const i = cursor++;
    if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
    return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
  },
}));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Switch: 'Switch',
  StyleSheet: { create: s => s }, Keyboard: { dismiss: vi.fn() },
}));
vi.mock('expo-router', () => ({ router: { back: vi.fn() }, useLocalSearchParams: () => ({ groupId: 'a' }) }));
vi.mock('@/shared/ui/Kit', () => ({ Field: 'Field', Row: 'Row', ui: {} }));
vi.mock('@/shared/ui/Screen', () => ({ Screen: 'Screen' }));
vi.mock('@/shared/ui/States', () => ({ ErrorState: 'Error', LoadingState: 'Loading' }));
vi.mock('@/shared/ui/Motion', () => ({ Tap: 'Tap' }));
vi.mock('@/shared/ui/ImageField', () => ({ ImageField: 'ImageField' }));
vi.mock('@/shared/ui/Glyph', () => ({ Glyph: 'Glyph' }));
vi.mock('@/shared/ui/MoneyText', () => ({ MoneyText: 'MoneyText' }));
vi.mock('@/shared/ui/SavingButton', () => ({ SavingButton: 'Button' }));
vi.mock('@/shared/ui/RequestError', () => ({ RequestError: 'RequestError' }));
vi.mock('@/shared/ui/confirmAction', () => ({ confirmAction: vi.fn() }));
vi.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('@/features/groups/realtime/useMyGroups', () => ({ useMyGroups: () => groups }));
vi.mock('@/features/groups/realtime/useGroup', () => ({
  useGroup: () => ({ view: { myMemberId: 'me', activeMembers: [{ memberId: 'me' }, { memberId: 'other' }] } }),
}));
vi.mock('@/features/expenses/api/useExpenseCommands', () => ({
  useCreateExpense: () => createExpense, useUpdateExpense: () => ({ mutate: update }),
  usePreviewExpense: () => ({}), useUploadReceipt: () => ({}),
}));
vi.mock('@/features/profile/realtime/useMe', () => ({ useMe: () => ({ loading: !auth.state.bootstrapped }) }));
vi.mock('@/features/profile/api/usePaymentAccount', () => ({
  useBanks: () => ({ data: { items: [{ bin: '970000', shortName: 'Bank', name: 'Ngân hàng' }] } }),
  usePutPaymentAccount: () => saveBank, useDeletePaymentAccount: () => removeBank,
}));
vi.mock('@/features/notifications/api/useNotificationCommands', () => ({
  useNotificationPreferences: () => ({ data: prefs }), useUpdateNotificationPreferences: () => ({ mutate: save }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  state = [];
  saveBank = { mutate: save, submittedAt: 0 };
  removeBank = { submittedAt: 0 };
  createExpense = { mutate: create };
  auth = {
    state: { status: 'signed-in', bootstrapped: true },
    needsBankSetup: false,
    finishBankSetup: vi.fn(),
    bootstrapError: undefined,
    retryBootstrap: vi.fn(),
  };
  groups = { data: [
    { id: 'a', name: 'Nhà', status: 'ACTIVE' }, { id: 'b', name: 'Lớp', status: 'ACTIVE' },
    { id: 'archived', name: 'Cũ', status: 'ARCHIVED' },
  ] };
});

function form(Screen, props = {}) {
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node?.props) return [];
    if (typeof node.type === 'function') return visit(node.type(node.props));
    return [node.props, ...visit(node.props.children)];
  }
  return label => {
    cursor = 0;
    return visit(Screen(props)).find(n => [n.label, n.title, n.accessibilityLabel].includes(label));
  };
}

it('tạo khoản chi kiểm tra độ dài tên và ghi chú trước khi gửi', () => {
  const get = form(AddExpenseScreen);
  expect(get('Tên khoản chi').maxLength).toBe(100);
  expect(get('Ghi chú').maxLength).toBe(500);
  get('Tổng tiền').onChangeText('50000');
  get('Tên khoản chi').onChangeText('a'.repeat(101));
  expect(get('Lưu').disabled).toBe(true);
  get('Tên khoản chi').onChangeText('a'.repeat(100));
  get('Ghi chú').onChangeText('b'.repeat(501));
  expect(get('Lưu').disabled).toBe(true);
  get('Ghi chú').onChangeText('b'.repeat(500));
  expect(get('Lưu').disabled).toBe(false);
  get('Lưu').onPress();
  expect(create.mock.lastCall[0]).toMatchObject({ note: 'b'.repeat(500), title: 'a'.repeat(100) });
});

it('sửa ghi chú giữ nguyên ngày chi và ảnh, chọn được ngày 29/2 theo giờ Việt Nam', () => {
  const date = '2024-02-29T17:30:00.000Z';
  const initial = { id: 'e', version: 3, totalAmount: 50000, title: 'Ăn tối', note: 'Ghi chú cũ',
    expenseDate: { toDate: () => new Date(date) }, receiptPath: 'receipts/1.jpg' };
  const get = form(AddExpenseScreen, { initial });
  expect(get('Ghi chú').value).toBe(initial.note);
  get('Ghi chú').onChangeText('  ');
  get('Lưu').onPress();
  expect(update.mock.lastCall[0]).toMatchObject({ expenseDate: date, note: null, version: 3, receiptPath: initial.receiptPath });
  get('Ngày chi 01/03/2024').onPress();
  get('Tháng trước').onPress();
  expect(get('30/2/2024')).toBeUndefined();
  get('29/2/2024').onPress();
  get('Lưu').onPress();
  expect(update.mock.lastCall[0].expenseDate).toBe('2024-02-28T17:30:00.000Z');
});

it.each([false, true])('số tài khoản giữ chữ và số 0 đầu, chuyển đúng màn sau lưu (đăng ký=%s)', setup => {
  auth.needsBankSetup = setup;
  const get = form(Bank);
  get('Chọn ngân hàng').onPress();
  get('Bank').onPress();
  get('Tên chủ tài khoản').onChangeText(' AN ');
  for (const invalid of ['123', 'A-12', '01 23', 'Đ123', '1'.repeat(31)]) {
    get('Số tài khoản').onChangeText(invalid);
    expect(get('Lưu tài khoản').disabled).toBe(true);
    get('Lưu tài khoản').onPress();
  }
  expect(save).not.toHaveBeenCalled();
  get('Số tài khoản').onChangeText('1'.repeat(30));
  expect(get('Lưu tài khoản').disabled).toBeFalsy();
  get('Số tài khoản').onChangeText('00aB');
  get('Lưu tài khoản').onPress();
  expect(save.mock.lastCall[0]).toEqual({ bankBin: '970000', accountName: 'AN', accountNumber: '00aB' });
  save.mock.lastCall[1].onSuccess();
  expect(auth.finishBankSetup).toHaveBeenCalledTimes(setup ? 1 : 0);
  expect(router.back).toHaveBeenCalledTimes(setup ? 0 : 1);
  expect(!!get('Để sau')).toBe(setup);
});

it('có thể bỏ qua ngân hàng trong lúc khởi tạo hồ sơ', () => {
  auth.needsBankSetup = true;
  auth.state.bootstrapped = false;
  const get = form(Bank);
  get('Để sau').onPress();
  expect(auth.finishBankSetup).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

it('đặt riêng và trả về mặc định theo nhóm, giữ nguyên nhóm lưu trữ', () => {
  const get = form(Notifications);
  expect(get('Nhắc nợ cho Cũ')).toBeUndefined();
  expect(get('Nhắc nợ cho Nhà').value).toBe(false);
  expect(get('Nhắc nợ cho Lớp').value).toBe(true);
  get('Nhắc nợ mặc định').onValueChange(false);
  expect(get('Nhắc nợ cho Lớp').value).toBe(false);
  get('Nhắc nợ cho Lớp').onValueChange(true);
  get('Dùng mặc định cho Nhà').onPress();
  get('Lưu thay đổi').onPress();
  expect(save.mock.lastCall[0]).toEqual({
    autoReminder: { default: false, byGroup: { b: true, archived: true } }, quietHours: prefs.quietHours,
  });
  expect(prefs.autoReminder.byGroup).toEqual({ a: false, archived: true });
});

it('giữ các tùy chọn đã lưu nếu danh sách nhóm lỗi', () => {
  groups = { error: new Error('Offline') };
  form(Notifications)('Lưu thay đổi').onPress();
  expect(save.mock.lastCall[0]).toEqual(prefs);
});

it('hiện lỗi khởi tạo hồ sơ kèm nút Thử lại và vẫn cho Để sau', () => {
  auth.needsBankSetup = true;
  auth.state.bootstrapped = false;
  auth.bootstrapError = new Error('Server down');
  const get = form(Bank);
  expect(get('Lưu tài khoản').disabled).toBe(true);
  get('Thử lại').onPress();
  expect(auth.retryBootstrap).toHaveBeenCalledOnce();
  get('Để sau').onPress();
  expect(auth.finishBankSetup).toHaveBeenCalledOnce();
});

it('không giữ lỗi lưu ngân hàng cũ khi chuyển sang thao tác gỡ tài khoản', () => {
  const errSave = new Error('save failed');
  const errRemove = new Error('remove failed');
  saveBank = { mutate: save, submittedAt: 100, error: errSave };
  removeBank = { submittedAt: 200, error: errRemove };
  cursor = 0;
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node?.props) return [];
    if (typeof node.type === 'function') return visit(node.type(node.props));
    return [{ type: node.type, ...node.props }, ...visit(node.props.children)];
  }
  const alerts = visit(Bank()).filter(n => n.type === 'RequestError');
  expect(alerts.at(-1).error).toBe(errRemove);
});

it('AddExpenseScreen hiển thị RequestError cho cả lỗi ngoài ApiError', () => {
  const err = new Error('unexpected');
  createExpense = { mutate: create, error: err };
  cursor = 0;
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node?.props) return [];
    if (typeof node.type === 'function') return visit(node.type(node.props));
    return [{ type: node.type, ...node.props }, ...visit(node.props.children)];
  }
  const errors = visit(AddExpenseScreen({})).filter(n => n.type === 'RequestError');
  expect(errors.some(n => n.error === err)).toBe(true);
});
