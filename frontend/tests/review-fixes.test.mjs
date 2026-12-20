import { beforeEach, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '@gombill/contracts';

let states, refs, effects, stateCursor, refCursor, contextValue;
let pendingAnimations, panConfigs, lastNotifResponse, notifListeners;
let myGroups, memberMutations, groupParams, groupView, pagerScrollTo, createGroupState;

const { navigate, push, replace, back, clearLastNotificationResponse, removeSub } = vi.hoisted(() => {
  globalThis.__DEV__ = true;
  return {
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    clearLastNotificationResponse: vi.fn(),
    removeSub: vi.fn(),
  };
});

vi.mock('react', async (original) => ({
  ...await original(),
  createContext: (fallback) => ({
    Provider: ({ value, children }) => {
      contextValue = value;
      return children;
    },
    _default: fallback,
  }),
  useContext: (ctx) => (contextValue !== undefined ? contextValue : ctx?._default),
  useState(initial) {
    const i = stateCursor++;
    if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
    return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
  },
  useRef(initial) {
    const i = refCursor++;
    if (!(i in refs)) refs[i] = { current: initial };
    return refs[i];
  },
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useEffect: (fn) => { effects.push(fn); },
}));

vi.mock('react-native', () => {
  class AnimatedValue {
    constructor(v) { this.value = v; }
    setValue(v) { this.value = v; }
    interpolate() { return this.value; }
  }
  return {
    Animated: {
      Value: AnimatedValue,
      View: 'AnimatedView',
      ScrollView: 'AnimatedScrollView',
      event: () => vi.fn(),
      timing: (val, config) => ({
        start: (cb) => {
          pendingAnimations.push({
            toValue: config.toValue,
            finish: (finished = true) => {
              if (finished) val.setValue(config.toValue);
              cb?.({ finished });
            },
          });
        },
      }),
    },
    Easing: { out: (f) => f, cubic: (x) => x },
    Keyboard: { dismiss: vi.fn() },
    Modal: 'Modal',
    PanResponder: {
      create: (config) => {
        panConfigs.push(config);
        return { panHandlers: { __pan: config } };
      },
    },
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    Share: { share: vi.fn(async () => ({})) },
    StyleSheet: { create: (s) => s, absoluteFill: {}, hairlineWidth: 1 },
    Text: 'Text',
    View: 'View',
    useWindowDimensions: () => ({ width: 400, height: 800 }),
  };
});

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G',
  LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop',
}));
vi.mock('expo-router', () => ({
  router: { navigate, push, replace, back, canGoBack: () => true },
  Stack: { Screen: 'StackScreen' },
  usePathname: () => '/',
  useLocalSearchParams: () => groupParams,
}));
vi.mock('expo-notifications', () => ({
  getLastNotificationResponse: () => lastNotifResponse,
  clearLastNotificationResponse: (...args) => clearLastNotificationResponse(...args),
  addNotificationResponseReceivedListener: (fn) => {
    notifListeners.push(fn);
    return { remove: removeSub };
  },
}));
vi.mock('@/features/auth/AuthProvider', () => ({ useDemo: () => undefined }));
vi.mock('@/features/auth/useConfirmSignOut', () => ({ useConfirmSignOut: () => vi.fn() }));
vi.mock('@/features/groups/realtime/useMyGroups', () => ({ useMyGroups: () => myGroups }));
vi.mock('@/features/groups/realtime/useGroup', () => ({ useGroup: () => ({ view: groupView, loading: false }) }));
vi.mock('@/features/groups/api/useGroupCommands', () => ({
  useCreateGroup: () => createGroupState,
  useCreateClaimLink: () => memberMutations.claim,
  useRemoveMember: () => memberMutations.remove,
  useUpdateMember: () => memberMutations.update,
}));
vi.mock('@/features/groups/components/GroupActions', () => ({ GroupActions: 'GroupActions' }));
vi.mock('@/features/balances/components/BalancesTab', () => ({ BalancesTab: 'BalancesTab' }));
vi.mock('@/features/expenses/components/ExpensesTab', () => ({ ExpensesTab: 'ExpensesTab' }));
vi.mock('@/features/profile/api/useProfileCommands', () => ({ useAvatarUrl: () => ({ data: undefined }) }));
vi.mock('@/features/profile/realtime/useMe', () => ({ useMe: () => ({ data: { fullName: 'An Nguyễn', email: 'an@example.com' } }) }));
vi.mock('@/shared/ui/Artwork', () => ({ GroupArt: 'GroupArt', Wash: 'Wash' }));
vi.mock('@/shared/ui/Glyph', () => ({ Glyph: 'Glyph' }));
vi.mock('@/shared/ui/Kit', () => ({ Brand: 'Brand', Field: 'Field', Row: 'Row', ui: {} }));
vi.mock('@/shared/ui/Motion', () => ({ Reveal: 'Reveal', Tap: 'Tap', useReducedMotion: () => false }));
vi.mock('@/shared/ui/SavingButton', () => ({ SavingButton: 'Button' }));
vi.mock('@/shared/ui/Screen', () => ({ Screen: 'Screen' }));
vi.mock('@/shared/ui/States', () => ({ ErrorState: 'Error', LoadingState: 'Loading' }));
vi.mock('@/shared/ui/confirmAction', () => ({ confirmAction: (_, __, ___, onConfirm) => onConfirm() }));

