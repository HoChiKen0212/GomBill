# BE-01 — KIẾN TRÚC MICROSERVICE — GomBill Backend

> Đầu vào: [docs/01-phan-tich-nghiep-vu.md](../../docs/01-phan-tich-nghiep-vu.md). Tài liệu này mô tả cách phân rã hệ thống thành các service, cách chúng giao tiếp và cách tận dụng Firebase/Google Cloud.
> Phần FE cần biết (API, dữ liệu realtime, push) được tóm lại trong [docs/03](../../docs/03-hop-dong-api.md) và [docs/04](../../docs/04-hop-dong-realtime-va-thong-bao.md).

## 1. Các quyết định kiến trúc (ADR tóm tắt)

| ADR | Quyết định | Lý do | Đánh đổi |
|---|---|---|---|
| **ADR-01** | Chạy service bằng **Node.js 24 LTS + TypeScript + NestJS**, đóng gói container, triển khai trên **Cloud Run**. | Cùng ngôn ngữ với app (Expo/TS) → dùng chung kiểu dữ liệu và thư viện tính toán; Cloud Run scale về 0, trả tiền theo request, cùng hạ tầng Google với Firebase. | Có cold start (~1–2s) — giảm bằng `min-instances=1` cho service quan trọng khi lên production. |
| **ADR-02** | **Firebase Authentication** là nhà cung cấp danh tính duy nhất. Service xác thực bằng **Firebase ID token**. | Đúng với SRS, không cần tự làm auth service. | Phụ thuộc Firebase; chấp nhận được với MVP. |
| **ADR-03** | **Mỗi service sở hữu một Firestore *named database* riêng** (`identity-db`, `group-db`, `expense-db`, `ledger-db`, `notification-db`). Không service nào đọc/ghi database của service khác. | Đảm bảo nguyên tắc "database per service"; tách biệt quyền IAM; dễ tách project sau này. | Hạn mức miễn phí của Firestore chỉ áp cho database `(default)`; chi phí thêm rất nhỏ ở quy mô MVP. Phương án rẻ hơn xem mục 10. |
| **ADR-04** | **CQRS rút gọn:** *ghi* qua REST API của service; *đọc realtime* trực tiếp từ Firestore bằng `onSnapshot`, với security rules **chỉ cho đọc** đối với thành viên nhóm. | Giữ được trải nghiệm realtime mà SRS cần, mà không phải tự viết WebSocket; mọi quy tắc nghiệp vụ được thực thi ở backend (khắc phục G1, G2). | App mất khả năng ghi offline (G16). |
| **ADR-05** | Giao tiếp giữa các service **bất đồng bộ qua Cloud Pub/Sub**, định dạng **CloudEvents**, dùng **Transactional Outbox**. Hạn chế tối đa gọi đồng bộ service-to-service. | Service độc lập khi một service khác lỗi; không mất sự kiện khi Pub/Sub chập chờn. | Tính nhất quán cuối (eventual consistency): số dư cập nhật sau khoản chi khoảng 1–3 giây. |
| **ADR-06** | Mỗi service giữ **bản sao cục bộ (local replica)** những dữ liệu nó cần từ service khác (vd danh sách thành viên, thông tin ngân hàng), được cập nhật qua sự kiện. | Tránh gọi chéo đồng bộ; security rules của mỗi database tự kiểm tra quyền thành viên. | Dữ liệu trùng lặp; cần consumer idempotent. |
| **ADR-07** | **Google Cloud API Gateway** đứng trước các service, kiểm tra Firebase ID token; Cloud Run chỉ nhận request từ Gateway (IAM invoker). | Một điểm vào duy nhất, chặn request không có token trước khi tới service. | Thêm một thành phần cấu hình (OpenAPI). Service vẫn xác thực lại token (defense-in-depth). |
| **ADR-08** | **Monorepo** (pnpm workspaces + Turborepo), dùng chung các gói `domain-core`, `contracts`, `platform`. | Một người làm backend → giảm chi phí đồng bộ phiên bản; app mobile (thư mục `frontend/`) import `domain-core` để xem trước phép chia. | Cần kỷ luật: service không import code nội bộ của service khác. |

---

## 2. Sơ đồ tổng thể

