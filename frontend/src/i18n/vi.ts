import type { ErrorCode } from '@gombill/contracts';

export const errorMessages: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn, bạn đăng nhập lại nhé.',
  NOT_GROUP_MEMBER: 'Bạn không còn là thành viên của nhóm này.',
  ADMIN_REQUIRED: 'Chỉ quản trị nhóm mới làm được việc này.',
  FORBIDDEN: 'Bạn không có quyền làm việc này.',
  NOT_FOUND: 'Không tìm thấy dữ liệu, có thể nó vừa bị xóa.',
  IDEMPOTENCY_CONFLICT: 'Yêu cầu này đã được gửi với nội dung khác. Bạn thử lại nhé.',
  DISPLAY_NAME_TAKEN: 'Tên này đã có trong nhóm, bạn thử thêm họ hoặc biệt danh nhé.',
  ALREADY_MEMBER: 'Bạn đã ở trong nhóm này rồi.',
  SETTLEMENT_PENDING_EXISTS: 'Đã có khoản thanh toán đang chờ xác nhận giữa hai thành viên này.',
  INVALID_STATE: 'Trạng thái đã thay đổi, mình đã tải lại bản mới nhất.',
  CLAIM_LINK_INVALID: 'Link này đã được dùng hoặc hết hạn. Bạn nhờ quản trị nhóm gửi link mới nhé.',
  VERSION_MISMATCH: 'Dữ liệu vừa thay đổi. Hãy mở lại màn hình để kiểm tra bản mới nhất trước khi lưu.',
  VALIDATION_FAILED: 'Thông tin chưa hợp lệ, bạn kiểm tra lại các ô được đánh dấu nhé.',
  SPLIT_SUM_MISMATCH: 'Tổng phần chia chưa khớp tổng tiền (còn lệch {amount}).',
  AMOUNT_EXCEEDS_SUGGESTION: 'Số tiền vượt mức cho phép. Bạn có thể ghi nhận tối đa {amount}.',
  PAYEE_NO_BANK_ACCOUNT: '{name} chưa thêm tài khoản ngân hàng. Bạn có thể trả tiền mặt rồi ghi nhận lại.',
  PAYMENT_TOKEN_INVALID: 'Mã thanh toán đã hết hạn, bạn mở lại mã QR nhé.',
  MEMBER_HAS_BALANCE: 'Cần hoàn tất các khoản còn lại trước khi rời nhóm.',
  GROUP_ARCHIVED: 'Nhóm đã được lưu trữ nên không thể thực hiện thao tác này.',
  RATE_LIMITED: 'Bạn vừa nhắc rồi, thử lại sau {hours} giờ nhé.',
  INTERNAL: 'Có lỗi xảy ra phía máy chủ. Bạn thử lại sau ít phút nhé.',
};

export const imageMessages = {
  cameraPermission: 'GomBill dùng camera để quét mã mời nhóm, chụp hóa đơn, ảnh đại diện và ảnh chuyển khoản.',
  photosPermission: 'GomBill dùng thư viện để bạn chọn ảnh hóa đơn, ảnh đại diện và ảnh chuyển khoản.',
  camera: 'Chụp ảnh',
  library: 'Chọn từ thư viện',
  remove: 'Gỡ ảnh',
  edit: 'Cắt và xoay',
  rotate: 'Xoay 90°',
  reset: 'Đặt lại',
  cancel: 'Hủy',
  apply: 'Dùng ảnh',
  cropHint: 'Kéo hai góc của khung để chọn vùng ảnh muốn giữ.',
  processing: 'Đang xử lý ảnh…',
  cameraDenied: 'Bạn có thể cho phép dùng camera trong Cài đặt hoặc chọn ảnh từ thư viện.',
  settings: 'Mở Cài đặt',
  settingsFailed: 'Hãy mở Cài đặt trên điện thoại để cấp quyền camera cho ứng dụng.',
  pickFailed: 'Không mở được ảnh. Bạn thử lại hoặc chọn ảnh khác nhé.',
  processFailed: 'Không xử lý được ảnh. Bạn thử chọn ảnh khác nhé.',
  tooLarge: 'Ảnh vẫn từ 5 MB trở lên sau khi nén. Bạn chọn ảnh khác nhé.',
  uploadFailed: 'Không tải được ảnh lên. Hãy thử lại.',
  avatar: 'Ảnh đại diện',
  receipt: 'Ảnh hóa đơn',
  proof: 'Ảnh chuyển khoản (không bắt buộc)',
} as const;

export const NETWORK_ERROR_MESSAGE = 'Không có kết nối mạng. Bạn kiểm tra mạng rồi thử lại nhé.';
export const SPLIT_SUM_MISMATCH_FALLBACK = 'Tổng phần chia chưa khớp tổng tiền. Bạn kiểm tra lại nhé.';
export const RATE_LIMITED_FALLBACK = 'Bạn vừa nhắc rồi, thử lại sau nhé.';
export const DEFAULT_PAYEE_NAME = 'Người nhận';

export function t(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}
