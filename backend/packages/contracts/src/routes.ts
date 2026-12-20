import type { z } from 'zod';
import { Ok, PaginationQuery, UploadUrlRequest } from './common.js';
import type { ServiceName } from './events.js';
import {
  CreateExpenseRequest,
  DownloadUrlResponse,
  Expense,
  ExpenseHistoryList,
  PreviewExpenseRequest,
  PreviewExpenseResponse,
  ReceiptUploadUrlResponse,
  UpdateExpenseRequest,
} from './expense.js';
import {
  AcceptClaimRequest,
  AddGuestRequest,
  ClaimLinkResponse,
  CreateGroupRequest,
  Group,
  InviteCodeResponse,
  JoinGroupRequest,
  UpdateGroupRequest,
  UpdateMemberRequest,
} from './group.js';
import {
  AvatarUploadUrlResponse,
  BankList,
  BootstrapMeRequest,
  Me,
  PaymentAccount,
  PaymentAccountInput,
  UpdateMeRequest,
} from './identity.js';
import {
  BalancesResponse,
  CreateSettlementRequest,
  MeSummary,
  PaymentQrQuery,
  PaymentQrResponse,
  ProofUploadUrlResponse,
  RecordSettlementRequest,
  RejectSettlementRequest,
  Settlement,
  SettlementList,
} from './ledger.js';
import {
  CreateReminderRequest,
  MarkReadRequest,
  NotificationList,
  NotificationPreferences,
  RegisterDeviceRequest,
  ReminderResponse,
} from './notification.js';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface RouteDef {
  operationId: string;
  service: ServiceName;
  method: HttpMethod;
  /** Kiểu OpenAPI: `/v1/groups/{groupId}`. Hậu tố `:verb` là custom method kiểu Google API. */
  path: string;
  summary: string;
  body?: z.ZodType;
  query?: z.ZodType;
  response?: z.ZodType;
  status: 200 | 201 | 204;
  idempotencyKey?: boolean;
  ifMatch?: boolean;
}

const g = '/v1/groups/{groupId}';