import { ApiError, latestMutationError } from '@/shared/lib/errors';
import { RequestError } from '@/shared/ui/RequestError';
import { Sidebar, MenuButton } from '@/features/navigation/Sidebar';
import { MemberActions } from '@/features/groups/components/MemberActions';
import { createLocalDemo } from '@/features/auth/localDemo';
import { routeForNotification } from '@/features/notifications/lib/route';
import { useNotificationNavigation } from '@/features/notifications/lib/useNotificationNavigation';
import { GroupDetailScreen } from '@/features/groups/screens/GroupDetailScreen';
import NewGroup from '../app/groups/new';

function resetHooks() {
  states = [];
  refs = [];
  effects = [];
  contextValue = undefined;
  pendingAnimations = [];
  panConfigs = [];
  notifListeners = [];
}

function renderTree(element) {
  stateCursor = 0;
  refCursor = 0;
  effects = [];
  panConfigs = [];
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node || typeof node !== 'object' || !node.props) return [];
    if (typeof node.type === 'function') return visit(node.type(node.props));
    return [{ type: node.type, ...node.props }, ...visit(node.props.children)];
  }
  const nodes = visit(element);
  for (const fn of effects) fn();
  return nodes;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetHooks();
  lastNotifResponse = null;
  pagerScrollTo = vi.fn();
  myGroups = {
    data: [
      { id: 'g1', name: 'Nhóm 1', status: 'ACTIVE' },
      { id: 'g2', name: 'Nhóm 2', status: 'ACTIVE' },
      { id: 'g3', name: 'Nhóm 3', status: 'ACTIVE' },
      { id: 'g4', name: 'Nhóm 4', status: 'ACTIVE' },
      { id: 'arch', name: 'Nhóm cũ', status: 'ARCHIVED' },
    ],
  };
  memberMutations = {
    update: { mutate: vi.fn(), reset: vi.fn(), submittedAt: 0 },
    remove: { mutate: vi.fn(), reset: vi.fn(), submittedAt: 0 },
    claim: { mutate: vi.fn(), reset: vi.fn(), submittedAt: 0 },
  };
  createGroupState = { mutate: vi.fn(), isPending: false, error: null };
  groupParams = { groupId: 'g1', tab: 'balances' };
  groupView = {
    group: {
      id: 'g1',
      name: 'Đà Lạt',
      version: 2,
      members: {
        me: { displayName: 'An', role: 'ADMIN', status: 'ACTIVE', userId: 'u1', order: 0 },
        m2: { displayName: 'Bình', role: 'MEMBER', status: 'ACTIVE', userId: 'u2', order: 1 },
      },
    },
    myMemberId: 'me',
    isAdmin: true,
    isOnlyAdmin: true,
    isArchived: false,
    readOnly: false,
    activeMembers: [
      { memberId: 'me', displayName: 'An', role: 'ADMIN', status: 'ACTIVE', userId: 'u1', order: 0 },
      { memberId: 'm2', displayName: 'Bình', role: 'MEMBER', status: 'ACTIVE', userId: 'u2', order: 1 },
    ],
    memberName: (id) => (id === 'me' ? 'An' : 'Bình'),
  };
});

