# BE-05 — CƠ SỞ DỮ LIỆU: TỪ ĐIỂN DỮ LIỆU, ERD & DỮ LIỆU MẪU — GomBill Backend

> **Vai trò tài liệu:** từ điển dữ liệu ở mức từng trường cho 5 Firestore named database, đã đối chiếu với code trong `backend/apps/*/src` (ngày 14/12/2026). [BE-03](03-du-lieu-va-thuat-toan.md) giữ vai trò mô tả thiết kế, security rules và thuật toán. Tài liệu này trả lời câu hỏi "trường này kiểu gì, ai ghi, ai đọc, sống bao lâu".
> **Nguyên tắc:** kiến trúc giữ nguyên như BE-01 (5 service, mỗi service một database, client chỉ đọc). Tài liệu này không thêm database hay collection mới nào. Chỗ nào code và BE-03 lệch nhau thì **code là nguồn sự thật**. Các chỗ lệch đã tìm thấy được liệt kê ở mục 9 và đã được sửa trong BE-03.
> **Nguồn nghiệp vụ:** [docs/01](../../docs/01-phan-tich-nghiep-vu.md) (BR-xx, US-xx, NFR-xx).

---

## 1. Tổng quan

| Database | Service sở hữu (duy nhất được ghi) | Collection nghiệp vụ | Collection bản sao | Client đọc realtime |
|---|---|---|---|---|
| `identity-db` | identity-service | `users`, `banks`, `meta` | — | `users/{uid}` của chính mình |
| `group-db` | group-service | `groups`, `inviteCodes`, `guestClaims` | `memberBalances`, `userProfiles` | `groups/{groupId}` nếu là thành viên |
| `expense-db` | expense-service | `groups/{g}/expenses`, `…/history` | `groupAccess`, `memberDirectory` | expenses + history nếu là thành viên |
| `ledger-db` | ledger-service | `balances`, `groups/{g}/settlements`, `expenseSnapshots` | `paymentProfiles`, `groupAccess`, `memberDirectory` | `balances/{g}`, settlements nếu là thành viên |
| `notification-db` | notification-service | `devices`, `users/{uid}/inbox`, `preferences`, `reminderLog` | `openDebts`, `groupAccess`, `memberDirectory` | `users/{uid}/inbox/*` của chính mình |

Database nào cũng có thêm 3 collection hạ tầng: `outbox`, `processedEvents` và `idempotencyKeys` (mục 6).

**Quy ước chung**

| Quy ước | Chi tiết |
|---|---|
| Tiền | `integer` VND, không có số lẻ (BR-01). Số tiền một khoản chi nằm trong khoảng 1 – 10.000.000.000. Số dư có thể âm. |
| Thời gian | Firestore `Timestamp` (UTC). Riêng các bản sao lấy từ payload sự kiện thì lưu chuỗi ISO-8601, chỗ nào như vậy đều có ghi chú. |
| ID | `groupId`, `expenseId`: ULID 26 ký tự. `memberId`: `mem_` + ULID. `settlementId` = `paymentRef`: 8 ký tự Crockford Base32. Mã mời: 6 ký tự Crockford. `uid`: Firebase Auth UID. |
| Tham chiếu | Nghiệp vụ tiền **luôn dùng `memberId`**, không dùng `uid` (G17), vì guest không có uid. |
| Khóa lạc quan | Document nghiệp vụ có `version` (int, tăng 1 mỗi lần ghi). API sửa nhận `If-Match` và trả `412 VERSION_MISMATCH` khi lệch. |
| Xóa | Xóa mềm cho khoản chi (`status = DELETED`) và người dùng (`status = DELETED`, tên được ẩn danh hóa). Thành viên chuyển sang `REMOVED`, không xóa khỏi map. |

---

## 2. ERD logic

Sơ đồ thể hiện **quan hệ nghiệp vụ**. Trong Firestore, các quan hệ này không có khóa ngoại: các service liên kết với nhau bằng ID và đồng bộ bằng sự kiện (mục 3).

```mermaid
erDiagram
    USER ||--o| PAYMENT_ACCOUNT : "khai báo (nhúng)"
    PAYMENT_ACCOUNT }o--|| BANK : "bankBin"
    USER ||--o{ MEMBER : "userId (null nếu guest)"
    GROUP ||--|{ MEMBER : "members{memberId} (nhúng)"
    GROUP ||--|| INVITE_CODE : "inviteCode đang hiệu lực"
    GROUP ||--o{ GUEST_CLAIM : "link nhận hồ sơ"
    GUEST_CLAIM }o--|| MEMBER : "memberId (GUEST)"
    GROUP ||--o{ EXPENSE : "groups/{g}/expenses"
    EXPENSE ||--|{ SPLIT : "splits[] (nhúng)"
    SPLIT }o--|| MEMBER : "memberId"
    EXPENSE }o--|| MEMBER : "paidBy"
    EXPENSE ||--|{ EXPENSE_HISTORY : "history/{version}"
    GROUP ||--o{ SETTLEMENT : "groups/{g}/settlements"
    SETTLEMENT }o--|| MEMBER : "fromMemberId"
    SETTLEMENT }o--|| MEMBER : "toMemberId"
    GROUP ||--|| BALANCES : "balances/{g}"
    EXPENSE ||--|| EXPENSE_SNAPSHOT : "expenseSnapshots/{g}_{e}"
    USER ||--o{ DEVICE : "devices (nhiều thiết bị)"
    USER ||--o{ INBOX_ITEM : "users/{uid}/inbox"
    USER ||--o| PREFERENCES : "preferences/{uid}"

    USER { string uid PK; string fullName; string email; string status }
    GROUP { string groupId PK; string name; string status; string[] memberUids }
    MEMBER { string memberId PK; string userId FK; string role; string status; int order }
    EXPENSE { string expenseId PK; int totalAmount; string paidBy FK; string splitType; string status; int version }
    SETTLEMENT { string paymentRef PK; string fromMemberId FK; string toMemberId FK; int amount; string method; string status }
    BALANCES { string groupId PK; map net; map provisional; array suggestions; int version }
```

