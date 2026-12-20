# 03 — ĐẶC TẢ API (HỢP ĐỒNG FE ↔ BE) — GomBill

> **Đối tượng đọc:** FE (người gọi API) và BE (người cung cấp).
> Mọi request đi qua **Cloud API Gateway**, Gateway chuyển tới đúng service. Nguồn sự thật là schema zod trong `backend/packages/contracts` → sinh `backend/infra/gateway/openapi.yaml`. FE nên sinh type từ file này thay vì viết tay.

## 1. Quy ước chung

| Chủ đề | Quy ước |
|---|---|
| Base URL | `https://api.gombill.app` (Gateway). Tiền tố phiên bản `/v1`. |
| Xác thực | `Authorization: Bearer <Firebase ID token>` cho mọi endpoint `/v1/*`. Endpoint `/internal/*` chỉ dành cho Pub/Sub/Scheduler, FE không gọi. |
| Định dạng | JSON UTF-8. Tiền: số nguyên VND. Thời gian: ISO-8601 UTC (`2026-12-14T02:00:00Z`). ID: chuỗi (ULID). |
| Idempotency | Lệnh tạo (`POST`) nhận header `Idempotency-Key` (UUID). Cùng key + cùng body trong 24 giờ → trả lại kết quả cũ. Cùng key + khác body → `409`. FE sinh key **một lần** mỗi lần người dùng bấm, dùng lại khi tự thử lại. |
| Concurrency | Tài nguyên có `version`. Lệnh sửa/xóa gửi `If-Match: "<version>"`; sai → `412`. |
| Phân trang | `?limit=20&cursor=<opaque>`; phản hồi có `nextCursor`. |
| Lỗi | RFC 9457 `application/problem+json`. |
| Offline | Ghi cần mạng (G16). FE vô hiệu các nút ghi khi offline và báo rõ. |

### 1.1. Mẫu lỗi

```json
{
  "type": "https://docs.gombill.app/errors/split-sum-mismatch",
  "title": "Tổng phần chia không khớp tổng tiền",
  "status": 422,
  "code": "SPLIT_SUM_MISMATCH",
  "detail": "Tổng phần chia 590.000đ, thiếu 10.000đ so với tổng hóa đơn 600.000đ.",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "errors": [{ "field": "splits", "message": "Thiếu 10000" }]
}
```
FE hiển thị câu chữ của mình theo `code` (xem [frontend/docs/03-ui-ux-guideline.md](../frontend/docs/03-ui-ux-guideline.md)); `title`/`detail` dùng cho log. Khi báo lỗi cho BE, gửi kèm `traceId`.

### 1.2. Bảng mã lỗi nghiệp vụ

