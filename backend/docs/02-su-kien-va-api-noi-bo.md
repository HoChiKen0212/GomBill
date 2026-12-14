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
| `gombill.user.registered.v1` | identity.events | `uid, fullName` | notification |
| `gombill.user.profile_updated.v1` | identity.events | `uid, fullName, avatarPath` | group |
| `gombill.user.payment_account_updated.v1` | identity.events | `uid, bankBin, bankShortName, accountNumber, accountName` *(null nếu gỡ)* | ledger |
| `gombill.user.deleted.v1` | identity.events | `uid` | group, notification, ledger |
| `gombill.group.created.v1` | group.events | `groupId, name, members[]` | expense, ledger, notification |
| `gombill.group.updated.v1` | group.events | `groupId, name, version` | notification |
| `gombill.group.archived.v1` | group.events | `groupId` | expense, ledger, notification |
| `gombill.group.member_joined.v1` | group.events | `groupId, memberId, userId, displayName, memberUids[]` | expense, ledger, notification |
| `gombill.group.guest_added.v1` | group.events | `groupId, memberId, displayName` | expense, ledger |
| `gombill.group.guest_claimed.v1` | group.events | `groupId, memberId, userId, memberUids[]` | expense, ledger, notification |
| `gombill.group.member_removed.v1` | group.events | `groupId, memberId, userId?, memberUids[]` | expense, ledger, notification |
| `gombill.expense.created.v1` | expense.events | `groupId, expenseId, version, title, totalAmount, paidBy, splits[], createdBy` | ledger, notification |
| `gombill.expense.updated.v1` | expense.events | như trên + `previousVersion` | ledger, notification |
| `gombill.expense.deleted.v1` | expense.events | `groupId, expenseId, version, deletedBy` | ledger, notification |
| `gombill.settlement.requested.v1` | ledger.events | `groupId, settlementId, from, to, amount, method` | notification |
| `gombill.settlement.confirmed.v1` | ledger.events | `groupId, settlementId, from, to, amount, recordedBy?` | notification |
| `gombill.settlement.rejected.v1` | ledger.events | `groupId, settlementId, from, to, amount, reason` | notification |
| `gombill.settlement.cancelled.v1` | ledger.events | `groupId, settlementId, from, to` | notification |
| `gombill.ledger.balances_updated.v1` | ledger.events | `groupId, version, net{memberId:amount}, suggestions[{from,to,amount,since}]` | notification (projection `openDebts`) |
| `gombill.ledger.member_balance_changed.v1` | ledger.events | `groupId, memberId, net, hasPending` | group (chặn rời nhóm — BR-14) |
| `gombill.notification.reminder_sent.v1` | notification.events | `groupId, from, to, kind: MANUAL\|AUTO` | *(phân tích)* |

> Các sự kiện về thành viên luôn mang đủ `memberUids[]` mới nhất để consumer **ghi đè** `groupAccess` thay vì cộng/trừ — tránh sai lệch khi sự kiện bị xử lý lại.

### 2.3. Ma trận phát/nhận

| Phát \ Nhận | identity | group | expense | ledger | notification |
|---|:-:|:-:|:-:|:-:|:-:|
| identity | — | ✔ | | ✔ | ✔ |
| group | | — | ✔ | ✔ | ✔ |
| expense | | | — | ✔ | ✔ |
| ledger | | ✔ | | — | ✔ |
| notification | | | | | — |

Không có vòng phụ thuộc đồng bộ; vòng `group ⇄ ledger` là bất đồng bộ và chỉ phục vụ kiểm tra BR-14 (group-service đọc projection số dư cục bộ của chính nó trước khi cho rời nhóm).
