import { NETWORK_ERROR_MESSAGE } from '@/i18n/vi';

/**
 * Đổi lỗi Firebase Auth thành câu cho S01/S02. Trước đây mọi lỗi đều hiện "sai mật khẩu",
 * kể cả khi không tới được máy chủ — nên tách riêng lỗi mạng và các mã hay gặp.
 */
export function authErrorMessage(error: unknown, mode: 'sign-in' | 'sign-up'): string {
  const code = (error as { code?: unknown } | null)?.code;
  switch (code) {
    case 'auth/network-request-failed':
      return NETWORK_ERROR_MESSAGE;
    case 'auth/too-many-requests':
      return 'Bạn thử quá nhiều lần. Đợi một lát rồi thử lại nhé.';
    case 'auth/invalid-email':
      return 'Email chưa đúng định dạng.';
    case 'auth/email-already-in-use':
      return 'Email này đã có tài khoản. Bạn đăng nhập nhé.';
    case 'auth/weak-password':
      return 'Mật khẩu cần tối thiểu 6 ký tự.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email hoặc mật khẩu chưa đúng.';
  }
  const fallback =
    mode === 'sign-in'
      ? 'Chưa đăng nhập được, bạn thử lại nhé.'
      : 'Chưa đăng ký được, bạn kiểm tra email và mật khẩu (tối thiểu 6 ký tự) nhé.';
  // Kèm mã lỗi để dễ báo lại khi demo / thử nghiệm
  return typeof code === 'string' ? `${fallback} (${code})` : fallback;
}