it('H2: toàn bộ mã lỗi ApiError.userMessage() không có biến chưa thay thế, ngoặc trống hay khoảng trắng lỗi', () => {
  for (const code of [...Object.keys(ERROR_CODES), 'NETWORK']) {
    const msg = new ApiError(ERROR_CODES[code] ?? 0, code, {}, null, null).userMessage();
    expect(msg, code).not.toMatch(/\{\w+\}/);
    expect(msg, code).not.toMatch(/\(\s*\)/);
    expect(msg, code).not.toMatch(/\s\)/);
    expect(msg, code).not.toMatch(/\s{2,}/);
    expect(msg, code).toBe(msg.trim());
    expect(msg.length, code).toBeGreaterThan(5);
  }
  expect(new ApiError(422, 'SPLIT_SUM_MISMATCH', {}, null, null).userMessage()).toBe(
    'Tổng phần chia chưa khớp tổng tiền. Bạn kiểm tra lại nhé.',
  );
  expect(new ApiError(422, 'SPLIT_SUM_MISMATCH', {}, null, null).userMessage({ amount: '10.000đ' })).toBe(
    'Tổng phần chia chưa khớp tổng tiền (còn lệch 10.000đ).',
  );
  expect(new ApiError(422, 'PAYEE_NO_BANK_ACCOUNT', {}, null, null).userMessage({ name: '   ' })).toBe(
    'Người nhận chưa thêm tài khoản ngân hàng. Bạn có thể trả tiền mặt rồi ghi nhận lại.',
  );
  expect(new ApiError(422, 'PAYEE_NO_BANK_ACCOUNT', {}, null, null).userMessage({ name: 'Chi' })).toBe(
    'Chi chưa thêm tài khoản ngân hàng. Bạn có thể trả tiền mặt rồi ghi nhận lại.',
  );
  expect(new ApiError(429, 'RATE_LIMITED', {}, null, null).userMessage()).toBe(
    'Bạn vừa nhắc rồi, thử lại sau nhé.',
  );
  expect(new ApiError(429, 'RATE_LIMITED', {}, null, 3700).userMessage()).toBe(
    'Bạn vừa nhắc rồi, thử lại sau 2 giờ nhé.',
  );
  expect(new ApiError(422, 'AMOUNT_EXCEEDS_SUGGESTION', { amount: '200000' }, null, null).userMessage()).toBe(
    'Số tiền vượt mức cho phép. Bạn có thể ghi nhận tối đa 200.000đ.',
  );
  expect(new ApiError(422, 'AMOUNT_EXCEEDS_SUGGESTION', { amount: '0' }, null, null).userMessage()).toBe(
    'Hiện không có khoản cần thanh toán giữa hai thành viên này.',
  );
});

it('H2/M1: RequestError và latestMutationError xử lý ApiError, lỗi thường và không giữ lỗi cũ', () => {
  expect(RequestError({ error: null })).toBeNull();
  const apiNode = RequestError({ error: new ApiError(409, 'SETTLEMENT_PENDING_EXISTS', {}, null, null) });
  expect(apiNode.props.children).toBe('Đã có khoản thanh toán đang chờ xác nhận giữa hai thành viên này.');
  const fallbackNode = RequestError({ error: new Error('network'), fallback: 'Thử lại sau.' });
  expect(fallbackNode.props.children).toBe('Thử lại sau.');

  const e1 = new Error('old');
  const e2 = new Error('new');
  expect(latestMutationError({ submittedAt: 100, error: e1 }, { submittedAt: 200, error: null })).toBeNull();
  expect(latestMutationError({ submittedAt: 100, error: e1 }, { submittedAt: 200, error: e2 })).toBe(e2);
  expect(latestMutationError({ submittedAt: 0, error: null }, { submittedAt: 0, error: e2 })).toBe(e2);
});