**Bản số (cardinality) theo giả định A4:** mỗi nhóm có tối đa 50 thành viên và 2.000 khoản chi. Một người dùng có trung bình 5–20 nhóm và 1–3 thiết bị.

---

## 3. Dữ liệu gốc và bản sao

Mỗi dữ liệu chỉ có **một** nơi gốc. Nơi khác cần thì giữ bản sao, cập nhật qua Pub/Sub. Consumer xử lý idempotent qua `processedEvents` và bỏ qua sự kiện có `version` cũ hơn.

| Bản sao (database/collection) | Dữ liệu gốc | Sự kiện cập nhật | Cách ghi |
|---|---|---|---|
| `expense-db`, `ledger-db`, `notification-db` / `groupAccess/{g}` | `group-db/groups/{g}` (memberUids, status) | `group.*` (ảnh chụp đầy đủ) | Ghi đè nếu `version` mới hơn |
| `expense-db`, `ledger-db`, `notification-db` / `memberDirectory/{g}` | `group-db/groups/{g}.members` | `group.*` | Ghi đè nếu `version` mới hơn |
| `ledger-db/balances/{g}.memberUids` | `group-db/groups/{g}.memberUids` | `group.*` | Cập nhật trường để rules đọc được mà không cần `get()` |
| `ledger-db/expenseSnapshots/{g}_{e}` | `expense-db/…/expenses/{e}` | `expense.created/updated/deleted` | Ghi đè nếu `version` mới hơn |
| `ledger-db/paymentProfiles/{uid}` | `identity-db/users/{uid}.paymentAccount` | `user.payment_account_updated` | Ghi đè, hoặc xóa khi tài khoản bị gỡ |
| `group-db/userProfiles/{uid}` | `identity-db/users/{uid}.fullName` | `user.registered`, `user.profile_updated`, `user.deleted` | Ghi đè. Khi người dùng đổi tên, các nhóm vẫn dùng tên cũ sẽ được đổi theo (trừ khi tên mới bị trùng) |
| `group-db/memberBalances/{g}` | `ledger-db/balances/{g}` | `ledger.member_balance_changed` | Merge theo `memberId` (phục vụ BR-14) |
| `notification-db/openDebts/{g}` | `ledger-db/balances/{g}` | `ledger.balances_updated` | Ghi đè nếu `version` mới hơn |

> Vì có độ trễ đồng bộ (thường dưới 1 giây), bản sao có thể chậm hơn bản gốc một nhịp. Job đối soát `ledger-reconcile` chạy lúc 02:30 hằng đêm, tính lại `balances` từ `expenseSnapshots` và `settlements` (NFR-02).

---

## 4. Từ điển dữ liệu theo database

Ký hiệu cột **BB** (bắt buộc): ✔ = luôn có; ○ = có thể `null` hoặc vắng mặt.

### 4.1. `identity-db`

#### `users/{uid}` — hồ sơ người dùng · client đọc: chính chủ · khoảng 1 document/người

| Trường | Kiểu | BB | Ràng buộc / ý nghĩa |
|---|---|---|---|
| `uid` | string | ✔ | Trùng ID document, là Firebase Auth UID |
| `fullName` | string | ✔ | 1–100 ký tự. Mặc định lấy tên người dùng nhập, rồi tên trong token, rồi phần trước `@` của email. Khi xóa tài khoản đổi thành `Người dùng đã xóa` |
| `email` | string | ○ | PII. Không bao giờ trả cho người khác |
| `phone` | string | ○ | PII, tùy chọn |
| `avatarPath` | string | ○ | Đường dẫn Storage, bắt đầu bằng `avatars/{uid}/` |
| `paymentAccount` | map | ○ | `null` khi chưa khai báo (US-01 AC3) |
| `paymentAccount.bankBin` | string | ✔ | 6 chữ số, phải có trong `banks` |
| `paymentAccount.bankShortName` | string | ✔ | Sao từ `banks/{bin}.shortName` lúc lưu |
| `paymentAccount.accountNumber` | string | ✔ | 6–19 chữ số (US-01 AC2). PII nhạy cảm |
| `paymentAccount.accountName` | string | ✔ | IN HOA, không dấu, tối đa 100 ký tự (`normalizeAccountName`) |
| `paymentAccount.updatedAt` | Timestamp | ✔ | |
| `status` | enum | ✔ | `ACTIVE` \| `DELETED` |
| `version`, `createdAt`, `updatedAt` | int, Timestamp, Timestamp | ✔ | |