| Mã | HTTP | Ý nghĩa | FE nên làm |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | Thiếu/hết hạn ID token. | Làm mới token, thử lại 1 lần; vẫn lỗi → về màn đăng nhập. |
| `NOT_GROUP_MEMBER` | 403 | Người gọi không thuộc nhóm. | Rời màn hình nhóm, thông báo nhẹ. |
| `ADMIN_REQUIRED` | 403 | Thao tác cần quyền Admin. | Ẩn nút với người không phải Admin. |
| `FORBIDDEN` | 403 | Có trong nhóm nhưng không được làm việc này (vd ghi nhận tiền mặt cho một cặp mà mình không thuộc về khi không phải Admin — BR-12; sửa khoản chi của người khác). | Ẩn/vô hiệu nút; nếu vẫn gặp thì báo nhẹ. |
| `NOT_FOUND` | 404 | Không tìm thấy tài nguyên (hoặc không có quyền thấy) — kể cả mã mời sai. | Quay lại / báo lỗi tại ô nhập mã. |
| `IDEMPOTENCY_CONFLICT` | 409 | Cùng Idempotency-Key nhưng khác nội dung. | Lỗi lập trình → log; sinh key mới. |
| `DISPLAY_NAME_TAKEN` | 409 | Tên hiển thị đã có trong nhóm (BR-14b). | Lỗi tại ô nhập tên. |
| `ALREADY_MEMBER` | 409 | Đã là thành viên (khi nhận hồ sơ guest). | Mở nhóm, báo nhẹ. |
| `SETTLEMENT_PENDING_EXISTS` | 409 | Đã có tất toán PENDING cho cặp này (BR-13b). | Đóng màn QR, hiển thị khoản đang chờ. |
| `INVALID_STATE` | 409 | Chuyển trạng thái không hợp lệ (vd xác nhận một tất toán đã hủy; Admin cuối cùng rời nhóm hoặc tự gỡ quyền — nhóm cần ít nhất 1 Admin). `detail` nói rõ lý do. | Tải lại dữ liệu, ẩn nút không còn hợp lệ. |
| `VERSION_MISMATCH` | 412 | Dữ liệu đã bị người khác sửa. | Báo "vừa được cập nhật", tải lại form. |
| `VALIDATION_FAILED` | 422 | Dữ liệu đầu vào không hợp lệ. | Lỗi theo `errors[].field`. |
| `SPLIT_SUM_MISMATCH` | 422 | Vi phạm BR-02/BR-04. | Hiển thị số chênh lệch. |
| `AMOUNT_EXCEEDS_SUGGESTION` | 422 | Vi phạm BR-11. | Đặt lại số tiền tối đa. |
| `PAYEE_NO_BANK_ACCOUNT` | 422 | Chủ nợ chưa khai báo ngân hàng. | Chuyển sang "Ghi nhận tiền mặt". |
| `PAYMENT_TOKEN_INVALID` | 422 | `paymentToken` sai chữ ký, hết hạn, hoặc số tiền/người nhận không còn khớp gợi ý. | Mở lại mã QR (gọi lại `payment-qr`). |
| `MEMBER_HAS_BALANCE` | 422 | Vi phạm BR-14. | Giải thích, dẫn tới tab Công nợ. |
| `CLAIM_LINK_INVALID` | 410 | Link nhận hồ sơ đã dùng/hết hạn. | Màn lỗi, gợi ý liên hệ Admin. |
| `GROUP_ARCHIVED` | 422 | Nhóm đã lưu trữ. | Ẩn các nút tạo mới. |
| `RATE_LIMITED` | 429 | Vượt giới hạn (vd BR-15). Có header `Retry-After`. | Báo "thử lại sau X giờ". |
| `INTERNAL` | 500 | Lỗi không lường trước phía máy chủ. Luôn kèm `traceId`. | Báo chung, cho "Thử lại"; gửi `traceId` khi báo lỗi. |

### 1.3. Ảnh tải lên (hóa đơn, avatar, ảnh chuyển khoản)

Luồng: gọi `…:upload-url` → `PUT` ảnh lên `uploadUrl` (gửi đúng `Content-Type` đã khai) → gửi đường dẫn ảnh (`receiptPath` / `avatarPath` / `proofPath`) trong request ghi dữ liệu.

Khi nhận đường dẫn ảnh **mới**, BE đọc metadata của file thật trên Storage (không tin `sizeBytes` client khai lúc xin URL, vì signed URL không giới hạn dung lượng):

| `errors[].message` | Khi nào | BE làm gì | FE xử lý |
|---|---|---|---|
| `not_uploaded` | Chưa có file ở đường dẫn đó (chưa `PUT` xong / `PUT` lỗi). | Từ chối. | Tải lại ảnh rồi gửi lại. |
| `too_large` | File thật > 5 MB (`MAX_IMAGE_BYTES`) hoặc rỗng. | Từ chối **và xóa file**. | Nén/thu nhỏ ảnh (ảnh chụp camera thường lớn), xin URL mới, tải lại. |
| `invalid_type` | `Content-Type` thật không phải `image/jpeg`, `image/png`, `image/heic`. | Từ chối **và xóa file**. | Tải lại với đúng `Content-Type`. |

Cả ba đều là `VALIDATION_FAILED` (422) với `errors[].field` là tên trường ảnh. Gửi lại đúng đường dẫn ảnh đang gắn (vd sửa khoản chi không đổi ảnh, `PATCH /v1/me` với avatar hiện tại) thì không kiểm tra lại.

---

## 2. identity-service

