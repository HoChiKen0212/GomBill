# 04 — DỮ LIỆU REALTIME, PUSH, DEEP LINK & UPLOAD (HỢP ĐỒNG FE ↔ BE) — GomBill

> **Đối tượng đọc:** FE (người đọc dữ liệu) và BE (service sở hữu dữ liệu).
> Theo kiến trúc (ADR-04), app **đọc realtime trực tiếp** từ Firestore database của từng service, chỉ đọc, không ghi. Đây là bản tóm tắt cho FE; schema đầy đủ ở [backend/docs/03-du-lieu-va-thuat-toan.md](../backend/docs/03-du-lieu-va-thuat-toan.md).

## 1. Các collection app được đọc

| Database | Đường dẫn | App dùng để | Quyền đọc |
|---|---|---|---|
| `identity-db` | `users/{uid}` | Hồ sơ của tôi, đã có tài khoản ngân hàng chưa | Chỉ chính mình |
| `group-db` | `groups` where `memberUids array-contains uid` | Danh sách nhóm (Dashboard) | Thành viên |
| `group-db` | `groups/{groupId}` | Tên nhóm, thành viên, mã mời (Admin) | Thành viên |
| `expense-db` | `groups/{groupId}/expenses` | Tab Chi tiêu, chi tiết khoản chi | Thành viên |
| `expense-db` | `groups/{groupId}/expenses/{id}/history` | Lịch sử sửa | Thành viên |
| `ledger-db` | `balances/{groupId}` | Tab Công nợ: số dư, gợi ý, khoản chờ | Thành viên |
| `ledger-db` | `groups/{groupId}/settlements` | Chi tiết/lịch sử tất toán | Thành viên |
| `notification-db` | `users/{uid}/inbox` | Hộp thư thông báo | Chỉ chính mình |

Kết nối named database bằng Firebase JS SDK:
```typescript
import { getFirestore } from 'firebase/firestore';
export const groupDb   = getFirestore(app, 'group-db');
export const expenseDb = getFirestore(app, 'expense-db');
export const ledgerDb  = getFirestore(app, 'ledger-db');
export const notifDb   = getFirestore(app, 'notification-db');
export const identityDb = getFirestore(app, 'identity-db');
```

Mọi lệnh ghi từ app vào Firestore đều bị từ chối — ghi luôn qua [API](03-hop-dong-api.md).

---

## 2. Schema các document app đọc

### 2.1. `group-db/groups/{groupId}`
```jsonc
{
  "name": "Du lịch Đà Lạt 2026",
  "status": "ACTIVE",                     // ACTIVE | ARCHIVED
  "createdBy": "uid_1",
  "memberUids": ["uid_1", "uid_2"],
  "members": {
    "mem_01": { "displayName": "Nguyễn Văn A",  "userId": "uid_1", "role": "ADMIN",  "status": "ACTIVE", "joinedAt": "Timestamp", "order": 0 },
    "mem_02": { "displayName": "Trần Thị B",   "userId": "uid_2", "role": "MEMBER", "status": "ACTIVE", "joinedAt": "Timestamp", "order": 1 },
    "mem_03": { "displayName": "Lê Văn C",     "userId": null,    "role": "MEMBER", "status": "GUEST",  "joinedAt": "Timestamp", "order": 2 }
  },
  "inviteCode": "DL7K2Q",                 // chỉ hiển thị cho Admin ở UI
  "version": 7, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}
```
- "Tôi" trong nhóm = thành viên có `userId == auth.currentUser.uid` → lấy `memberId` của mình từ đây.
- Mọi dữ liệu tiền dùng `memberId`; FE tra tên/vai trò qua `members[memberId]`.

### 2.2. `expense-db/groups/{groupId}/expenses/{expenseId}`
```jsonc
{
  "title": "Ăn lẩu gà lá é",
  "totalAmount": 600000,
  "paidBy": "mem_01",
  "splitType": "EQUAL",                    // EQUAL | EXACT | PERCENT
  "splitInput": { "type": "EQUAL", "memberIds": ["mem_01", "mem_02", "mem_03"] },  // đầu vào gốc (kèm type) để mở lại form sửa
  "splits": [
    { "memberId": "mem_01", "owedAmount": 200000 },
    { "memberId": "mem_02", "owedAmount": 200000 },
    { "memberId": "mem_03", "owedAmount": 200000 }
  ],
  "participantIds": ["mem_01", "mem_02", "mem_03"],
  "receiptPath": "receipts/{groupId}/{receiptId}.jpg",  // null nếu không có ảnh
  "note": null,                            // ghi chú, tùy chọn
  "expenseDate": "Timestamp",
  "status": "ACTIVE",                      // ACTIVE | DELETED
  "createdBy": "mem_01", "updatedBy": "mem_01",
  "version": 1, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}
```
Truy vấn gợi ý: `where('status','==','ACTIVE').orderBy('expenseDate','desc').limit(30)` (đã có index), tải thêm bằng `startAfter`.