#### `banks/{bin}` — danh sách ngân hàng VietQR · client: không đọc trực tiếp (gọi `GET /v1/banks`) · khoảng 80 document, mỗi BIN một document (VietQR trả trùng BIN thì giữ bản xuất hiện sau cùng)

| Trường | Kiểu | BB | Ghi chú |
|---|---|---|---|
| `bin` | string | ✔ | 6 chữ số, trùng ID document |
| `shortName` | string | ✔ | vd `MBBank` |
| `name` | string | ✔ | Tên đầy đủ |
| `logo` | string | ○ | URL logo |
| `transferSupported` | bool | ✔ | Từ `transferSupported === 1` của VietQR |

#### `meta/banks` — một document duy nhất

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `refreshedAt` | Timestamp | Lần cuối làm mới cache từ `api.vietqr.io` |
| `count` | int | Số ngân hàng trong cache |

### 4.2. `group-db`

#### `groups/{groupId}` — nhóm và thành viên · client đọc: thành viên (`memberUids`) · mỗi document dưới 15 KB với 50 thành viên

| Trường | Kiểu | BB | Ràng buộc / ý nghĩa |
|---|---|---|---|
| `name` | string | ✔ | 1–60 ký tự (US-02) |
| `status` | enum | ✔ | `ACTIVE` \| `ARCHIVED`. Nhóm đã lưu trữ không nhận khoản chi mới (Q5) |
| `createdBy` | string (uid) | ✔ | |
| `memberUids` | string[] | ✔ | uid của các thành viên `ACTIVE` có `userId`. Dùng cho query `array-contains` và security rules |
| `members` | map<memberId, Member> | ✔ | Không bao giờ xóa key; rời nhóm thì chuyển sang `REMOVED` |
| `members.*.displayName` | string | ✔ | Duy nhất trong nhóm, không phân biệt hoa thường, bỏ qua `REMOVED` (BR-14b). Tối đa 45 ký tự khi tự sinh, dạng "Tên (2)" |
| `members.*.userId` | string | ○ | `null` = guest |
| `members.*.role` | enum | ✔ | `ADMIN` \| `MEMBER`. Luôn có ít nhất 1 ADMIN `ACTIVE` có `userId` (BR-14) |
| `members.*.status` | enum | ✔ | `ACTIVE` \| `GUEST` \| `REMOVED` (state machine 7.2) |
| `members.*.joinedAt` | Timestamp | ✔ | |
| `members.*.order` | int ≥ 0 | ✔ | Thứ tự hiển thị, đồng thời là thứ tự ưu tiên làm tròn (BR-05) |
| `inviteCode` | string | ✔ | Mã mời đang hiệu lực. API chỉ trả mã này cho Admin |
| `version`, `createdAt`, `updatedAt` | | ✔ | |

#### `inviteCodes/{code}` — tra mã mời O(1) · client: không

| Trường | Kiểu | BB | Ghi chú |
|---|---|---|---|
| `groupId` | string | ✔ | |
| `active` | bool | ✔ | `false` khi Admin đổi mã (US-03 AC3). Giữ lại document để mã cũ không bị cấp lại |
| `createdAt` | Timestamp | ✔ | |

#### `guestClaims/{tokenHash}` — link nhận hồ sơ guest · client: không

ID document là SHA-256 (hex) của token trong link. Token gốc không lưu ở đâu cả.

| Trường | Kiểu | BB | Ghi chú |
|---|---|---|---|
| `groupId` | string | ✔ | |
| `memberId` | string | ✔ | Thành viên đang ở trạng thái `GUEST` |
| `createdBy` | string (uid) | ✔ | Admin tạo link |
| `status` | enum | ✔ | `OPEN` \| `USED` \| `REVOKED` |
| `expiresAt` | Timestamp | ✔ | Tạo lúc + 7 ngày (BR-14c) |
| `purgeAt` | Timestamp | ○ | `expiresAt` + 30 ngày. TTL xóa document sau mốc này (K3). Link tạo trước K3 không có trường này |
| `usedBy`, `usedAt` | string, Timestamp | ○ | Điền khi `USED` |

#### `memberBalances/{groupId}` — bản sao từ ledger (BR-14) · client: không

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `byMember` | map<memberId, {net: int, hasPending: bool}> | Group-service dùng để chặn xóa hoặc rời nhóm khi `net ≠ 0` hoặc `hasPending` |

#### `userProfiles/{uid}` — bản sao tên từ identity · client: không

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `fullName` | string | Tên hiện tại của người dùng |
| `deleted` | bool | ○ — `true` sau sự kiện `user.deleted` |
| `updatedAt` | Timestamp | |

### 4.3. `expense-db`