| Method & Path | Mô tả | Ghi chú |
|---|---|---|
| `POST /v1/me:bootstrap` | Tạo hồ sơ sau khi đăng ký Firebase Auth lần đầu. | Idempotent theo `uid`. FE gọi ngay sau đăng ký/đăng nhập lần đầu. |
| `GET /v1/me` | Lấy hồ sơ của tôi (kèm tài khoản ngân hàng). | |
| `PATCH /v1/me` | Cập nhật `fullName`, `phone`, `avatarPath`. `avatarPath` mới phải đã tải lên hợp lệ (mục 1.3). | |
| `PUT /v1/me/payment-account` | Khai báo/sửa tài khoản ngân hàng. | Kiểm tra `bankBin` có trong danh sách. |
| `DELETE /v1/me/payment-account` | Gỡ tài khoản ngân hàng. | |
| `GET /v1/banks` | Danh sách ngân hàng (cache 24h từ `api.vietqr.io/v2/banks`). **Mỗi `bin` một bản ghi**: VietQR có thể trả trùng BIN (vd `971022` BaoKim/ViCasso), BE giữ bản xuất hiện sau cùng. | FE có thể cache 24h; dùng `bin` làm key. |
| `POST /v1/me/avatar:upload-url` | Lấy signed URL tải ảnh đại diện. | |
| `GET /v1/me/avatar:download-url` | Lấy `downloadUrl` và `expiresAt` cho ảnh đại diện hiện tại của chính người đăng nhập. Link có hiệu lực 10 phút. | `NOT_FOUND` nếu chưa có ảnh. |
| `DELETE /v1/me` | Xóa tài khoản (ẩn danh hóa). | |

**Ví dụ — `PUT /v1/me/payment-account`**
```json
// Request
{ "bankBin": "970422", "accountNumber": "0123456789", "accountName": "Nguyễn Văn A" }
// 200 Response
{ "bankBin": "970422", "bankShortName": "MBBank", "accountNumber": "0123456789",
  "accountName": "NGUYEN VAN A", "updatedAt": "2026-12-14T02:00:00Z" }
```

---

## 3. group-service

| Method & Path | Mô tả | Quyền |
|---|---|---|
| `POST /v1/groups` | Tạo nhóm `{ name }`. | User |
| `GET /v1/groups/{groupId}` | Chi tiết nhóm (thành viên, mã mời nếu là Admin). | Thành viên |
| `PATCH /v1/groups/{groupId}` | Đổi tên nhóm. | Admin |
| `POST /v1/groups/{groupId}:archive` | Lưu trữ nhóm. | Admin |
| `POST /v1/groups/{groupId}/invite-code:rotate` | Đổi mã mời. | Admin |
| `POST /v1/groups:join` | Tham gia bằng `{ inviteCode }`. | User |
| `POST /v1/groups/{groupId}/guests` | Thêm guest `{ displayName }`. | Thành viên (Q1) |
| `PATCH /v1/groups/{groupId}/members/{memberId}` | Đổi tên hiển thị, cấp/thu quyền Admin. | Admin |
| `DELETE /v1/groups/{groupId}/members/{memberId}` | Xóa thành viên/guest (BR-14). | Admin |
| `POST /v1/groups/{groupId}:leave` | Rời nhóm (BR-14). | Thành viên |
| `POST /v1/groups/{groupId}/members/{memberId}/claim-links` | Tạo link nhận hồ sơ guest. | Admin |
| `POST /v1/guest-claims:accept` | Nhận hồ sơ `{ token }`. | User |

> Danh sách nhóm của tôi: app đọc realtime `group-db/groups where memberUids array-contains uid` — không cần API riêng.

**Ví dụ — `POST /v1/groups`**
```json
// Request
{ "name": "Du lịch Đà Lạt 2026" }
// 201 Response
{ "groupId": "01JF3Q...", "name": "Du lịch Đà Lạt 2026", "inviteCode": "DL7K2Q",
  "inviteDeepLink": "https://gombill.app/join/DL7K2Q",
  "members": { "mem_01JF3Q...": { "displayName": "Nguyễn Văn A", "userId": "uid_1", "role": "ADMIN", "status": "ACTIVE" } },
  "version": 1 }
```

---

## 4. expense-service

