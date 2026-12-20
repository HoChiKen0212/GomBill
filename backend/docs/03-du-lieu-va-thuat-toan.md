# BE-03 — THIẾT KẾ DỮ LIỆU, SECURITY RULES & THUẬT TOÁN — GomBill Backend

> Những collection mà app (FE) đọc realtime được tóm tắt lại trong [docs/04-hop-dong-realtime-va-thong-bao.md](../../docs/04-hop-dong-realtime-va-thong-bao.md). Tài liệu này là bản đầy đủ, nguồn sự thật cho backend.
> Từ điển dữ liệu chi tiết từng trường (kiểu, ràng buộc, ai ghi/đọc, TTL) nằm ở [BE-05](05-co-so-du-lieu.md). Schema mục 2 dưới đây đã được đối chiếu và cập nhật theo code ngày 14/12/2026 (các chỗ lệch D1–D12 trong BE-05 mục 9).

## 1. Tổng quan database

| Database (Firestore named DB) | Chủ sở hữu | Client được đọc? |
|---|---|---|
| `identity-db` | identity-service | Chỉ document `users/{uid}` của chính mình |
| `group-db` | group-service | `groups/{groupId}` nếu là thành viên |
| `expense-db` | expense-service | `groups/{groupId}/expenses/*` nếu là thành viên |
| `ledger-db` | ledger-service | `balances/{groupId}`, `groups/{groupId}/settlements/*` nếu là thành viên |
| `notification-db` | notification-service | `users/{uid}/inbox/*` của chính mình |

Collection dùng chung (mỗi database đều có, do service sở hữu tự quản lý):
- `outbox/{eventId}` — sự kiện chờ publish (client không đọc): `{ topic, orderingKey (groupId | null), event (CloudEvent đầy đủ), createdAt, publishedAt (null tới khi relay publish xong), attempts, expireAt }`. Relay đặt `expireAt` = publishedAt + 7 ngày khi publish xong, TTL dọn sau đó. Outbox chưa publish không có `expireAt` nên không bao giờ bị xóa.
- `processedEvents/{eventId}` — khử trùng lặp: `{ processedAt, expireAt }`, TTL 7 ngày (Firestore TTL policy trên `expireAt`).
- `idempotencyKeys/{sha256(uid:operation:key)}` — kết quả lệnh đã xử lý: `{ requestHash, status, body (JSON dạng chuỗi), createdAt, expireAt }`, TTL 24 giờ.

Bản sao nhóm (có trong `expense-db`, `ledger-db`, `notification-db`; ghi đè từ sự kiện `group.*` nếu `version` mới hơn):
- `groupAccess/{groupId}` — `{ memberUids: string[], archived: bool, version, updatedAt }`. Security rules đọc document này.
- `memberDirectory/{groupId}` — `{ name, members: { [memberId]: { userId, displayName, role, status, order } }, version, updatedAt }`.

Quy ước: tiền là `integer`; thời gian là `Timestamp`; ID là ULID; mọi document nghiệp vụ có `version`, `createdAt`, `updatedAt`.

---

## 2. Schema theo service

### 2.1. `identity-db`

```jsonc
// users/{uid}
{
  "uid": "uid_1",
  "fullName": "Nguyễn Văn A",
  "email": "vana@example.com",
  "phone": "0901234567",          // tùy chọn
  "avatarPath": "avatars/uid_1.jpg",
  "paymentAccount": {               // null nếu chưa khai báo
    "bankBin": "970422",
    "bankShortName": "MBBank",
    "accountNumber": "0123456789",
    "accountName": "NGUYEN VAN A",
    "updatedAt": "Timestamp"
  },
  "status": "ACTIVE",              // ACTIVE | DELETED
  "version": 3, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}

// banks/{bin}  — cache từ VietQR, làm mới hằng ngày; trùng BIN thì giữ bản xuất hiện sau cùng (domain/bank.ts)
{ "bin": "970422", "shortName": "MBBank", "name": "Ngân hàng TMCP Quân đội", "logo": "https://...", "transferSupported": true }

// meta/banks  — thông tin lần làm mới cache gần nhất
{ "refreshedAt": "Timestamp", "count": 60 }
```

> So với SRS: `pushToken` được chuyển sang notification-service (một người có thể nhiều thiết bị); thông tin ngân hàng gom vào `paymentAccount`.

### 2.2. `group-db`

