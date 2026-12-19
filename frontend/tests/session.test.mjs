import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { auth } from '@/data/firebase';
import { api } from '@/data/api';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useLiveQuery } from '@/data/realtime';
import { ApiError } from '@/shared/lib/errors';

let onAuth, onAppState, onNetwork, onError;
const clear = vi.fn();
const bootstrap = vi.fn(async () => ({ uid: 'one' }));
const setState = vi.fn();
const fetchMock = vi.fn();
const invalid = { code: 'auth/invalid-refresh-token' };

vi.mock('@/data/firebase', () => ({ auth: { signOut: vi.fn() } }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_, listener) => { onAuth = listener; return vi.fn(); },
  signOut: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  onSnapshot: (_, __, listener) => { onError = listener; return vi.fn(); },
}));
vi.mock('react', async (original) => ({
  ...await original(),
  useEffect: (effect) => { effect(); },
  useState: (initial) => [initial, setState],
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: (_, fn) => { onAppState = fn; return { remove: vi.fn() }; } },
}));
vi.mock('@react-native-community/netinfo', () => ({
  default: { addEventListener: fn => { onNetwork = fn; return vi.fn(); } },
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ clear }) }));
vi.mock('@/features/auth/api/useBootstrapMe', () => ({ useBootstrapMe: () => ({ mutateAsync: bootstrap }) }));
vi.mock('@/features/notifications/api/useRegisterDevice', () => ({ unregisterThisDevice: vi.fn() }));
vi.mock('@/features/auth/localDemo', () => ({ createLocalDemo: vi.fn(), demoEmail: '', demoPassword: '' }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock.mockReset());
  auth.currentUser = { uid: 'one', getIdToken: vi.fn().mockResolvedValue('token') };
  auth.signOut.mockImplementation(async () => {
    auth.currentUser = null;
    await onAuth(null);
  });
  AuthProvider({ children: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('khởi tạo lại hồ sơ khi có mạng và chỉ bật đăng ký thiết bị sau khi thành công', async () => {
  onNetwork({ isConnected: false });
  bootstrap.mockRejectedValueOnce(new ApiError(0, 'NETWORK', {}, null, null));
  await onAuth(auth.currentUser);
  expect(setState).toHaveBeenLastCalledWith(expect.objectContaining({ bootstrapped: false }));
  onNetwork({ isConnected: true });
  await vi.waitFor(() => expect(setState).toHaveBeenLastCalledWith(expect.objectContaining({ bootstrapped: true })));
  onNetwork({ isConnected: false });
  onNetwork({ isConnected: true });
  expect(bootstrap).toHaveBeenCalledTimes(2);
});

it('thử lại lỗi máy chủ có giới hạn và không gửi tiếp sau đăng xuất', async () => {
  vi.useFakeTimers();
  const error = new ApiError(503, 'INTERNAL', {}, null, null);
  for (let i = 0; i < 4; i++) bootstrap.mockRejectedValueOnce(error);
  await onAuth(auth.currentUser);
  await vi.advanceTimersByTimeAsync(30000);
  expect(bootstrap).toHaveBeenCalledTimes(4);
  await auth.signOut();
  onNetwork({ isConnected: false });
  onNetwork({ isConnected: true });
  expect(bootstrap).toHaveBeenCalledTimes(4);
});

it('không thử lại lỗi quyền hoặc yêu cầu của tài khoản đã đăng xuất', async () => {
  vi.useFakeTimers();
  bootstrap.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', {}, null, null));
  await onAuth(auth.currentUser);
  onNetwork({ isConnected: false });
  onNetwork({ isConnected: true });
  await vi.advanceTimersByTimeAsync(5000);
  expect(bootstrap).toHaveBeenCalledOnce();
  bootstrap.mockRejectedValueOnce(new ApiError(0, 'NETWORK', {}, null, null));
  await onAuth(auth.currentUser);
  await auth.signOut();
  await vi.advanceTimersByTimeAsync(5000);
  expect(bootstrap).toHaveBeenCalledTimes(2);
  expect(setState).toHaveBeenLastCalledWith({ status: 'signed-out' });
});

it('phiên cũ không hợp lệ quay về đăng nhập trước khi mở màn hình riêng', async () => {
  auth.currentUser.getIdToken.mockRejectedValue(invalid);
  await onAuth(auth.currentUser);
  expect(bootstrap).not.toHaveBeenCalled();
  expect(clear).toHaveBeenCalledOnce();
  expect(setState.mock.calls).toEqual([[{ status: 'signed-out' }]]);
});

it('mất mạng lúc mở app vẫn giữ phiên', async () => {
  auth.currentUser.getIdToken.mockRejectedValue({ code: 'auth/network-request-failed' });
  await onAuth(auth.currentUser);
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(setState).toHaveBeenCalledWith(expect.objectContaining({ status: 'signed-in' }));
});

it('kiểm tra lại phiên khi quay về app', async () => {
  await onAuth(auth.currentUser);
  auth.currentUser.getIdToken.mockRejectedValue(invalid);
  onAppState('active');
  await vi.waitFor(() => expect(setState).toHaveBeenLastCalledWith({ status: 'signed-out' }));
});

it('lỗi xác thực bọc trong Firestore được kiểm tra lại, lỗi quyền nhóm không đăng xuất', async () => {
  useLiveQuery({}, []);
  const getToken = auth.currentUser.getIdToken.mockRejectedValue(invalid);
  onError({ code: 'permission-denied' });
  expect(getToken).not.toHaveBeenCalled();
  onError({ code: 'unknown', message: 'Fetching auth token failed: Firebase: Error (auth/invalid-refresh-token).' });
  onError({ code: 'unauthenticated' });
  await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalledOnce());
  expect(getToken).toHaveBeenCalledExactlyOnceWith(true);
});

it('chỉ đăng xuất một lần khi nhiều request cùng phát hiện token hỏng', async () => {
  auth.currentUser.getIdToken.mockRejectedValue(invalid);
  const results = await Promise.all([api.GET('/v1/me'), api.GET('/v1/me')]);
  expect(results.map(r => r.response.status)).toEqual([401, 401]);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(auth.signOut).toHaveBeenCalledOnce();
});

it('dừng ngay khi làm mới token thất bại sau 401', async () => {
  auth.currentUser.getIdToken.mockResolvedValueOnce('old').mockRejectedValue(invalid);
  fetchMock.mockResolvedValueOnce(Response.json({}, { status: 401 }));
  await api.GET('/v1/me');
  expect(auth.signOut).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('đăng xuất khi API vẫn trả 401 với token mới', async () => {
  fetchMock.mockImplementation(async () => Response.json({}, { status: 401 }));
  await api.GET('/v1/me');
  expect(auth.signOut).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('lỗi đến trễ không đăng xuất phiên mới cùng UID', async () => {
  auth.currentUser.getIdToken.mockImplementation(async () => {
    auth.currentUser = { uid: 'one', getIdToken: vi.fn() };
    throw invalid;
  });
  await api.GET('/v1/me');
  expect(auth.signOut).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});