#### `groups/{groupId}/expenses/{expenseId}` · client đọc: thành viên (qua `groupAccess`) · mỗi document dưới 10 KB

| Trường | Kiểu | BB | Ràng buộc / ý nghĩa |
|---|---|---|---|
| `title` | string | ✔ | Tên khoản chi |
| `totalAmount` | int | ✔ | 1 – 10.000.000.000 (BR-01) |
| `paidBy` | string (memberId) | ✔ | Thành viên chưa bị `REMOVED` |
| `splitType` | enum | ✔ | `EQUAL` \| `EXACT` \| `PERCENT` |
| `splitInput` | map | ✔ | Đầu vào gốc, dùng để mở lại form sửa. Dạng `{type:'EQUAL', memberIds[]}`, `{type:'EXACT', items[{memberId, amount}]}` hoặc `{type:'PERCENT', items[{memberId, basisPoints}]}`. Với PERCENT, tổng `basisPoints` phải bằng 10.000 |
| `splits` | array<{memberId, owedAmount:int ≥ 0}> | ✔ | Do backend tính. **Σ owedAmount = totalAmount** (BR-02) |
| `participantIds` | string[] | ✔ | `paidBy` cộng những người có `owedAmount > 0`. Phục vụ lọc "liên quan tới tôi" |
| `receiptPath` | string | ○ | Phải khớp `receipts/{groupId}/{ULID}.(jpg\|png\|heic)` |
| `note` | string | ○ | Ghi chú tự do |
| `expenseDate` | Timestamp | ✔ | Ngày phát sinh, dùng để sắp xếp danh sách |
| `status` | enum | ✔ | `ACTIVE` \| `DELETED` (xóa mềm) |
| `createdBy`, `updatedBy` | string (memberId) | ✔ | |
| `version`, `createdAt`, `updatedAt` | | ✔ | Mỗi lần sửa hoặc xóa, `version` tăng 1 |

#### `…/expenses/{expenseId}/history/{version}` — lịch sử (NFR-06) · client đọc: thành viên

Mỗi lần **tạo, sửa hoặc xóa** ghi thêm 1 document. Document đã ghi thì không bao giờ sửa.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `version` | int | Trùng ID document |
| `snapshot` | map | Toàn bộ document khoản chi tại version đó |
| `changedBy` | string (memberId) | |
| `changedAt` | Timestamp | = `updatedAt` của snapshot |

#### `groupAccess/{groupId}`, `memberDirectory/{groupId}` — bản sao (mục 4.6)

### 4.4. `ledger-db`

#### `balances/{groupId}` — số dư nhóm · client đọc: thành viên (`memberUids`) · khoảng 1 document/nhóm, dưới 20 KB

| Trường | Kiểu | BB | Ràng buộc / ý nghĩa |
|---|---|---|---|
| `memberUids` | string[] | ✔ | Bản sao để rules đọc trực tiếp |
| `net` | map<memberId, int> | ✔ | Số dư ròng (BR-07). **Σ = 0**. Key có giá trị 0 bị lược bỏ |
| `provisional` | map<memberId, int> | ✔ | `net` cộng các tất toán `PENDING` (BR-09). **Σ = 0** |
| `suggestions` | array<{from, to, amount}> | ✔ | `simplifyDebts(provisional)`, tối đa N−1 phần tử |
| `pending` | array<{settlementId, from, to, amount, createdAt: Timestamp}> | ✔ | Tất toán đang chờ. Mỗi cặp (from → to) có tối đa 1 tất toán (BR-13b) |
| `debtSince` | map<memberId, Timestamp> | ✔ | Thời điểm `provisional` của thành viên bắt đầu âm (BR-16) |
| `lastExpenseVersionAt` | Timestamp | ○ | Thời điểm của sự kiện expense gần nhất đã áp dụng |
| `version` | int | ✔ | Tăng 1 mỗi lần tính lại. Document trống có `version = 0` |
| `updatedAt` | Timestamp | ○ | |

#### `groups/{groupId}/settlements/{paymentRef}` — tất toán · client đọc: thành viên

| Trường | Kiểu | BB | Ràng buộc / ý nghĩa |
|---|---|---|---|
| `fromMemberId` | string | ✔ | Người trả tiền |
| `toMemberId` | string | ✔ | Người nhận tiền |
| `amount` | int | ✔ | `0 < amount ≤ gợi ý` của cặp đó (BR-11) |
| `method` | enum | ✔ | `VIETQR` \| `CASH` |
| `status` | enum | ✔ | `PENDING` \| `CONFIRMED` \| `REJECTED` \| `CANCELLED` (state machine 7.1). `CONFIRMED`, `REJECTED`, `CANCELLED` là trạng thái cuối |
| `createdByUid` | string | ✔ | |
| `recordedByUid` | string | ○ | Điền khi ghi nhận tiền mặt hoặc có guest (BR-12), kể cả khoản `PENDING` do người nợ ghi |
| `rejectReason` | string | ○ | Lý do khi `REJECTED` |
| `note` | string | ○ | |
| `proofPath` | string | ○ | Ảnh chụp màn hình chuyển khoản, khớp `proofs/{groupId}/{ULID}.(jpg\|png\|heic)`. Bản ghi cũ không có trường này (API trả `null`). Ảnh chỉ xem được qua API: người nợ, chủ nợ, Admin |
| `statusHistory` | array<{status, at: Timestamp, byUid}> | ✔ | Chỉ ghi thêm, không sửa (NFR-06) |
| `version`, `createdAt`, `updatedAt` | | ✔ | |