| Method & Path | Mô tả | Quyền |
|---|---|---|
| `POST /v1/groups/{groupId}/receipts:upload-url` | Lấy signed URL `{ contentType, sizeBytes }` → `{ uploadUrl, receiptPath, expiresAt }`. | Thành viên |
| `GET /v1/groups/{groupId}/receipts/{receiptId}:download-url` | Signed URL xem ảnh (10 phút). | Thành viên |
| `POST /v1/groups/{groupId}/expenses:preview` | Tính thử phép chia (không lưu). FE cũng có thể tự tính bằng `domain-core` — kết quả giống hệt. | Thành viên |
| `POST /v1/groups/{groupId}/expenses` | Tạo khoản chi. `receiptPath` (tùy chọn) phải đã tải lên hợp lệ (mục 1.3). | Thành viên |
| `PUT /v1/groups/{groupId}/expenses/{expenseId}` | Sửa toàn bộ khoản chi (`If-Match`). `receiptPath` mới được kiểm tra như mục 1.3. | Người tạo / người trả / Admin |
| `DELETE /v1/groups/{groupId}/expenses/{expenseId}` | Xóa mềm (`If-Match`). | Người tạo / người trả / Admin |
| `GET /v1/groups/{groupId}/expenses/{expenseId}/history` | Lịch sử phiên bản. | Thành viên |

**Ví dụ — `POST /v1/groups/{groupId}/expenses`**
```json
// Request (EQUAL)
{
  "title": "Ăn lẩu gà lá é",
  "totalAmount": 600000,
  "paidBy": "mem_01",
  "expenseDate": "2026-12-13T12:30:00Z",
  "receiptPath": "receipts/01JF3Q.../01JF4A....jpg",
  "split": { "type": "EQUAL", "memberIds": ["mem_01", "mem_02", "mem_03"] }
}
// Các kiểu khác:
// { "type": "EXACT",   "items": [{ "memberId": "mem_01", "amount": 250000 }, ...] }
// { "type": "PERCENT", "items": [{ "memberId": "mem_01", "basisPoints": 5000 }, ...] }

// 201 Response
{
  "expenseId": "01JF4B...", "version": 1, "status": "ACTIVE",
  "title": "Ăn lẩu gà lá é", "totalAmount": 600000, "paidBy": "mem_01", "splitType": "EQUAL",
  "splits": [
    { "memberId": "mem_01", "owedAmount": 200000 },
    { "memberId": "mem_02", "owedAmount": 200000 },
    { "memberId": "mem_03", "owedAmount": 200000 }
  ],
  "createdBy": "mem_01", "createdAt": "2026-12-13T12:35:00Z"
}
```

---

## 5. ledger-service

| Method & Path | Mô tả | Quyền |
|---|---|---|
| `GET /v1/groups/{groupId}/balances` | Số dư ròng, tạm tính, gợi ý chuyển tiền, tất toán PENDING. *(App thường đọc realtime `ledger-db/balances/{groupId}` thay vì gọi API này.)* | Thành viên |
| `GET /v1/me/summary` | Tổng "đang nợ" / "sắp nhận" trên mọi nhóm (Dashboard). | User |
| `GET /v1/groups/{groupId}/payment-qr?to={memberId}&amount={n}` | Sinh thông tin QR + `paymentRef`. | Người nợ trong gợi ý |
| `POST /v1/groups/{groupId}/settlement-proofs:upload-url` | Signed URL tải ảnh chụp màn hình chuyển khoản `{ contentType, sizeBytes }` → `{ uploadUrl, proofPath, expiresAt }`. | Thành viên |
| `POST /v1/groups/{groupId}/settlements` | "Tôi đã chuyển khoản" → `PENDING`. Kèm `proofPath` (tùy chọn) nếu có ảnh chuyển khoản; ảnh phải đã tải lên hợp lệ, nếu không → `VALIDATION_FAILED` (field `proofPath`, mục 1.3). | Người nợ |
| `GET /v1/groups/{groupId}/settlements/{settlementId}/proof:download-url` | Signed URL xem ảnh chuyển khoản (10 phút). Không có ảnh → `NOT_FOUND`. | Người nợ, chủ nợ, Admin |
| `POST /v1/groups/{groupId}/settlements:record` | Ghi nhận tiền mặt / có guest (BR-12). Admin, chủ nợ tự ghi, hoặc chủ nợ là guest → `CONFIRMED`. Người nợ ghi cho chủ nợ là User → `PENDING` (chủ nợ `:confirm` / `:reject`; có thể gặp `SETTLEMENT_PENDING_EXISTS`). FE đọc `status` trong response. `proofPath` (tùy chọn) kiểm tra như mục 1.3. | Bên là User trong cặp, hoặc Admin |
| `POST /v1/groups/{groupId}/settlements/{settlementId}:confirm` | Xác nhận đã nhận. | Chủ nợ |
| `POST /v1/groups/{groupId}/settlements/{settlementId}:reject` | Báo chưa nhận `{ reason }`. | Chủ nợ |
| `POST /v1/groups/{groupId}/settlements/{settlementId}:cancel` | Hủy. | Người nợ |
| `GET /v1/groups/{groupId}/settlements` | Lịch sử tất toán. | Thành viên |