```mermaid
flowchart LR
    subgraph Client["📱 Mobile App (Expo + TS)"]
        UI[Màn hình]
        FSDK[Firestore SDK<br/>chỉ đọc realtime]
        ASDK[Firebase Auth SDK]
    end

    ASDK -- đăng nhập --> FAUTH[(Firebase Auth)]
    UI -- REST + ID token --> GW[Cloud API Gateway]

    subgraph CloudRun["☁️ Cloud Run (mỗi service 1 container)"]
        IDS[identity-service]
        GRS[group-service]
        EXS[expense-service]
        LGS[ledger-service]
        NTS[notification-service]
    end

    GW --> IDS & GRS & EXS & LGS & NTS

    IDS --- IDDB[(identity-db)]
    GRS --- GRDB[(group-db)]
    EXS --- EXDB[(expense-db)]
    LGS --- LGDB[(ledger-db)]
    NTS --- NTDB[(notification-db)]

    EXS -- signed URL --> GCS[(Cloud Storage<br/>ảnh hóa đơn)]

    IDDB & GRDB & EXDB & LGDB & NTDB -. outbox trigger .-> RELAY[outbox-relay<br/>Cloud Functions]
    RELAY --> PS{{Cloud Pub/Sub}}
    PS --> IDS & GRS & EXS & LGS & NTS

    SCH[Cloud Scheduler] -- OIDC --> NTS
    SCH -- OIDC --> LGS
    NTS --> EXPO[Expo Push API]
    IDS --> VQ[VietQR Banks API]

    FSDK -. onSnapshot .-> GRDB & EXDB & LGDB & NTDB
```

---

## 3. Phân rã service (Bounded Contexts)

| Service | Trách nhiệm | Dữ liệu sở hữu | Phát sự kiện | Lắng nghe sự kiện |
|---|---|---|---|---|
| **identity-service** | Hồ sơ người dùng; tài khoản ngân hàng nhận tiền; danh sách ngân hàng (cache từ VietQR); xóa tài khoản. | `users`, `paymentAccounts`, `banks` | `user.registered`, `user.profile_updated`, `user.payment_account_updated`, `user.deleted` | — |
| **group-service** | Nhóm, thành viên, guest, mã mời, link nhận hồ sơ guest, phân quyền Admin. | `groups`, `inviteCodes`, `guestClaims` | `group.created`, `group.updated`, `group.archived`, `group.member_joined`, `group.guest_added`, `group.guest_claimed`, `group.member_removed` | `user.profile_updated` (cập nhật tên hiển thị), `ledger.member_balance_changed` (biết ai còn nợ để chặn rời nhóm) |
| **expense-service** | Khoản chi, phép chia (BR-01→06), ảnh hóa đơn, lịch sử phiên bản. | `expenses`, `expenseHistory`, `groupAccess` (replica) | `expense.created`, `expense.updated`, `expense.deleted` | `group.*` (replica thành viên) |
| **ledger-service** | Số dư ròng & tạm tính, rút gọn nợ, tất toán 2 bước, sinh nội dung VietQR, job đối soát. | `balances`, `expenseSnapshots`, `settlements`, `paymentProfiles` (replica), `groupAccess` (replica) | `settlement.requested`, `settlement.confirmed`, `settlement.rejected`, `settlement.cancelled`, `ledger.balances_updated`, `ledger.member_balance_changed` | `expense.*`, `group.*`, `user.payment_account_updated` |
| **notification-service** | Đăng ký thiết bị/push token, gửi push qua Expo, hộp thư thông báo, nhắc nợ thủ công & tự động, tùy chọn thông báo. | `devices`, `inbox`, `preferences`, `reminderLog`, `openDebts` (projection), `groupAccess` (replica) | `notification.reminder_sent` | Hầu hết sự kiện nghiệp vụ (để quyết định gửi gì cho ai) |
| **outbox-relay** *(hạ tầng)* | Đọc document mới trong collection `outbox` của từng database và publish lên Pub/Sub. | — | — | — |

### 3.1. Vì sao chia như vậy
- **Ledger tách khỏi Expense**: số dư phụ thuộc cả khoản chi lẫn tất toán. Gom toàn bộ "tiền đã chuyển động" vào một service giúp bất biến *tổng = 0* được kiểm tra trong **một transaction duy nhất** của một database.
- **VietQR nằm trong Ledger** (không tách Payment Service riêng): QR chỉ là chuỗi URL được sinh từ (thông tin ngân hàng chủ nợ + số tiền gợi ý + mã tham chiếu). Cả ba thứ Ledger đều đã có. Nếu sau này có đối soát ngân hàng thật thì mới tách `payment-service`.
- **Notification là "người nghe" thuần túy**: không service nào phải biết push token hay quy tắc tần suất.