it('H1 & F: Sidebar hiển thị tối đa 3 nhóm ACTIVE, không kẹt khi onShow/terminate/ngắt animation đua với đóng', () => {
  const renderSidebar = () => renderTree({ type: Sidebar, props: { unread: 2, children: { type: MenuButton, props: {} } } });

  let nodes = renderSidebar();
  expect(nodes.some((n) => n.type === 'Modal')).toBe(false);
  nodes.find((n) => n.accessibilityLabel === 'Mở menu').onPress();

  nodes = renderSidebar();
  const modal = nodes.find((n) => n.type === 'Modal');
  expect(modal).toBeDefined();
  expect(nodes.some((n) => n.children === 'NHÓM MỚI CẬP NHẬT')).toBe(true);
  const groupLabels = nodes.filter((n) => ['Nhóm 1', 'Nhóm 2', 'Nhóm 3', 'Nhóm 4', 'Nhóm cũ'].includes(n.children)).map((n) => n.children);
  expect(groupLabels).toEqual(['Nhóm 1', 'Nhóm 2', 'Nhóm 3']);

  const swipe = panConfigs[1];
  modal.onRequestClose();
  expect(pendingAnimations).toHaveLength(1);
  expect(pendingAnimations[0].toValue).toBe(0);

  modal.onShow();
  swipe.onPanResponderTerminate();
  swipe.onPanResponderRelease({}, { dx: -10, vx: 0 });
  expect(pendingAnimations).toHaveLength(1);

  pendingAnimations[0].finish(false);
  nodes = renderSidebar();
  expect(nodes.some((n) => n.type === 'Modal')).toBe(false);

  nodes.find((n) => n.accessibilityLabel === 'Mở menu').onPress();
  nodes = renderSidebar();
  const reopened = nodes.find((n) => n.type === 'Modal');
  expect(reopened).toBeDefined();
  pendingAnimations = [];
  reopened.onShow();
  expect(pendingAnimations).toHaveLength(1);
  expect(pendingAnimations[0].toValue).toBe(1);

  nodes.find((n) => n.children === 'Tạo nhóm');
  const tapCreate = nodes.find((n) => Array.isArray(n.children) && n.children.some((c) => c?.props?.children === 'Tạo nhóm'));
  tapCreate.onPress();
  pendingAnimations.at(-1).finish(true);
  expect(navigate).toHaveBeenCalledWith('/groups/new');
  nodes = renderSidebar();
  expect(nodes.some((n) => n.type === 'Modal')).toBe(false);
});

it('M1: MemberActions chỉ hiện lỗi thao tác mới nhất', () => {
  const oldErr = new Error('rename failed');
  const newErr = new Error('remove failed');
  memberMutations.update.submittedAt = 100;
  memberMutations.update.error = oldErr;
  memberMutations.remove.submittedAt = 200;
  memberMutations.remove.error = newErr;
  const nodes = renderTree({ type: MemberActions, props: { view: groupView, memberId: 'm2' } });
  const alertTexts = nodes.filter((n) => n.accessibilityRole === 'alert').map((n) => n.children);
  expect(alertTexts).toEqual(['Không thể lưu thay đổi. Vui lòng thử lại.']);
  memberMutations.remove.error = null;
  const cleared = renderTree({ type: MemberActions, props: { view: groupView, memberId: 'm2' } });
  expect(cleared.some((n) => n.accessibilityRole === 'alert')).toBe(false);
});

it('M2: dữ liệu demo dùng memberId hợp lệ cho createdBy/updatedBy và inbox hợp lệ TTL 90 ngày', () => {
  const demo = createLocalDemo();
  for (const group of demo.groups) {
    const sample = demo.find(group.id);
    const ids = Object.keys(group.members);
    expect(ids).toContain(sample.expense.createdBy);
    expect(ids).toContain(sample.expense.updatedBy);
  }
  for (const n of demo.inbox) {
    expect(n.data.type).toBe(n.type);
    expect(n.expireAt.toMillis() - n.createdAt.toMillis()).toBe(90 * 86_400_000);
  }
});