### 2.3. `ledger-db/balances/{groupId}`
```jsonc
{
  "memberUids": ["uid_1", "uid_2"],
  "net":         { "mem_01": 400000, "mem_02": -200000, "mem_03": -200000 },
  "provisional": { "mem_01": 200000, "mem_02": 0,       "mem_03": -200000 },
  "suggestions": [ { "from": "mem_03", "to": "mem_01", "amount": 200000 } ],
  "pending":     [ { "settlementId": "K7Q2M9XA", "from": "mem_02", "to": "mem_01", "amount": 200000, "createdAt": "Timestamp" } ],
  "debtSince":   { "mem_03": "Timestamp" },
  "lastExpenseVersionAt": "Timestamp",
  "version": 12, "updatedAt": "Timestamp"
}
```
FE suy ra cho người dùng hiện tại (`me` = memberId của tôi):
- Gợi ý `from == me` → nút **Thanh toán** (nếu API sinh QR trả `PAYEE_NO_BANK_ACCOUNT` → chuyển sang **Ghi nhận tiền mặt**; khi chủ nợ là User, khoản này ra `PENDING` và hiện trong `pending` chờ chủ nợ xác nhận, như VietQR — BR-12).
- Gợi ý `to == me` → nút **Nhắc nợ**.
- `pending` có `to == me` → **Xác nhận / Chưa nhận được**; `from == me` → **Hủy**.
- Gợi ý dựa trên số dư **tạm tính** nên khoản đang chờ không bị gợi ý trả lần nữa (BR-09).
- Nếu khoản chi mới nhất có `updatedAt` mới hơn `lastExpenseVersionAt` → hiển thị "Đang cập nhật số dư…".

### 2.4. `ledger-db/groups/{groupId}/settlements/{paymentRef}`
```jsonc
{
  "fromMemberId": "mem_02", "toMemberId": "mem_01", "amount": 200000,
  "method": "VIETQR",                      // VIETQR | CASH
  "status": "PENDING",                     // PENDING | CONFIRMED | REJECTED | CANCELLED
  "createdByUid": "uid_2", "recordedByUid": null,
  "rejectReason": null,
  "note": null,                            // ghi chú, tùy chọn
  "statusHistory": [ { "status": "PENDING", "at": "Timestamp", "byUid": "uid_2" } ],
  "version": 1, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}
```

### 2.5. `notification-db/users/{uid}/inbox/{notificationId}`
```jsonc
{ "type": "SETTLEMENT_REQUESTED", "title": "Trần Thị B báo đã chuyển khoản 200.000đ",
  "body": "Nhóm Du lịch Đà Lạt 2026 — bấm để xác nhận",
  "data": { "type": "SETTLEMENT_REQUESTED", "groupId": "...", "settlementId": "K7Q2M9XA" },  // luôn có type, groupId
  "read": false, "createdAt": "Timestamp",
  "expireAt": "Timestamp" }               // createdAt + 90 ngày; FE không cần dùng
```
Hộp thư chỉ giữ **90 ngày**: Firestore TTL tự xóa mục cũ hơn. Màn Thông báo không cần xử lý gì thêm, nhưng nếu muốn có thể ghi chú "Thông báo được lưu trong 90 ngày".

### 2.6. `identity-db/users/{uid}`
Chứa `fullName`, `email`, `phone`, `avatarPath`, `paymentAccount` (`null` nếu chưa khai báo). Chỉ chủ tài khoản đọc được.

### 2.7. Dashboard
- Danh sách nhóm: query `group-db` ở mục 2.1.
- Thẻ tổng quan "Bạn đang nợ / Bạn sắp nhận": `GET /v1/me/summary` — gọi khi mở Dashboard và khi quay lại màn hình.

---

## 3. Push notification

