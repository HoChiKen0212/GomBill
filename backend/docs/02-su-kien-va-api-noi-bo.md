# BE-02 — CATALOG SỰ KIỆN & API NỘI BỘ — GomBill Backend

> API công khai (qua Cloud API Gateway) mà FE sử dụng: [docs/03-hop-dong-api.md](../../docs/03-hop-dong-api.md). Tài liệu này mô tả những gì **chỉ các service** thấy.

## 1. Endpoint nội bộ (không qua Gateway)

| Service | Endpoint | Gọi bởi | Mục đích |
|---|---|---|---|
| tất cả | `POST /internal/events` | Pub/Sub push (OIDC) | Nhận sự kiện. |
| ledger | `POST /internal/jobs/reconcile` | Cloud Scheduler (hằng đêm) | Đối soát số dư: tính lại từ `expenseSnapshots` + `settlements`, so sánh, cảnh báo. |
| notification | `POST /internal/jobs/auto-reminders` | Cloud Scheduler 09:00 ICT | Nhắc nợ tự động (BR-16, BR-17). |
| outbox-relay | quét outbox | Cloud Scheduler mỗi 5 phút | Publish các sự kiện bị sót. |

Mọi endpoint `/internal/*` kiểm tra OIDC token của service account được phép; không đi qua Gateway.

---

## 2. Catalog sự kiện (Pub/Sub · CloudEvents 1.0)

### 2.1. Envelope

```json
{
  "specversion": "1.0",
  "id": "01JF4B9X2K...",                 // ULID, dùng để khử trùng lặp
  "type": "gombill.expense.created.v1",
  "source": "/services/expense",
  "subject": "groups/01JF3Q.../expenses/01JF4B...",
  "time": "2026-12-13T12:35:00Z",
  "datacontenttype": "application/json",
  "groupid": "01JF3Q...",                 // extension, cũng dùng làm ordering key
  "traceparent": "00-4bf92f35...-00f067aa0ba902b7-01",
  "data": { }
}
```

Quy tắc: tên sự kiện ở thì quá khứ; có hậu tố phiên bản `.v1`; chỉ thêm trường (không đổi nghĩa/xóa trường) trong cùng phiên bản; payload **tự đủ thông tin** để consumer không phải gọi ngược lại service phát.

### 2.2. Danh sách sự kiện

| Type | Topic | Payload chính (`data`) | Consumer |
|---|---|---|---|
| `gombill.user.registered.v1` | identity.events | `uid, fullName` | group (bản sao `userProfiles`), notification |
| `gombill.user.profile_updated.v1` | identity.events | `uid, fullName, avatarPath` | group |
| `gombill.user.payment_account_updated.v1` | identity.events | `uid, bankBin, bankShortName, accountNumber, accountName` *(null nếu gỡ)* | ledger |
| `gombill.user.deleted.v1` | identity.events | `uid` | group, notification, ledger |
| `gombill.group.created.v1` | group.events | `<snapshot>` | expense, ledger, notification |
| `gombill.group.updated.v1` | group.events | `<snapshot>` | expense, ledger, notification |
| `gombill.group.archived.v1` | group.events | `<snapshot>` | expense, ledger, notification |
| `gombill.group.member_joined.v1` | group.events | `<snapshot>` + `memberId, userId, displayName` | expense, ledger, notification |
| `gombill.group.guest_added.v1` | group.events | `<snapshot>` + `memberId, displayName` | expense, ledger, notification |
| `gombill.group.guest_claimed.v1` | group.events | `<snapshot>` + `memberId, userId` | expense, ledger, notification |
| `gombill.group.member_updated.v1` *(bổ sung khi dựng code)* | group.events | `<snapshot>` + `memberId` — đổi tên hiển thị / quyền Admin | expense, ledger, notification |
| `gombill.group.member_removed.v1` | group.events | `<snapshot>` + `memberId, userId?` | expense, ledger, notification |
| `gombill.expense.created.v1` | expense.events | `groupId, expenseId, version, title, totalAmount, paidBy, splits[], createdBy, updatedBy` | ledger, notification |
| `gombill.expense.updated.v1` | expense.events | như trên + `previousVersion` | ledger, notification |
| `gombill.expense.deleted.v1` | expense.events | `groupId, expenseId, version, title, deletedBy, participantIds[]` | ledger, notification |
| `gombill.settlement.requested.v1` | ledger.events | `groupId, settlementId, from, to, amount, method` (`VIETQR`, hoặc `CASH` khi người nợ ghi nhận tiền mặt cho chủ nợ là User) | notification |
| `gombill.settlement.confirmed.v1` | ledger.events | `groupId, settlementId, from, to, amount, method, recordedBy?` | notification |
| `gombill.settlement.rejected.v1` | ledger.events | `groupId, settlementId, from, to, amount, reason` | notification |
| `gombill.settlement.cancelled.v1` | ledger.events | `groupId, settlementId, from, to, amount` | notification |
| `gombill.ledger.balances_updated.v1` | ledger.events | `groupId, version, net{memberId:amount}, suggestions[{from,to,amount}], debtSince{memberId:iso}, pending[]` | notification (projection `openDebts`) |
| `gombill.ledger.member_balance_changed.v1` | ledger.events | `groupId, memberId, net, hasPending` | group (chặn rời nhóm — BR-14) |
| `gombill.notification.reminder_sent.v1` | notification.events | `groupId, from, to, kind: MANUAL\|AUTO` | *(phân tích)* |

> `<snapshot>` = `groupId, name, archived, version, memberUids[], members{memberId: {userId, displayName, role, status, order}}`. **Mọi** sự kiện `group.*` mang ảnh chụp đầy đủ này để consumer **ghi đè** bản sao (`groupAccess`, `memberDirectory`) theo `version` thay vì cộng/trừ — tránh sai lệch khi sự kiện đến trễ hoặc bị xử lý lại, và để expense/ledger/notification luôn có tên + thứ tự thành viên (thứ tự dùng cho chia dư BR-05).
>
> Schema chuẩn của từng sự kiện nằm ở `backend/packages/contracts/src/events.ts` (zod); bảng này là bản tóm tắt.

### 2.3. Ma trận phát/nhận

| Phát \ Nhận | identity | group | expense | ledger | notification |
|---|:-:|:-:|:-:|:-:|:-:|
| identity | — | ✔ | | ✔ | ✔ |
| group | | — | ✔ | ✔ | ✔ |
| expense | | | — | ✔ | ✔ |
| ledger | | ✔ | | — | ✔ |
| notification | | | | | — |

Không có vòng phụ thuộc đồng bộ; vòng `group ⇄ ledger` là bất đồng bộ và chỉ phục vụ kiểm tra BR-14 (group-service đọc projection số dư cục bộ của chính nó trước khi cho rời nhóm).