---

## 4. Mô hình giao tiếp

### 4.1. Đồng bộ (REST qua Gateway)
- Client → Gateway → Service. Chuẩn: JSON, lỗi theo **RFC 9457 Problem Details**, header `Idempotency-Key` cho mọi lệnh tạo, `If-Match` (version) cho lệnh sửa. Chi tiết ở [docs/03-hop-dong-api.md](../../docs/03-hop-dong-api.md).
- **Không có gọi đồng bộ giữa các service** trong luồng nghiệp vụ chính.

### 4.2. Bất đồng bộ (Pub/Sub)
- Mỗi service có **1 topic** cho sự kiện của mình: `identity.events`, `group.events`, `expense.events`, `ledger.events`, `notification.events`.
- Mỗi consumer có **subscription riêng** dạng *push* tới endpoint nội bộ `POST /internal/events` của service (Cloud Run, xác thực OIDC), kèm **dead-letter topic** sau 5 lần thử lại.
- **Ordering key = `groupId`** cho `group.events`, `expense.events`, `ledger.events` để giữ thứ tự trong cùng một nhóm.
- Consumer **idempotent**: lưu `processedEvents/{eventId}` trong cùng transaction với thay đổi; với sự kiện khoản chi, bỏ qua nếu `version` nhận được ≤ version đã xử lý.
- Catalog sự kiện: [02-su-kien-va-api-noi-bo.md](02-su-kien-va-api-noi-bo.md).

### 4.3. Transactional Outbox với Firestore

```mermaid
sequenceDiagram
    participant S as Service
    participant DB as Firestore (DB của service)
    participant R as outbox-relay (Firestore trigger)
    participant P as Pub/Sub
    S->>DB: Transaction: ghi aggregate + outbox/{eventId}
    DB-->>R: onDocumentCreated(outbox/{eventId})
    R->>P: publish(topic, event, orderingKey=groupId)
    R->>DB: cập nhật outbox/{eventId}.publishedAt
    Note over R,P: Lỗi → trigger retry; job quét outbox chưa publish mỗi 5 phút làm lưới an toàn
```

### 4.4. Đọc realtime (phía client)
- App kết nối tới các named database cần thiết: `group-db` (danh sách nhóm), `expense-db` (khoản chi), `ledger-db` (số dư, tất toán), `notification-db` (hộp thư), `identity-db` (hồ sơ của chính mình).
- Security rules của mỗi database dựa vào `groupAccess/{groupId}.memberUids` — bản sao danh sách thành viên mà service đó tự duy trì từ sự kiện `group.*`. Xem [03-du-lieu-va-thuat-toan.md](03-du-lieu-va-thuat-toan.md).

---

## 5. Các luồng nghiệp vụ chính

### 5.1. Thêm khoản chi → cập nhật số dư → thông báo

```mermaid
sequenceDiagram
    autonumber
    actor A as Người dùng A
    participant GW as API Gateway
    participant EX as expense-service
    participant LG as ledger-service
    participant NT as notification-service
    participant PS as Pub/Sub
    A->>GW: POST /v1/groups/{g}/receipts:upload-url
    GW->>EX: (ID token hợp lệ)
    EX-->>A: signedUrl + receiptPath
    A->>A: Upload ảnh trực tiếp lên Cloud Storage
    A->>GW: POST /v1/groups/{g}/expenses (Idempotency-Key)
    GW->>EX: chuyển tiếp
    EX->>EX: Kiểm tra thành viên (groupAccess), tính splits (BR-05)
    EX->>EX: Tx: expenses/{id} v1 + outbox(expense.created)
    EX-->>A: 201 Created
    PS-->>LG: expense.created
    LG->>LG: Tx: delta số dư, kiểm tra Σ=0, tính lại gợi ý
    LG->>LG: + outbox(ledger.balances_updated)
    PS-->>NT: expense.created
    NT->>NT: Gửi push cho người có phần chia (trừ A)
    Note over A: App thấy khoản chi (expense-db)<br/>và số dư mới (ledger-db) qua onSnapshot
```

### 5.2. Thanh toán VietQR — tất toán 2 bước