- notification-service gửi qua **Expo Push API**. FE lấy token bằng `getExpoPushTokenAsync({ projectId })` và đăng ký `PUT /v1/devices/{installationId}`; khi đăng xuất gọi `DELETE`.
- Mỗi push đồng thời tạo một mục trong `notification-db/users/{uid}/inbox` (kênh dự phòng nếu push không tới).
- Trường `data` của push giống trường `data` của mục inbox: luôn có `type` và `groupId`, kèm `expenseId` hoặc `settlementId` tùy loại. FE điều hướng theo bảng dưới.

| `type` | Gửi cho | Khi nào (theo US-13, BR-15→17) | FE mở |
|---|---|---|---|
| `EXPENSE_CREATED` | Người có phần chia (trừ người tạo) | Thêm khoản chi mới | Chi tiết khoản chi |
| `EXPENSE_UPDATED` / `EXPENSE_DELETED` | Người liên quan | Sửa/xóa khoản chi | Chi tiết khoản chi |
| `SETTLEMENT_REQUESTED` | Chủ nợ | Người nợ bấm "Tôi đã chuyển khoản", hoặc ghi nhận đã trả tiền mặt cho chủ nợ là User (tiêu đề nói "tiền mặt") | Chi tiết tất toán |
| `SETTLEMENT_CONFIRMED` / `SETTLEMENT_REJECTED` | Người nợ | Chủ nợ xác nhận / báo chưa nhận | Tab Công nợ / chi tiết tất toán |
| `SETTLEMENT_AWAITING_CONFIRM` | Chủ nợ | Khoản chờ quá 24h (BR-17) | Chi tiết tất toán |
| `REMINDER` | Người nợ | Nhắc thủ công hoặc tự động | Tab Công nợ |
| `MEMBER_ADDED` | Người được thêm | Được thêm vào nhóm | Chi tiết nhóm |

> Câu chữ push do notification-service soạn; FE góp ý giọng văn theo [frontend/docs/03-ui-ux-guideline.md](../frontend/docs/03-ui-ux-guideline.md).

---

## 4. Link mời & nhận hồ sơ

| Link | Do API trả về | FE xử lý |
|---|---|---|
| `https://gombill.app/join/{inviteCode}` | `inviteDeepLink` khi tạo nhóm | Mở app → gọi `POST /v1/groups:join { inviteCode }`. Nội dung của QR mời nhóm. |
| `https://gombill.app/claim/{token}` | `claim-links` | Mở app → gọi `POST /v1/guest-claims:accept { token }`. |

- BE host file xác minh Universal/App Links (`apple-app-site-association`, `assetlinks.json`) cho tên miền `gombill.app` (vd trên Firebase Hosting). Không dùng Firebase Dynamic Links vì dịch vụ này đã ngừng từ 08/2025.
- FE khai báo `scheme`, `associatedDomains`, `intentFilters` trong cấu hình Expo. Chưa đăng nhập → lưu link, đăng nhập xong mới gọi API.
- Người dùng cũng có thể nhập tay mã mời (`DL7K2Q`).

---

## 5. Upload ảnh qua signed URL

```mermaid
sequenceDiagram
    participant FE
    participant GW as API Gateway
    participant EX as expense-service
    participant GCS as Cloud Storage
    FE->>FE: Nén ảnh trước khi tải lên
    FE->>GW: POST /v1/groups/{g}/receipts:upload-url {contentType, sizeBytes}
    GW->>EX: chuyển tiếp
    EX-->>FE: {uploadUrl, receiptPath, expiresAt (10 phút)}
    FE->>GCS: PUT uploadUrl (body = file, Content-Type đúng như đã khai)
    GCS-->>FE: 200
    FE->>GW: POST /v1/groups/{g}/expenses {..., receiptPath}
```

- JPEG/PNG/HEIC, ≤ 5MB (US-06 AC4); BE kiểm tra lại.
- Xem ảnh: `GET /v1/groups/{g}/receipts/{receiptId}:download-url` (URL sống 10 phút).
- **Ảnh chụp màn hình chuyển khoản** đi cùng cách: `POST /v1/groups/{g}/settlement-proofs:upload-url` → `PUT uploadUrl` → `POST /v1/groups/{g}/settlements { paymentToken, proofPath }` (hoặc `settlements:record`). Tất toán có trường `proofPath` (null nếu không kèm ảnh); xem ảnh qua `GET /v1/groups/{g}/settlements/{settlementId}/proof:download-url`, chỉ người nợ, chủ nợ và Admin.