**Ảnh hưởng tới số dư:** `PENDING` chỉ cộng vào `provisional`. `CONFIRMED` từ `PENDING` cộng thêm vào `net`. Ghi nhận tiền mặt `CONFIRMED` ngay cộng vào cả hai; khoản tiền mặt do người nợ ghi cho chủ nợ là User bắt đầu ở `PENDING` như VietQR. `REJECTED` và `CANCELLED` trừ khỏi `provisional`.

#### `expenseSnapshots/{groupId}_{expenseId}` — đóng góp của khoản chi · client: không

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `groupId`, `expenseId` | string | Có query `where('groupId','==',…)` khi đối soát |
| `version` | int | Version của khoản chi đã áp dụng. Sự kiện cũ hơn bị bỏ qua |
| `deleted` | bool | `true` thì đóng góp vào số dư bằng 0 |
| `paidBy`, `totalAmount`, `splits` | | Đủ để tính `expenseContribution` |

#### `paymentProfiles/{uid}` — bản sao tài khoản nhận tiền · client: **không** (G14)

Gồm các trường `bankBin`, `bankShortName`, `accountNumber`, `accountName`. Ledger chỉ dùng để sinh VietQR cho người **đang nợ** chủ tài khoản trong cùng nhóm.

#### `groupAccess/{groupId}`, `memberDirectory/{groupId}` — bản sao (mục 4.6)

### 4.5. `notification-db`

#### `devices/{installationId}` — thiết bị nhận push · client: không

| Trường | Kiểu | BB | Ghi chú |
|---|---|---|---|
| `uid` | string | ✔ | Có query `where('uid','in',[≤30])` |
| `expoPushToken` | string | ✔ | `ExponentPushToken[…]`. Bị xóa khi Expo báo `DeviceNotRegistered` |
| `platform` | enum | ✔ | `android` \| `ios` |
| `appVersion` | string | ✔ | |
| `lastSeenAt` | Timestamp | ✔ | |

#### `users/{uid}/inbox/{notificationId}` — hộp thư · client đọc: chính chủ

| Trường | Kiểu | BB | Ghi chú |
|---|---|---|---|
| `type` | enum | ✔ | `EXPENSE_CREATED`, `EXPENSE_UPDATED`, `EXPENSE_DELETED`, `SETTLEMENT_REQUESTED`, `SETTLEMENT_CONFIRMED`, `SETTLEMENT_REJECTED`, `SETTLEMENT_CANCELLED`, `SETTLEMENT_AWAITING_CONFIRM`, `REMINDER`, `MEMBER_ADDED` |
| `title`, `body` | string | ✔ | Tiếng Việt, đã định dạng tiền |
| `data` | map<string,string> | ✔ | Luôn có `type` và `groupId`, kèm `expenseId` hoặc `settlementId` tùy loại. FE dùng để điều hướng |
| `read` | bool | ✔ | |
| `createdAt` | Timestamp | ✔ | Sắp xếp giảm dần |
| `expireAt` | Timestamp | ✔ | `createdAt` + 90 ngày. TTL xóa mục hộp thư sau mốc này (K5). Mục tạo trước K5 không có trường này |

#### `preferences/{uid}` — tùy chọn nhắc nợ · client: không (đọc và sửa qua API)

Khi chưa có document, hệ thống dùng `DEFAULT_NOTIFICATION_PREFERENCES`.

| Trường | Kiểu | Mặc định |
|---|---|---|
| `autoReminder.default` | bool | `true` |
| `autoReminder.byGroup` | map<groupId, bool> | `{}`. Giá trị theo nhóm được ưu tiên hơn `default` |
| `quietHours.start`, `quietHours.end` | string `HH:mm` | `22:00`, `08:00` (giờ Việt Nam, khoảng thời gian có thể qua nửa đêm) |

#### `openDebts/{groupId}` — bản sao từ ledger cho job nhắc nợ · client: không

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `suggestions` | array<{from, to, amount}> | |
| `debtSince` | map<memberId, **string ISO**> | Lưu ý: kiểu khác với `balances.debtSince` (Timestamp) |
| `pending` | array<{settlementId, from, to, amount, createdAt: **string ISO**}> | Phục vụ BR-17 |
| `version` | int | |

#### `reminderLog/{key}` — nhật ký chống spam · client: không

`key` có 2 dạng: `{groupId}_{fromMemberId}_{toMemberId}` cho nhắc nợ (BR-15, BR-16), và `awaiting_{settlementId}` cho nhắc xác nhận (BR-17).

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `lastManualAt` | Timestamp | ○ — 1 lần / cặp / 24 giờ |
| `lastAutoAt` | Timestamp | ○ — lặp lại cách nhau tối thiểu 3 ngày |
| `count` | int | Tổng số lần đã nhắc |