```mermaid
sequenceDiagram
    autonumber
    actor D as Người nợ
    actor C as Chủ nợ
    participant LG as ledger-service
    participant NT as notification-service
    D->>LG: GET /v1/groups/{g}/payment-qr?to=C&amount=200000
    LG->>LG: Kiểm tra gợi ý D→C ≥ amount; đọc paymentProfiles/C
    LG-->>D: qrImageUrl, paymentRef, addInfo "GOMBILL K7Q2M9XA"
    D->>D: Mở app ngân hàng, quét QR, chuyển tiền
    D->>LG: POST /v1/groups/{g}/settlements {paymentRef, to, amount}
    LG->>LG: Tx: settlements/{paymentRef}=PENDING, số dư tạm tính cập nhật
    LG-->>D: 201 (bấm lại → 200, cùng bản ghi)
    LG-)NT: settlement.requested
    NT->>C: Push "D báo đã chuyển 200.000đ"
    C->>LG: POST .../settlements/{paymentRef}:confirm
    LG->>LG: Tx: CONFIRMED, cập nhật số dư ròng, kiểm tra Σ=0
    LG-)NT: settlement.confirmed
    NT->>D: Push "C đã xác nhận nhận tiền"
```

### 5.3. Nhận hồ sơ guest

```mermaid
sequenceDiagram
    autonumber
    actor AD as Admin
    actor U as Người dùng mới (C)
    participant GR as group-service
    participant PS as Pub/Sub
    AD->>GR: POST /v1/groups/{g}/members/{mem_03}/claim-links
    GR-->>AD: link https://gombill.app/claim/{token} (1 lần, 7 ngày)
    AD->>U: Gửi link qua Zalo/Messenger
    U->>GR: POST /v1/guest-claims:accept {token}
    GR->>GR: Tx: mem_03.userId = uid_C, status ACTIVE, memberUids += uid_C, token USED
    GR-)PS: group.guest_claimed {groupId, memberId: mem_03, userId: uid_C}
    PS-->>PS: expense/ledger/notification cập nhật groupAccess → C thấy toàn bộ lịch sử
```

> Vì mọi nghiệp vụ tiền dùng `memberId` (không dùng `uid`), việc nhận hồ sơ **không phải sửa** bất kỳ khoản chi hay số dư nào — chỉ cập nhật quyền truy cập.

### 5.4. Nhắc nợ tự động

```mermaid
sequenceDiagram
    participant SCH as Cloud Scheduler (09:00 ICT)
    participant NT as notification-service
    participant EXPO as Expo Push API
    SCH->>NT: POST /internal/jobs/auto-reminders (OIDC)
    NT->>NT: Quét openDebts: tồn tại ≥ 3 ngày, ≥ 1.000đ,<br/>chưa nhắc trong 3 ngày, người nợ không tắt nhắc
    NT->>EXPO: Gửi theo lô (≤ 100 thông báo/request)
    NT->>NT: Ghi reminderLog, xử lý receipt, xóa token DeviceNotRegistered
```

`openDebts` là projection mà notification-service tự dựng từ sự kiện `ledger.balances_updated` (chứa danh sách gợi ý chuyển tiền mới nhất của nhóm).

---

## 6. Bảo mật

| Lớp | Biện pháp |
|---|---|
| **Xác thực người dùng** | Firebase ID token (JWT). Gateway kiểm tra chữ ký & `aud`; service kiểm tra lại bằng `firebase-admin` (middleware dùng chung trong `packages/platform`). |
| **Phân quyền nghiệp vụ** | Mỗi service kiểm tra quyền thành viên/Admin dựa trên `groupAccess` của chính nó. Không tin bất kỳ `memberId` nào client gửi lên mà không đối chiếu với `uid`. |
| **Service-to-service** | Cloud Run `--no-allow-unauthenticated`; chỉ service account của Gateway, Pub/Sub push và Scheduler được cấp `roles/run.invoker`. Endpoint `/internal/*` kiểm tra OIDC token. |
| **Dữ liệu** | Mỗi service có service account riêng, chỉ được cấp quyền trên database của mình (IAM condition theo database). Client: `allow write: if false` ở mọi database. |
| **Bí mật** | Expo access token, khóa ký link nhận hồ sơ… lưu trong **Secret Manager**. |
| **Lưu trữ file** | Bucket ảnh hóa đơn ở chế độ private; upload/download qua **signed URL** ngắn hạn (10 phút) do expense-service cấp sau khi kiểm tra thành viên. |
| **Chống lạm dụng** | Rate limit theo `uid` ở Gateway/service; BR-15 giới hạn nhắc nợ; App Check (Firebase) cho app mobile ở giai đoạn sau MVP. |