```jsonc
// groups/{groupId}
{
  "name": "Du lịch Đà Lạt 2026",
  "status": "ACTIVE",                     // ACTIVE | ARCHIVED
  "createdBy": "uid_1",
  "memberUids": ["uid_1", "uid_2"],       // phục vụ query & security rules
  "members": {
    "mem_01": { "displayName": "Nguyễn Văn A",  "userId": "uid_1", "role": "ADMIN",  "status": "ACTIVE", "joinedAt": "Timestamp", "order": 0 },
    "mem_02": { "displayName": "Trần Thị B",   "userId": "uid_2", "role": "MEMBER", "status": "ACTIVE", "joinedAt": "Timestamp", "order": 1 },
    "mem_03": { "displayName": "Lê Văn C",     "userId": null,    "role": "MEMBER", "status": "GUEST",  "joinedAt": "Timestamp", "order": 2 }
  },
  "inviteCode": "DL7K2Q",                 // chỉ hiển thị cho Admin ở UI
  "version": 7, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}

// inviteCodes/{code}   — tra cứu mã mời O(1), đảm bảo không trùng
{ "groupId": "01JF3Q...", "active": true, "createdAt": "Timestamp" }

// guestClaims/{tokenHash}
{ "groupId": "...", "memberId": "mem_03", "createdBy": "uid_1",
  "status": "OPEN",                       // OPEN | USED | REVOKED
  "expiresAt": "Timestamp",               // tạo lúc + 7 ngày (BR-14c)
  "purgeAt": "Timestamp",                 // expiresAt + 30 ngày — TTL xóa document (K3)
  "usedBy": null, "usedAt": null }

// memberBalances/{groupId}  — projection từ ledger.member_balance_changed (BR-14)
{ "byMember": { "mem_02": { "net": -200000, "hasPending": true } } }

// userProfiles/{uid}  — bản sao tên từ user.registered / user.profile_updated / user.deleted
{ "fullName": "Nguyễn Văn A", "deleted": false, "updatedAt": "Timestamp" }   // deleted chỉ có sau user.deleted
```

> `userProfiles` giúp đặt tên hiển thị khi tham gia nhóm. Khi người dùng đổi tên, các nhóm vẫn dùng tên cũ được đổi theo, trừ khi tên mới bị trùng trong nhóm (BR-14b).

> Lưu `tokenHash` (SHA-256) thay vì token gốc để lộ database cũng không dùng được link.

### 2.3. `expense-db`

```jsonc
// groups/{groupId}/expenses/{expenseId}
{
  "title": "Ăn lẩu gà lá é",
  "totalAmount": 600000,
  "paidBy": "mem_01",
  "splitType": "EQUAL",                    // EQUAL | EXACT | PERCENT
  "splitInput": { "type": "EQUAL", "memberIds": ["mem_01", "mem_02", "mem_03"] },  // đầu vào gốc (kèm type) để sửa lại
  "splits": [
    { "memberId": "mem_01", "owedAmount": 200000 },
    { "memberId": "mem_02", "owedAmount": 200000 },
    { "memberId": "mem_03", "owedAmount": 200000 }
  ],
  "participantIds": ["mem_01", "mem_02", "mem_03"], // để query "khoản chi liên quan tới tôi"
  "receiptPath": "receipts/{groupId}/{receiptId}.jpg",  // null nếu không có ảnh
  "note": null,                            // ghi chú tự do, tùy chọn
  "expenseDate": "Timestamp",
  "status": "ACTIVE",                      // ACTIVE | DELETED
  "createdBy": "mem_01", "updatedBy": "mem_01",
  "version": 1, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}

// groups/{groupId}/expenses/{expenseId}/history/{version}
{ "version": 1, "snapshot": { /* toàn bộ document tại version đó */ }, "changedBy": "mem_01", "changedAt": "Timestamp" }
```

### 2.4. `ledger-db`