### 4.6. Bản sao nhóm dùng chung (expense-db, ledger-db, notification-db)

#### `groupAccess/{groupId}` — security rules đọc document này

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `memberUids` | string[] | |
| `archived` | bool | |
| `version` | int | = `groups/{g}.version` tại thời điểm ghi |
| `updatedAt` | Timestamp | |

#### `memberDirectory/{groupId}`

| Trường | Kiểu | Ghi chú |
|---|---|---|
| `name` | string | Tên nhóm (dùng trong nội dung thông báo) |
| `members` | map<memberId, {userId, displayName, role, status, order}> | Không có `joinedAt` |
| `version`, `updatedAt` | int, Timestamp | |

---

## 5. Chỉ mục và truy vấn

Firestore tự tạo index một trường. Bảng dưới liệt kê **mọi truy vấn có trong code**, kèm index mà truy vấn đó dùng.

| Database | Truy vấn (file) | Index |
|---|---|---|
| group-db | `groups where memberUids array-contains uid` (group.repository, FE useMyGroups) | Tự động |
| expense-db | `expenses where status == 'ACTIVE' orderBy expenseDate desc` (FE useExpenses) | Composite `status ASC, expenseDate DESC` ✔ đã khai báo |
| expense-db | `history orderBy version desc` | Tự động |
| ledger-db | `settlements orderBy createdAt desc` | Tự động |
| ledger-db | `balances where memberUids array-contains uid` | Tự động |
| ledger-db | `expenseSnapshots where groupId ==` | Tự động |
| notification-db | `devices where uid in […]`, `devices where expoPushToken in […]` | Tự động |
| notification-db | `inbox orderBy createdAt desc`, `inbox where read == false` | Tự động |
| mọi DB | `outbox where publishedAt == null and createdAt <= t orderBy createdAt` (outbox-relay) | Composite `publishedAt ASC, createdAt ASC` ✔ |

**Index đã gỡ (K6):** expense-db `expenses` collection group `status, expenseDate` và `participantIds CONTAINS, expenseDate`; ledger-db `settlements` `status, createdAt` và collection group `toMemberId, status`; notification-db `inbox` `read, createdAt`. Không có truy vấn nào trong code, tài liệu FE hay docs/03, docs/04 dùng các index này (số chưa đọc trong hộp thư được FE tự đếm). Khi thêm tính năng cần chúng, thêm lại vào `infra/firestore/*.indexes.json` trong cùng PR. Lúc deploy, `firebase deploy --only firestore` sẽ hỏi có xóa các index đang có trên server mà file không còn khai báo không.

**Trường không index (K2):** `outbox.event`, `idempotencyKeys.body`, `history.snapshot`, `balances.net`, `balances.provisional`, `balances.debtSince` (khai báo `fieldOverrides` với `indexes: []`; áp dụng cho cả trường con của map).

---

## 6. Collection hạ tầng (mọi database)

| Collection | ID document | Trường | Vòng đời |
|---|---|---|---|
| `outbox/{eventId}` | ULID của sự kiện | `topic`, `orderingKey` (= groupId hoặc null), `event` (CloudEvent đầy đủ), `createdAt`, `publishedAt` (null cho tới khi publish xong), `attempts`, `lastError` (○), `expireAt` (○) | Ghi trong cùng transaction với dữ liệu nghiệp vụ. Relay đặt `publishedAt` và `expireAt` = publishedAt + 7 ngày sau khi publish, TTL dọn sau đó (K1). Outbox chưa publish không có `expireAt` nên được giữ tới khi publish được |
| `processedEvents/{eventId}` | ID sự kiện đã nhận | `processedAt`, `expireAt` | TTL trên `expireAt` = processedAt + 7 ngày |
| `idempotencyKeys/{sha256(uid:operation:key)}` | hash | `requestHash`, `status` (HTTP), `body` (JSON dạng chuỗi), `createdAt`, `expireAt` | TTL trên `expireAt` = createdAt + 24 giờ |

**Mọi TTL policy** (khai báo trong `fieldOverrides` của các file `infra/firestore/*.indexes.json`):

| Database | Collection | Trường TTL | Thời gian giữ |
|---|---|---|---|
| mọi DB | `processedEvents` | `expireAt` | 7 ngày |
| mọi DB | `idempotencyKeys` | `expireAt` | 24 giờ |
| mọi DB | `outbox` | `expireAt` | 7 ngày sau khi publish (K1) |
| group-db | `guestClaims` | `purgeAt` | 30 ngày sau khi link hết hạn (K3) |
| notification-db | `inbox` | `expireAt` | 90 ngày (K5) |

Firestore TTL xóa trong vòng khoảng 24 giờ sau khi hết hạn, nên code vẫn tự kiểm tra `expireAt` và `expiresAt` khi đọc. Document tạo trước khi có trường TTL thì không bị xóa tự động.

---

## 7. Phân loại dữ liệu cá nhân