---

## 7. Hạ tầng & môi trường

| Môi trường | Mục đích | Ghi chú |
|---|---|---|
| `local` | Phát triển | **Firebase Emulator Suite** (Auth, Firestore, Pub/Sub, Functions, Storage); chạy service bằng `pnpm dev`. |
| `dev` | Tích hợp liên tục | Project Firebase `gombill-dev`; tự triển khai khi merge vào `main`. FE dùng môi trường này để ghép. |
| `prod` | Phát hành | Project `gombill-prod`; triển khai theo tag; `min-instances=1` cho ledger & expense. |

- **IaC:** Terraform cho Pub/Sub, Cloud Run, Scheduler, IAM, named databases; `firebase.json` cho rules & indexes.
- **CI/CD:** GitHub Actions → lint, test (có emulator), build image → Artifact Registry → `gcloud run deploy`. Turborepo chỉ build/deploy service bị ảnh hưởng.
- **Region:** `asia-southeast1` (Singapore) cho Cloud Run, Firestore, Pub/Sub — gần người dùng Việt Nam nhất.

---

## 8. Khả năng quan sát (Observability)

- Log JSON có cấu trúc (pino) → Cloud Logging, luôn kèm `traceId`, `uid`, `groupId`, `eventId`.
- Lan truyền trace qua header `traceparent` và thuộc tính sự kiện Pub/Sub → Cloud Trace (OpenTelemetry).
- Cảnh báo: DLQ có message; tỉ lệ lỗi 5xx > 2%; job đối soát số dư phát hiện lệch; outbox tồn > 5 phút chưa publish.

---

## 9. Xử lý lỗi & tính nhất quán

| Tình huống | Cách xử lý |
|---|---|
| Ledger đang lỗi khi có khoản chi mới | Khoản chi vẫn tạo thành công; sự kiện nằm trong Pub/Sub và được xử lý lại khi ledger hoạt động. App hiển thị "Đang cập nhật số dư…" nếu `balances.lastExpenseVersionAt` cũ hơn khoản chi mới nhất. |
| Sự kiện tới sai thứ tự | Ordering key theo `groupId`; với khoản chi so sánh `version`. |
| Sự kiện tới 2 lần | `processedEvents/{eventId}` trong cùng transaction. |
| Số dư lệch do bug | Job đối soát hằng đêm (Scheduler → ledger) tính lại từ `expenseSnapshots` + `settlements`, so sánh, ghi log và cảnh báo; có endpoint quản trị để tính lại. |
| Hai người cùng sửa một khoản chi | `If-Match: <version>`; người thứ hai nhận `412 Precondition Failed` và phải tải lại. |

---

## 10. Góc nhìn thực tế cho MVP 4 tuần (một người làm backend)

Năm service + gateway + relay là khối lượng đáng kể cho một người trong 4 tuần. Để vẫn giữ kiến trúc microservice mà không trễ hạn, mình đề xuất:

1. **Giữ ranh giới, linh hoạt đơn vị triển khai.** Code được tổ chức đúng 5 service trong monorepo ngay từ đầu, mỗi service có database và topic riêng. Nếu bị gấp, có thể tạm gộp `identity` + `group` vào một container (cùng một tiến trình, hai module) mà không phá ranh giới dữ liệu; tách ra sau chỉ là thay đổi triển khai.
2. **Tiết kiệm chi phí Firestore:** nếu muốn tận dụng hạn mức miễn phí, có thể dùng chung database `(default)` với quy ước tiền tố collection theo service (`exp_expenses`, `lgr_balances`…) và lint rule cấm import chéo. Đánh đổi: mất tách biệt IAM ở mức database. Khuyến nghị vẫn là named database (ADR-03).
3. **Ưu tiên theo giá trị:** ledger-service (thuật toán + tất toán) là trái tim của sản phẩm — cần test kỹ nhất. Notification có thể bắt đầu đơn giản (chỉ push khi có sự kiện) rồi mới thêm nhắc tự động ở tuần 4.