```jsonc
// balances/{groupId}   — document client lắng nghe realtime cho tab Công nợ
{
  "memberUids": ["uid_1", "uid_2"],                     // để rules không cần get() thêm
  "net":         { "mem_01": 400000, "mem_02": -200000, "mem_03": -200000 },
  "provisional": { "mem_01": 200000, "mem_02": 0,       "mem_03": -200000 },
  "suggestions": [ { "from": "mem_03", "to": "mem_01", "amount": 200000 } ],
  "pending":     [ { "settlementId": "K7Q2M9XA", "from": "mem_02", "to": "mem_01", "amount": 200000, "createdAt": "Timestamp" } ],
  "debtSince":   { "mem_03": "Timestamp" },             // phục vụ nhắc tự động (BR-16)
  "lastExpenseVersionAt": "Timestamp",
  "version": 12, "updatedAt": "Timestamp"
}

// expenseSnapshots/{groupId}_{expenseId}  — đóng góp hiện tại của khoản chi vào số dư
{ "groupId": "...", "expenseId": "...", "version": 1, "deleted": false,
  "paidBy": "mem_01", "totalAmount": 600000, "splits": [ ... ] }

// groups/{groupId}/settlements/{paymentRef}
{
  "fromMemberId": "mem_02", "toMemberId": "mem_01", "amount": 200000,
  "method": "VIETQR",                      // VIETQR | CASH
  "status": "PENDING",                     // PENDING | CONFIRMED | REJECTED | CANCELLED
  "createdByUid": "uid_2", "recordedByUid": null,
  "rejectReason": null,
  "note": null,                            // ghi chú tự do, tùy chọn
  "statusHistory": [ { "status": "PENDING", "at": "Timestamp", "byUid": "uid_2" } ],
  "version": 1, "createdAt": "Timestamp", "updatedAt": "Timestamp"
}

// paymentProfiles/{uid}  — bản sao từ user.payment_account_updated (client KHÔNG đọc được); bị xóa khi user.deleted
{ "bankBin": "970422", "bankShortName": "MBBank", "accountNumber": "0123456789", "accountName": "NGUYEN VAN A" }

// memberDirectory/{groupId}  — bản sao nhóm (mục 1), ledger dùng để biết ai là guest, ai là uid nào
{ "name": "Du lịch Đà Lạt 2026",
  "members": { "mem_01": { "userId": "uid_1", "displayName": "Nguyễn Văn A", "role": "ADMIN",  "status": "ACTIVE", "order": 0 },
               "mem_03": { "userId": null,    "displayName": "Lê Văn C",     "role": "MEMBER", "status": "GUEST",  "order": 2 } },
  "version": 7, "updatedAt": "Timestamp" }
```

### 2.5. `notification-db`

```jsonc
// devices/{installationId}
{ "uid": "uid_1", "expoPushToken": "ExponentPushToken[xxxx]", "platform": "android", "appVersion": "1.0.0", "lastSeenAt": "Timestamp" }

// users/{uid}/inbox/{notificationId}
{ "type": "SETTLEMENT_REQUESTED", "title": "Trần Thị B báo đã chuyển khoản 200.000đ",
  "body": "Nhóm Du lịch Đà Lạt 2026 — bấm để xác nhận",
  "data": { "type": "SETTLEMENT_REQUESTED", "groupId": "...", "settlementId": "K7Q2M9XA" },  // luôn có type, groupId
  "read": false, "createdAt": "Timestamp",
  "expireAt": "Timestamp" }               // createdAt + 90 ngày — TTL xóa mục hộp thư (K5)

// preferences/{uid}  — chưa có document thì dùng mặc định DEFAULT_NOTIFICATION_PREFERENCES
{ "autoReminder": { "default": true, "byGroup": { "01JF3Q...": false } }, "quietHours": { "start": "22:00", "end": "08:00" } }

// openDebts/{groupId}  — projection từ ledger.balances_updated (thời gian lưu dạng chuỗi ISO, giữ nguyên payload sự kiện)
{ "suggestions": [ { "from": "mem_03", "to": "mem_01", "amount": 200000 } ],
  "debtSince": { "mem_03": "2026-12-10T02:00:00.000Z" },
  "pending": [ { "settlementId": "K7Q2M9XA", "from": "mem_02", "to": "mem_01", "amount": 200000, "createdAt": "2026-12-13T08:00:00.000Z" } ],  // BR-17
  "version": 12 }

// reminderLog/{groupId}_{fromMemberId}_{toMemberId}  — nhắc nợ (BR-15, BR-16)
// reminderLog/awaiting_{settlementId}                — nhắc chủ nợ xác nhận (BR-17)
{ "lastManualAt": "Timestamp", "lastAutoAt": "Timestamp", "count": 3 }   // lastManualAt, lastAutoAt tùy chọn
```

---

## 3. Security rules (mẫu)

Mọi database dùng cùng khung: **cấm ghi hoàn toàn**, chỉ cho đọc khi là thành viên.

