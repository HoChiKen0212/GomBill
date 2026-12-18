import type { ErrorCode } from '@gombill/contracts';

/**
 * Câu chữ theo mã lỗi (FE-03 mục 5). Tham số dạng {amount}, {name}, {hours}.
 * Thêm mã mới ở backend → thêm câu ở đây; TypeScript báo thiếu nhờ `Record<ErrorCode, …>`.
 */
export const errorMessages: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn, bạn đăng nhập lại nhé.',
  NOT_GROUP_MEMBER: 'Bạn không còn là thành viên của nhóm này.',
  ADMIN_REQUIRED: 'Chỉ quản trị nhóm mới làm được việc này.',
  FORBIDDEN: 'Bạn không có quyền làm việc này.',
  NOT_FOUND: 'Không tìm thấy dữ liệu, có thể nó vừa bị xóa.',
  IDEMPOTENCY_CONFLICT: 'Yêu cầu này đã được gửi với nội dung khác. Bạn thử lại nhé.',
  DISPLAY_NAME_TAKEN: 'Tên này đã có trong nhóm, bạn thử thêm họ hoặc biệt danh nhé.',
  ALREADY_MEMBER: 'Bạn đã ở trong nhóm này rồi.',
  SETTLEMENT_PENDING_EXISTS: 'Bạn đã báo chuyển khoản cho người này, đang chờ họ xác nhận.',
  INVALID_STATE: 'Trạng thái đã thay đổi, mình đã tải lại bản mới nhất.',
  CLAIM_LINK_INVALID: 'Link này đã được dùng hoặc hết hạn. Bạn nhờ quản trị nhóm gửi link mới nhé.',
  VERSION_MISMATCH: 'Dữ liệu vừa thay đổi. Hãy mở lại màn hình để kiểm tra bản mới nhất trước khi lưu.',
  VALIDATION_FAILED: 'Thông tin chưa hợp lệ, bạn kiểm tra lại các ô được đánh dấu nhé.',
  SPLIT_SUM_MISMATCH: 'Tổng phần chia chưa khớp tổng tiền (còn lệch {amount}).',
  AMOUNT_EXCEEDS_SUGGESTION: 'Số tiền lớn hơn số bạn đang cần trả ({amount}).',
  PAYEE_NO_BANK_ACCOUNT: '{name} chưa thêm tài khoản ngân hàng. Bạn có thể trả tiền mặt rồi ghi nhận lại.',
  PAYMENT_TOKEN_INVALID: 'Mã thanh toán đã hết hạn, bạn mở lại mã QR nhé.',
  MEMBER_HAS_BALANCE: 'Cần hoàn tất các khoản còn lại trước khi rời nhóm.',
  GROUP_ARCHIVED: 'Nhóm đã được lưu trữ, không thêm khoản chi mới được.',
  RATE_LIMITED: 'Bạn vừa nhắc rồi, thử lại sau {hours} giờ nhé.',
  INTERNAL: 'Có lỗi xảy ra phía máy chủ. Bạn thử lại sau ít phút nhé.',
};

export const NETWORK_ERROR_MESSAGE = 'Không có kết nối mạng. Bạn kiểm tra mạng rồi thử lại nhé.';

export function t(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}