| Mức | Dữ liệu | Nơi lưu | Ai thấy |
|---|---|---|---|
| Nhạy cảm | Số tài khoản ngân hàng, tên chủ tài khoản | `identity-db/users.paymentAccount`, `ledger-db/paymentProfiles` | Chính chủ. Người đang nợ chủ tài khoản trong cùng nhóm thấy qua ảnh VietQR (G14) |
| Cá nhân | Email, số điện thoại | `identity-db/users` | Chỉ chính chủ (AC4) |
| Cá nhân | Họ tên, tên hiển thị, avatar | `identity-db/users`, `group-db/groups.members`, các `memberDirectory`, `userProfiles` | Thành viên cùng nhóm |
| Kỹ thuật | Expo push token, installationId | `notification-db/devices` | Chỉ backend (G1) |
| Không lưu | Danh bạ điện thoại | — | Chỉ đọc trên thiết bị (G15) |

**Khi xóa tài khoản** (NFR-05): `users.status = DELETED`, `fullName` đổi thành `Người dùng đã xóa`, bỏ `email`, `phone`, `paymentAccount`, `avatarPath`. Hệ thống phát `user.deleted`, sau đó group-service đặt `userProfiles.deleted = true`, ledger-service xóa `paymentProfiles`, còn notification-service xóa `devices`, `preferences` và toàn bộ `users/{uid}/inbox` (K4). Khoản chi và tất toán **được giữ** để tổng số dư nhóm vẫn bằng 0. Nếu sau đó vẫn có thông báo được ghi cho uid đã xóa (vd sự kiện nhóm đến muộn), mục đó tự hết hạn sau 90 ngày nhờ K5.

> Mục này là bản nháp kỹ thuật. Việc xử lý dữ liệu cá nhân (họ tên, email, SĐT, số tài khoản) cần được đối chiếu với Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân (hiệu lực từ 01/01/2026) bởi người có chuyên môn pháp lý trước khi phát hành.

---

## 8. Ước lượng dung lượng và giới hạn Firestore

| Document | Kích thước ước tính (50 thành viên) | Giới hạn Firestore | Nhận xét |
|---|---|---|---|
| `groups/{g}` | ~10–15 KB | 1 MiB | Còn dư nhiều |
| `balances/{g}` | ~5–20 KB | 1 MiB | `pending` tối đa khoảng 50 × 49 cặp (lý thuyết), thực tế rất ít |
| `expenses/{e}` | ~2–10 KB | 1 MiB | |
| `history/{v}` | bằng kích thước khoản chi | — | Nhóm 2.000 khoản chi × ~2 version ≈ 40 MB/nhóm trong trường hợp xấu nhất |
| `outbox` | ~1–3 KB/sự kiện | — | Chỉ giữ khoảng 7 ngày sự kiện đã publish (K1) |
| `inbox` | ~0,5 KB/mục | — | Chỉ giữ 90 ngày (K5) |

**Tốc độ ghi:** mỗi khoản chi hoặc tất toán ghi lại `balances/{g}` một lần. Giới hạn khuyến nghị khoảng 1 lần ghi/giây trên một document là đủ cho nhóm bạn bè (A4).

**Index fan-out:** các trường lớn (`snapshot`, `event`, `body`) và các map số dư (`net`, `provisional`, `debtSince`) đã bỏ index (K2). Các map còn được index tự động (`members`, `byMember`) đều nhỏ: với 50 thành viên, số index entry thấp hơn rất nhiều so với giới hạn 40.000 entry/document.

---

## 9. Chênh lệch giữa BE-03 và code (đã sửa)

Code là nguồn sự thật. Mọi chỗ lệch dưới đây **đã được sửa** trong BE-03 mục 1–2 (14/12/2026). Các chỗ D1, D2, D9, D11, D12 cũng đã được sửa trong [docs/04](../../docs/04-hop-dong-realtime-va-thong-bao.md) (hợp đồng realtime với FE). Bảng này được giữ lại để tra cứu.

| # | BE-03 ghi | Code hiện tại |
|---|---|---|
| D1 | `expenses` không có `note` | Có `note: string \| null` |
| D2 | `settlements` không có `note` | Có `note: string \| null` |
| D3 | Không nhắc `meta/banks` | `identity-db/meta/banks { refreshedAt, count }` |
| D4 | Không nhắc `userProfiles` | `group-db/userProfiles/{uid} { fullName, deleted?, updatedAt }` |
| D5 | `memberDirectory.members` = `{userId, status}` | `{userId, displayName, role, status, order}`, kèm `name`, `version`, `updatedAt` ở cấp document |
| D6 | `groupAccess` = `{memberUids, archived, version}` | Có thêm `updatedAt` |
| D7 | `openDebts` không có `pending`; `debtSince` là Timestamp | Có `pending[]`; `debtSince` và `pending.createdAt` là chuỗi ISO |
| D8 | `reminderLog` chỉ có key theo cặp | Có thêm key `awaiting_{settlementId}` (BR-17) |
| D9 | `balances.pending[]` không có `createdAt` | Có `createdAt: Timestamp` |
| D10 | `outbox`, `idempotencyKeys` chỉ nêu tên | Đủ trường như mục 6 |
| D11 | `splitInput` không có `type` | `splitInput` lưu kèm `type` (`EQUAL` \| `EXACT` \| `PERCENT`) |
| D12 | `inbox.data` chỉ có `groupId`, `settlementId` | Notifier luôn thêm `type` vào `data` |