```javascript
// infra/firestore/expense-db.rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() { return request.auth != null; }

    function isMember(groupId) {
      return signedIn() &&
        request.auth.uid in get(/databases/$(database)/documents/groupAccess/$(groupId)).data.memberUids;
    }

    match /groups/{groupId}/expenses/{expenseId} {
      allow read: if isMember(groupId);
      allow write: if false;
      match /history/{v} { allow read: if isMember(groupId); allow write: if false; }
    }

    match /{document=**} { allow read, write: if false; }
  }
}
```

```javascript
// infra/firestore/ledger-db.rules  — balances có sẵn memberUids nên không cần get()
match /balances/{groupId} {
  allow read: if request.auth != null && request.auth.uid in resource.data.memberUids;
  allow write: if false;
}
match /groups/{groupId}/settlements/{id} {
  allow read: if request.auth != null &&
    request.auth.uid in get(/databases/$(database)/documents/balances/$(groupId)).data.memberUids;
  allow write: if false;
}
```

```javascript
// infra/firestore/group-db.rules
match /groups/{groupId} {
  allow read: if request.auth != null && request.auth.uid in resource.data.memberUids;
  allow write: if false;
}
```

> Truy vấn danh sách nhóm `where('memberUids', 'array-contains', uid)` hợp lệ với rule trên vì Firestore đánh giá rule theo điều kiện truy vấn.

### 3.1. Chỉ mục (indexes), TTL và trường không index

Chỉ giữ composite index cho truy vấn **đang có trong code** (BE-05 mục 5). Truy vấn một trường (vd `devices where uid in`, `inbox orderBy createdAt`) dùng index tự động.

| Database | Collection | Composite index | Truy vấn dùng |
|---|---|---|---|
| mọi DB | `outbox` | `publishedAt ASC, createdAt ASC` | outbox-relay quét outbox chưa publish |
| expense-db | `expenses` | `status ASC, expenseDate DESC` | FE: danh sách khoản chi `ACTIVE` |

Các index `expenses` (collection group, và `participantIds CONTAINS, expenseDate`), `settlements` (`status, createdAt` và collection group `toMemberId, status`) và `inbox` (`read, createdAt`) **đã gỡ** (BE-05 K6) vì không có truy vấn nào dùng. Khi thêm tính năng cần chúng (vd lọc "khoản chi liên quan tới tôi"), thêm lại vào `infra/firestore/*.indexes.json` trong cùng PR.

**TTL (Firestore TTL policy):** `processedEvents.expireAt` (7 ngày), `idempotencyKeys.expireAt` (24 giờ), `outbox.expireAt` (publishedAt + 7 ngày, K1), `guestClaims.purgeAt` (expiresAt + 30 ngày, K3), `inbox.expireAt` (createdAt + 90 ngày, K5).

**Không index (single-field exemption, K2):** `outbox.event`, `idempotencyKeys.body`, `history.snapshot`, `balances.net`, `balances.provisional`, `balances.debtSince`. Các trường này lớn hoặc là map có key động và không có truy vấn nào lọc theo chúng, nên bỏ index giúp giảm chi phí ghi.

---

## 4. Thuật toán cốt lõi (`packages/domain-core`)

Thư viện thuần TypeScript, không phụ thuộc Firebase, dùng chung cho backend và app mobile.

### 4.1. Chia tiền — phương pháp phần dư lớn nhất (BR-05)