/** Nguồn sinh openapi.yaml + cấu hình Gateway; controller NestJS phải khớp bảng này. */
export const ROUTES: RouteDef[] = [
  // identity-service
  { operationId: 'bootstrapMe', service: 'identity', method: 'post', path: '/v1/me:bootstrap', summary: 'Tạo hồ sơ sau khi đăng ký (idempotent theo uid)', body: BootstrapMeRequest, response: Me, status: 200 },
  { operationId: 'getMe', service: 'identity', method: 'get', path: '/v1/me', summary: 'Hồ sơ của tôi', response: Me, status: 200 },
  { operationId: 'updateMe', service: 'identity', method: 'patch', path: '/v1/me', summary: 'Cập nhật hồ sơ', body: UpdateMeRequest, response: Me, status: 200 },
  { operationId: 'deleteMe', service: 'identity', method: 'delete', path: '/v1/me', summary: 'Xóa tài khoản (ẩn danh hóa)', status: 204 },
  { operationId: 'putPaymentAccount', service: 'identity', method: 'put', path: '/v1/me/payment-account', summary: 'Khai báo/sửa tài khoản ngân hàng nhận tiền', body: PaymentAccountInput, response: PaymentAccount, status: 200 },
  { operationId: 'deletePaymentAccount', service: 'identity', method: 'delete', path: '/v1/me/payment-account', summary: 'Gỡ tài khoản ngân hàng', status: 204 },
  { operationId: 'listBanks', service: 'identity', method: 'get', path: '/v1/banks', summary: 'Danh sách ngân hàng VietQR (cache 24h)', response: BankList, status: 200 },
  { operationId: 'createAvatarUploadUrl', service: 'identity', method: 'post', path: '/v1/me/avatar:upload-url', summary: 'Signed URL tải ảnh đại diện', body: UploadUrlRequest, response: AvatarUploadUrlResponse, status: 200 },
  { operationId: 'getAvatarDownloadUrl', service: 'identity', method: 'get', path: '/v1/me/avatar:download-url', summary: 'Signed URL xem ảnh đại diện của chính mình (10 phút)', response: DownloadUrlResponse, status: 200 },

  // group-service
  { operationId: 'createGroup', service: 'group', method: 'post', path: '/v1/groups', summary: 'Tạo nhóm', body: CreateGroupRequest, response: Group, status: 201, idempotencyKey: true },
  { operationId: 'joinGroup', service: 'group', method: 'post', path: '/v1/groups:join', summary: 'Tham gia bằng mã mời', body: JoinGroupRequest, response: Group, status: 200 },
  { operationId: 'getGroup', service: 'group', method: 'get', path: g, summary: 'Chi tiết nhóm', response: Group, status: 200 },
  { operationId: 'updateGroup', service: 'group', method: 'patch', path: g, summary: 'Đổi tên nhóm (Admin)', body: UpdateGroupRequest, response: Group, status: 200, ifMatch: true },
  { operationId: 'archiveGroup', service: 'group', method: 'post', path: `${g}:archive`, summary: 'Lưu trữ nhóm (Admin)', response: Group, status: 200 },
  { operationId: 'leaveGroup', service: 'group', method: 'post', path: `${g}:leave`, summary: 'Rời nhóm (BR-14)', status: 204 },
  { operationId: 'rotateInviteCode', service: 'group', method: 'post', path: `${g}/invite-code:rotate`, summary: 'Đổi mã mời (Admin)', response: InviteCodeResponse, status: 200 },
  { operationId: 'addGuest', service: 'group', method: 'post', path: `${g}/guests`, summary: 'Thêm thành viên khách', body: AddGuestRequest, response: Group, status: 201, idempotencyKey: true },
  { operationId: 'updateMember', service: 'group', method: 'patch', path: `${g}/members/{memberId}`, summary: 'Đổi tên hiển thị / quyền Admin', body: UpdateMemberRequest, response: Group, status: 200, ifMatch: true },
  { operationId: 'removeMember', service: 'group', method: 'delete', path: `${g}/members/{memberId}`, summary: 'Xóa thành viên/khách (BR-14)', status: 204 },
  { operationId: 'createClaimLink', service: 'group', method: 'post', path: `${g}/members/{memberId}/claim-links`, summary: 'Tạo link nhận hồ sơ khách (Admin)', response: ClaimLinkResponse, status: 201 },
  { operationId: 'acceptGuestClaim', service: 'group', method: 'post', path: '/v1/guest-claims:accept', summary: 'Nhận hồ sơ khách', body: AcceptClaimRequest, response: Group, status: 200 },

  // expense-service
  { operationId: 'createReceiptUploadUrl', service: 'expense', method: 'post', path: `${g}/receipts:upload-url`, summary: 'Signed URL tải ảnh hóa đơn', body: UploadUrlRequest, response: ReceiptUploadUrlResponse, status: 200 },
  { operationId: 'getReceiptDownloadUrl', service: 'expense', method: 'get', path: `${g}/receipts/{receiptId}:download-url`, summary: 'Signed URL xem ảnh hóa đơn (10 phút)', response: DownloadUrlResponse, status: 200 },
  { operationId: 'previewExpense', service: 'expense', method: 'post', path: `${g}/expenses:preview`, summary: 'Tính thử phép chia', body: PreviewExpenseRequest, response: PreviewExpenseResponse, status: 200 },
  { operationId: 'createExpense', service: 'expense', method: 'post', path: `${g}/expenses`, summary: 'Tạo khoản chi', body: CreateExpenseRequest, response: Expense, status: 201, idempotencyKey: true },
  { operationId: 'updateExpense', service: 'expense', method: 'put', path: `${g}/expenses/{expenseId}`, summary: 'Sửa khoản chi', body: UpdateExpenseRequest, response: Expense, status: 200, ifMatch: true },
  { operationId: 'deleteExpense', service: 'expense', method: 'delete', path: `${g}/expenses/{expenseId}`, summary: 'Xóa mềm khoản chi', status: 204, ifMatch: true },
  { operationId: 'listExpenseHistory', service: 'expense', method: 'get', path: `${g}/expenses/{expenseId}/history`, summary: 'Lịch sử phiên bản', query: PaginationQuery, response: ExpenseHistoryList, status: 200 },

  // ledger-service
  { operationId: 'getBalances', service: 'ledger', method: 'get', path: `${g}/balances`, summary: 'Số dư, gợi ý, tất toán chờ', response: BalancesResponse, status: 200 },
  { operationId: 'getMySummary', service: 'ledger', method: 'get', path: '/v1/me/summary', summary: 'Tổng đang nợ / sắp nhận', response: MeSummary, status: 200 },
  { operationId: 'getPaymentQr', service: 'ledger', method: 'get', path: `${g}/payment-qr`, summary: 'Sinh VietQR + paymentRef', query: PaymentQrQuery, response: PaymentQrResponse, status: 200 },
  { operationId: 'createSettlement', service: 'ledger', method: 'post', path: `${g}/settlements`, summary: 'Tôi đã chuyển khoản → PENDING (kèm proofPath ảnh chuyển khoản, tùy chọn)', body: CreateSettlementRequest, response: Settlement, status: 201 },
  { operationId: 'createProofUploadUrl', service: 'ledger', method: 'post', path: `${g}/settlement-proofs:upload-url`, summary: 'Signed URL tải ảnh chụp màn hình chuyển khoản', body: UploadUrlRequest, response: ProofUploadUrlResponse, status: 200 },
  { operationId: 'getProofDownloadUrl', service: 'ledger', method: 'get', path: `${g}/settlements/{settlementId}/proof:download-url`, summary: 'Signed URL xem ảnh chuyển khoản (10 phút) — chỉ người nợ, chủ nợ, Admin', response: DownloadUrlResponse, status: 200 },
  { operationId: 'recordSettlement', service: 'ledger', method: 'post', path: `${g}/settlements:record`, summary: 'Ghi nhận tiền mặt / có khách (BR-12). Admin, chủ nợ, hoặc chủ nợ là khách → CONFIRMED; người nợ ghi cho chủ nợ là User → PENDING', body: RecordSettlementRequest, response: Settlement, status: 201, idempotencyKey: true },
  { operationId: 'listSettlements', service: 'ledger', method: 'get', path: `${g}/settlements`, summary: 'Lịch sử tất toán', query: PaginationQuery, response: SettlementList, status: 200 },
  { operationId: 'confirmSettlement', service: 'ledger', method: 'post', path: `${g}/settlements/{settlementId}:confirm`, summary: 'Chủ nợ xác nhận đã nhận', response: Settlement, status: 200 },
  { operationId: 'rejectSettlement', service: 'ledger', method: 'post', path: `${g}/settlements/{settlementId}:reject`, summary: 'Chủ nợ báo chưa nhận', body: RejectSettlementRequest, response: Settlement, status: 200 },
  { operationId: 'cancelSettlement', service: 'ledger', method: 'post', path: `${g}/settlements/{settlementId}:cancel`, summary: 'Người nợ hủy', response: Settlement, status: 200 },

  // notification-service
  { operationId: 'registerDevice', service: 'notification', method: 'put', path: '/v1/devices/{installationId}', summary: 'Đăng ký thiết bị nhận push', body: RegisterDeviceRequest, response: Ok, status: 200 },
  { operationId: 'unregisterDevice', service: 'notification', method: 'delete', path: '/v1/devices/{installationId}', summary: 'Gỡ thiết bị', status: 204 },
  { operationId: 'sendReminder', service: 'notification', method: 'post', path: `${g}/reminders`, summary: 'Nhắc nợ thủ công (BR-15)', body: CreateReminderRequest, response: ReminderResponse, status: 201 },
  { operationId: 'listNotifications', service: 'notification', method: 'get', path: '/v1/notifications', summary: 'Hộp thư', query: PaginationQuery, response: NotificationList, status: 200 },
  { operationId: 'markNotificationsRead', service: 'notification', method: 'post', path: '/v1/notifications:mark-read', summary: 'Đánh dấu đã đọc', body: MarkReadRequest, response: Ok, status: 200 },
  { operationId: 'getNotificationPreferences', service: 'notification', method: 'get', path: '/v1/me/notification-preferences', summary: 'Tùy chọn thông báo', response: NotificationPreferences, status: 200 },
  { operationId: 'putNotificationPreferences', service: 'notification', method: 'put', path: '/v1/me/notification-preferences', summary: 'Cập nhật tùy chọn thông báo', body: NotificationPreferences, response: NotificationPreferences, status: 200 },
];

/** `{x}` khớp 1 đoạn không chứa `/` hay `:`. */
export function routePathToRegExp(path: string): RegExp {
  const escaped = path
    .split(/(\{[^}]+\})/)
    .map((part) => (part.startsWith('{') ? '([^/:]+)' : part.replace(/[.*+?^$()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${escaped}$`);
}

export function matchRoute(method: string, pathname: string): RouteDef | undefined {
  const m = method.toLowerCase();
  return ROUTES.find((r) => r.method === m && routePathToRegExp(r.path).test(pathname));
}