---

## 10. Khuyến nghị K1–K6 (đã áp dụng)

Các thay đổi dưới đây không đổi kiến trúc, chỉ là cấu hình hoặc thêm xử lý trong service sẵn có. Tất cả đã được áp dụng ngày 14/12/2026.

| # | Nội dung | Đã làm (file) |
|---|---|---|
| K1 | TTL cho `outbox` đã publish (7 ngày) | `apps/outbox-relay/src/relay.ts` đặt `expireAt`; TTL `outbox.expireAt` trong cả 5 file index |
| K2 | Bỏ index cho trường lớn/map không dùng để truy vấn | `fieldOverrides` `indexes: []` cho `outbox.event`, `idempotencyKeys.body` (cả 5 DB), `history.snapshot` (expense-db), `balances.net/provisional/debtSince` (ledger-db) |
| K3 | TTL cho `guestClaims` (hết hạn + 30 ngày) | `group.service.ts` ghi `purgeAt`; TTL `guestClaims.purgeAt` (group-db) |
| K4 | Xóa dữ liệu thông báo khi xóa tài khoản | `NotificationRepository.deleteUserData`: xóa `devices`, `preferences`, `users/{uid}/inbox` (dùng `recursiveDelete`) |
| K5 | Giữ hộp thư 90 ngày | `INBOX_RETENTION_MS` trong `domain/notification.ts`, `Notifier` ghi `expireAt`; TTL `inbox.expireAt` (notification-db) |
| K6 | Gỡ 5 composite index không dùng | `expense-db`, `ledger-db`, `notification-db` `.indexes.json` (chi tiết mục 5) |

**Các con số đã chọn:** 7 ngày (outbox), 30 ngày (guestClaims) và 90 ngày (hộp thư) là giá trị mặc định đã đề xuất. Mỗi giá trị nằm trong một hằng số, có thể đổi mà không phải sửa schema.

**Lưu ý khi triển khai:** TTL policy và index được tạo khi chạy `firebase deploy --only firestore`. Firestore cần vài phút đến vài giờ để bật TTL. Document có sẵn từ trước, vốn không có trường TTL, sẽ không bị xóa.

---

## 11. Dữ liệu mẫu (seed) cho môi trường local

Script `backend/scripts/seed-firestore.ts` ghi một bộ dữ liệu **nhất quán giữa cả 5 database** lên Firebase Emulator. Phép chia và số dư được tính bằng chính `@gombill/domain-core`, nên bất biến Σ = 0 luôn đúng.

**Cách chạy** (emulator phải đang chạy, xem `backend/README.md`):

```bash
pnpm build:backend                 # lần đầu, để có dist của @gombill/domain-core
pnpm seed:firestore --dry-run      # chỉ tính và kiểm tra bất biến, không ghi, không cần emulator
pnpm seed:firestore                # ghi vào emulator (Auth + 5 database)
```

**An toàn:** script luôn trỏ vào emulator. Nếu chưa đặt `FIRESTORE_EMULATOR_HOST` và `FIREBASE_AUTH_EMULATOR_HOST`, script tự đặt `127.0.0.1:8080` và `127.0.0.1:9099`. Script cũng **từ chối chạy** với project không bắt đầu bằng `demo-`. Chạy lại nhiều lần vẫn cho kết quả như cũ, vì ID cố định và dữ liệu được ghi đè.

Trước khi ghi, script kiểm tra: Σ phần chia = tổng tiền (BR-02), Σ số dư = 0 sau mỗi sự kiện (BR-07), kết quả tính lại từ nguồn khớp với kết quả tính dần (NFR-02), cùng các quy tắc BR-11, 12, 13, 13b, 14 và 14b. Vi phạm bất kỳ quy tắc nào thì script dừng, không ghi gì.

**Kịch bản dữ liệu**

| Nhóm | Trạng thái | Thành viên | Điểm cần kiểm thử |
|---|---|---|---|
| Du lịch Đà Lạt 2026 | ACTIVE | An (Admin), Bình, Chi, guest Hoàng Em | Đủ 3 kiểu chia; làm tròn BR-05 (1.000.000 chia 3); khoản chi đã sửa (v2) và đã xóa; tất toán tiền mặt với guest (BR-12); 1 tất toán `PENDING`, 1 `REJECTED`; link nhận hồ sơ guest đang mở; Chi chưa khai báo ngân hàng (US-01 AC3) |
| Nhà trọ Q7 — tháng 12 | ACTIVE | An, Dũng (Admin) | Nhóm nhỏ, một khoản nợ đơn giản |
| Team building 2025 | ARCHIVED | An (Admin), Bình | Nhóm đã lưu trữ, số dư về 0 |

Các tài khoản đăng nhập trên Auth emulator (`an@example.com`, `binh@example.com`, `chi@example.com`, `dung@example.com`) dùng chung một mật khẩu thử nghiệm, được ghi trong script và **chỉ dùng cho emulator**.