```typescript
export interface WeightedShare { memberId: string; weight: number } // weight: số nguyên > 0
export interface Split { memberId: string; owedAmount: number }

const MAX_TOTAL = 10_000_000_000; // BR-01; MAX_TOTAL * 10_000 < Number.MAX_SAFE_INTEGER

/**
 * Chia `total` theo trọng số. Phần dư được cộng mỗi người 1đ theo thứ tự:
 * phần lẻ lớn hơn → thứ tự trong `priority` (người trả tiền đứng đầu) → thứ tự đầu vào.
 */
export function allocateByWeights(total: number, shares: WeightedShare[], priority: string[]): Split[] {
  if (!Number.isSafeInteger(total) || total <= 0 || total > MAX_TOTAL) throw new Error('INVALID_TOTAL');
  if (shares.length === 0) throw new Error('EMPTY_SPLIT');
  if (shares.some(s => !Number.isInteger(s.weight) || s.weight <= 0)) throw new Error('INVALID_WEIGHT');

  const W = shares.reduce((sum, s) => sum + s.weight, 0);
  const rank = (id: string) => { const i = priority.indexOf(id); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };

  const rows = shares.map((s, idx) => {
    const numerator = total * s.weight;
    return { memberId: s.memberId, amount: Math.floor(numerator / W), remainder: numerator % W, idx };
  });

  const leftover = total - rows.reduce((sum, r) => sum + r.amount, 0); // luôn < rows.length
  [...rows]
    .sort((a, b) => b.remainder - a.remainder || rank(a.memberId) - rank(b.memberId) || a.idx - b.idx)
    .slice(0, leftover)
    .forEach(r => { r.amount += 1; });

  return rows.map(r => ({ memberId: r.memberId, owedAmount: r.amount }));
}

/** EQUAL: weight = 1; PERCENT: weight = basisPoints (tổng phải = 10_000) */
export function splitEqual(total: number, memberIds: string[], paidBy: string, memberOrder: string[]) {
  return allocateByWeights(total, memberIds.map(id => ({ memberId: id, weight: 1 })), [paidBy, ...memberOrder]);
}

export function splitPercent(total: number, items: { memberId: string; basisPoints: number }[], paidBy: string, memberOrder: string[]) {
  const sum = items.reduce((s, i) => s + i.basisPoints, 0);
  if (sum !== 10_000) throw new Error('PERCENT_SUM_MISMATCH');
  return allocateByWeights(total, items.map(i => ({ memberId: i.memberId, weight: i.basisPoints })), [paidBy, ...memberOrder]);
}

export function splitExact(total: number, items: { memberId: string; amount: number }[]): Split[] {
  if (items.some(i => !Number.isSafeInteger(i.amount) || i.amount < 0)) throw new Error('INVALID_AMOUNT');
  const sum = items.reduce((s, i) => s + i.amount, 0);
  if (sum !== total) throw new Error(`SPLIT_SUM_MISMATCH:${total - sum}`);
  return items.map(i => ({ memberId: i.memberId, owedAmount: i.amount }));
}
```

**Ca kiểm thử bắt buộc:**

| Đầu vào | Kết quả mong đợi |
|---|---|
| 100.000 chia đều A,B,C; A trả | A 33.334 · B 33.333 · C 33.333 |
| 100.000 chia đều A,B,C; C trả | C 33.334 · A 33.333 · B 33.333 |
| 100.001 chia đều A,B,C; B trả | B 33.334 · A 33.334 · C 33.333 |
| 1.000 theo % 33,33/33,33/33,34 | Tổng = 1.000, không ai lệch quá 1đ so với tỷ lệ |
| EXACT tổng thiếu 10.000 | Lỗi `SPLIT_SUM_MISMATCH:10000` |
| Thuộc tính (property-based, fast-check) | Với mọi đầu vào hợp lệ: Σ owedAmount = total; mỗi phần lệch < 1đ so với tỷ lệ thực |

### 4.2. Số dư — cập nhật tăng dần, idempotent

```typescript
export type Balances = Record<string, number>;

/** Đóng góp của một khoản chi vào số dư ròng (BR-07). Tổng luôn = 0. */
export function expenseContribution(e: { paidBy: string; totalAmount: number; splits: Split[]; deleted?: boolean } | null): Balances {
  if (!e || e.deleted) return {};
  const c: Balances = { [e.paidBy]: e.totalAmount };
  for (const s of e.splits) c[s.memberId] = (c[s.memberId] ?? 0) - s.owedAmount;
  return c;
}

/** Tất toán: người trả tăng số dư, người nhận giảm. */
export function settlementContribution(s: { fromMemberId: string; toMemberId: string; amount: number }): Balances {
  return { [s.fromMemberId]: s.amount, [s.toMemberId]: -s.amount };
}

export function applyDelta(base: Balances, add: Balances, sign: 1 | -1 = 1): Balances {
  const out = { ...base };
  for (const [id, v] of Object.entries(add)) out[id] = (out[id] ?? 0) + sign * v;
  return out;
}

export function assertZeroSum(b: Balances) {
  const sum = Object.values(b).reduce((a, v) => a + v, 0);
  if (sum !== 0) throw new Error(`LEDGER_INVARIANT_BROKEN:${sum}`);
}
```

**Xử lý sự kiện `expense.*` trong ledger-service** (một Firestore transaction):