**Ví dụ — `GET /v1/groups/{groupId}/payment-qr?to=mem_01&amount=200000`**
```json
{
  "paymentRef": "K7Q2M9XA",
  "toMemberId": "mem_01",
  "amount": 200000,
  "bankShortName": "MBBank",
  "accountNumberMasked": "******6789",
  "accountName": "NGUYEN VAN A",
  "addInfo": "GOMBILL K7Q2M9XA",
  "qrImageUrl": "https://img.vietqr.io/image/970422-0123456789-compact2.png?amount=200000&addInfo=GOMBILL%20K7Q2M9XA&accountName=NGUYEN%20VAN%20A",
  "expiresAt": "2026-12-15T02:00:00Z"
}
```
> `paymentRef` được ký (HMAC) kèm `groupId/from/to/amount/expiresAt` trong một token trả về cùng phản hồi (`paymentToken`, lược bỏ ở trên cho gọn). Khi tạo tất toán, client gửi lại token để server xác minh mà không cần lưu "ý định thanh toán".

**Ví dụ — `POST /v1/groups/{groupId}/settlements`**
```json
// Request — proofPath tùy chọn, lấy từ settlement-proofs:upload-url sau khi đã PUT ảnh
{ "paymentToken": "eyJ...", "proofPath": "proofs/grp_8f3a/01JF0Q7ZQ4V2W8X9Y3B5C6D7E8.jpg" }
// 201 Response (gọi lại lần 2 → 200, cùng nội dung)
{ "settlementId": "K7Q2M9XA", "fromMemberId": "mem_02", "toMemberId": "mem_01",
  "amount": 200000, "method": "VIETQR", "status": "PENDING",
  "proofPath": "proofs/grp_8f3a/01JF0Q7ZQ4V2W8X9Y3B5C6D7E8.jpg", "createdAt": "2026-12-14T02:01:00Z" }
```

---

## 6. notification-service

| Method & Path | Mô tả | Quyền |
|---|---|---|
| `PUT /v1/devices/{installationId}` | Đăng ký/cập nhật `{ expoPushToken, platform, appVersion }`. | User |
| `DELETE /v1/devices/{installationId}` | Gỡ thiết bị (khi đăng xuất). | User |
| `POST /v1/groups/{groupId}/reminders` | Nhắc nợ thủ công `{ toMemberId }` (BR-15). | Chủ nợ |
| `GET /v1/notifications` | Hộp thư (cũng đọc realtime được từ `notification-db`). | User |
| `POST /v1/notifications:mark-read` | `{ ids: [...] }` hoặc `{ all: true }`. | User |
| `GET/PUT /v1/me/notification-preferences` | Bật/tắt từng loại thông báo, nhắc tự động theo nhóm. | User |

---

## 7. Quy tắc thay đổi API

1. **Thêm** trường/endpoint/mã lỗi = tương thích, được phép trong `/v1`. FE bỏ qua trường lạ và có nhánh mặc định cho mã lỗi lạ.
2. **Đổi tên, xóa, đổi nghĩa** = phá vỡ → endpoint mới hoặc `/v2`.
3. BE báo FE trước mỗi thay đổi trong `packages/contracts` (PR cần FE duyệt) — xem [05-quy-trinh-phoi-hop.md](05-quy-trinh-phoi-hop.md).