it('M3: routeForNotification điều hướng đúng mọi loại và có fallback cho loại chưa hỗ trợ', () => {
  expect(routeForNotification('EXPENSE_CREATED', { groupId: 'g1', expenseId: 'e1' })).toEqual({
    pathname: '/groups/[groupId]/expenses/[expenseId]',
    params: { groupId: 'g1', expenseId: 'e1' },
  });
  expect(routeForNotification('SETTLEMENT_REQUESTED', { groupId: 'g1', settlementId: 's1' })).toEqual({
    pathname: '/groups/[groupId]/settlements/[settlementId]',
    params: { groupId: 'g1', settlementId: 's1' },
  });
  expect(routeForNotification('REMINDER', { groupId: 'g1' })).toEqual({
    pathname: '/groups/[groupId]',
    params: { groupId: 'g1', tab: 'balances' },
  });
  expect(routeForNotification('FUTURE_EVENT_TYPE', { groupId: 'g1' })).toEqual({
    pathname: '/groups/[groupId]',
    params: { groupId: 'g1' },
  });
  expect(routeForNotification('FUTURE_EVENT_TYPE', {})).toBe('/notifications');
});

it('M4: push notification lúc cold-start chỉ điều hướng khi đã đăng nhập và chống trùng lặp', () => {
  const response = {
    notification: {
      request: {
        identifier: 'notif-1',
        content: { data: { type: 'REMINDER', groupId: 'g1' } },
      },
    },
  };
  lastNotifResponse = response;

  const runNav = (enabled) => {
    stateCursor = 0;
    refCursor = 0;
    effects = [];
    useNotificationNavigation(enabled);
    for (const fn of effects) fn();
  };

  runNav(false);
  expect(push).not.toHaveBeenCalled();

  runNav(true);
  expect(clearLastNotificationResponse).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledExactlyOnceWith({ pathname: '/groups/[groupId]', params: { groupId: 'g1', tab: 'balances' } });

  notifListeners.at(-1)(response);
  expect(push).toHaveBeenCalledOnce();

  notifListeners.at(-1)({
    notification: {
      request: {
        identifier: 'notif-2',
        content: { data: { type: 'FUTURE_TYPE', groupId: 'g2' } },
      },
    },
  });
  expect(push).toHaveBeenCalledTimes(2);
  expect(push).toHaveBeenLastCalledWith({ pathname: '/groups/[groupId]', params: { groupId: 'g2' } });
});

it('L1: GroupDetailScreen chỉ cuộn tới tab Công nợ sau khi ScrollView hoàn tất onLayout', () => {
  const renderGroup = () => renderTree({ type: GroupDetailScreen, props: {} });
  let nodes = renderGroup();
  const scroll = nodes.find((n) => n.type === 'AnimatedScrollView');
  expect(scroll.contentOffset).toEqual({ x: 400, y: 0 });
  const pagerRef = refs.find((r) => r.current === null);
  pagerRef.current = { scrollTo: pagerScrollTo };
  expect(pagerScrollTo).not.toHaveBeenCalled();

  scroll.onLayout();
  expect(pagerScrollTo).toHaveBeenCalledWith({ x: 400, animated: false });
});

it('E: app/groups/new.tsx hiển thị RequestError đúng cho ApiError và lỗi thường', () => {
  createGroupState = { mutate: vi.fn(), isPending: false, error: new ApiError(422, 'GROUP_ARCHIVED', {}, null, null) };
  let nodes = renderTree({ type: NewGroup, props: {} });
  expect(nodes.some((n) => n.accessibilityRole === 'alert' && n.children === 'Nhóm đã được lưu trữ nên không thể thực hiện thao tác này.')).toBe(true);

  createGroupState = { mutate: vi.fn(), isPending: false, error: new Error('timeout') };
  nodes = renderTree({ type: NewGroup, props: {} });
  expect(nodes.some((n) => n.accessibilityRole === 'alert' && n.children === 'Không thể tạo nhóm. Vui lòng thử lại.')).toBe(true);
});