```text
1. Đọc processedEvents/{eventId}      → có rồi: bỏ qua.
2. Đọc expenseSnapshots/{g}_{e} (old) → nếu event.version ≤ old.version: bỏ qua (sự kiện cũ).
3. Đọc balances/{g}.
4. delta = contribution(new) − contribution(old)
5. net         = applyDelta(net, delta)
   provisional = applyDelta(provisional, delta)
6. assertZeroSum(net); assertZeroSum(provisional)
7. suggestions = simplifyDebts(provisional)        // BR-09
   cập nhật debtSince theo provisional (âm lần đầu → ghi thời điểm; về ≥ 0 → xóa)
8. Ghi: balances (version+1), expenseSnapshots (new), processedEvents, outbox(ledger.balances_updated, ledger.member_balance_changed)
```

Tất toán: `PENDING` → cộng `settlementContribution` vào `provisional`; `CONFIRMED` → cộng vào `net` (provisional đã có từ trước); `REJECTED/CANCELLED` → trừ khỏi `provisional`. Ghi nhận tiền mặt `CONFIRMED` ngay (Admin, chủ nợ, có guest) → cộng vào cả hai; người nợ ghi nhận cho chủ nợ là User → `PENDING`, đi như VietQR (BR-12).

### 4.3. Rút gọn nợ chéo (Greedy)

```typescript
export interface Transfer { from: string; to: string; amount: number }

/**
 * Heuristic tham lam: mỗi vòng ghép người nợ nhiều nhất với chủ nợ lớn nhất.
 * Đảm bảo ≤ N−1 giao dịch. KHÔNG đảm bảo số giao dịch tối thiểu tuyệt đối (bài toán NP-hard).
 * Độ phức tạp O(N² log N) với cách sắp xếp lại mỗi vòng — đủ nhanh với N ≤ 50;
 * có thể đổi sang 2 max-heap để đạt O(N log N).
 */
export function simplifyDebts(balances: Balances): Transfer[] {
  assertZeroSum(balances);
  const debtors = Object.entries(balances).filter(([, v]) => v < 0).map(([id, v]) => ({ id, amt: -v }));
  const creditors = Object.entries(balances).filter(([, v]) => v > 0).map(([id, v]) => ({ id, amt: v }));
  const byAmountDesc = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || a.id.localeCompare(b.id); // tie-break theo id → kết quả ổn định, dễ test

  const transfers: Transfer[] = [];
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(byAmountDesc);
    creditors.sort(byAmountDesc);
    const d = debtors[0], c = creditors[0];
    const x = Math.min(d.amt, c.amt);
    transfers.push({ from: d.id, to: c.id, amount: x });
    d.amt -= x; c.amt -= x;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return transfers;
}
```

**Ví dụ từ SRS:** A nợ B 50k, B nợ C 50k → số dư ròng A −50k, B 0, C +50k → kết quả `[{ from: A, to: C, amount: 50000 }]`.

**Ca kiểm thử bắt buộc:** tổng tiền chuyển của mỗi người bằng đúng |số dư|; số giao dịch ≤ (số người có số dư ≠ 0) − 1; đầu vào tổng ≠ 0 → ném lỗi; kết quả ổn định với cùng đầu vào.

### 4.4. Sinh nội dung VietQR

```typescript
export function stripVietnamese(input: string): string {
  return input.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

/** Chỉ giữ chữ, số, khoảng trắng; IN HOA; cắt độ dài an toàn. */
export function sanitizeTransferText(input: string, maxLen = 25): string {
  return stripVietnamese(input).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function buildVietQrImageUrl(p: {
  bankBin: string; accountNumber: string; accountName: string; amount: number; paymentRef: string;
}): string {
  const addInfo = sanitizeTransferText(`GOMBILL ${p.paymentRef}`);
  const qs = new URLSearchParams({
    amount: String(p.amount),
    addInfo,
    accountName: sanitizeTransferText(p.accountName, 50),
  });
  // URLSearchParams mã hóa khoảng trắng thành '+'; đổi sang %20 cho tương thích tối đa
  return `https://img.vietqr.io/image/${p.bankBin}-${p.accountNumber}-compact2.png?${qs.toString().replace(/\+/g, '%20')}`;
}
```

> Giới hạn 25 ký tự cho nội dung chuyển khoản là mức an toàn thường dùng để không bị một số ngân hàng cắt bớt — cần kiểm chứng lại với tài liệu VietQR/Napas khi tích hợp. `paymentRef` dùng bảng chữ Crockford Base32 (không có I, L, O, U) để người dùng đọc không nhầm.
