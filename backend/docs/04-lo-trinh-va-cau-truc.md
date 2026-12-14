# BE-04 — CẤU TRÚC CODE, LỘ TRÌNH & KIỂM THỬ — GomBill Backend

## 1. Cấu trúc thư mục `backend/`

```text
backend/
├── apps/
│   ├── identity-service/          # NestJS · Cloud Run
│   │   ├── src/
│   │   │   ├── api/               # controllers, DTO (zod từ packages/contracts)
│   │   │   ├── application/       # use case: UpdatePaymentAccount, ...
│   │   │   ├── domain/            # entity, rule thuần
│   │   │   ├── infrastructure/    # repository Firestore, client VietQR
│   │   │   ├── events/            # handler sự kiện (đăng ký vào POST /internal/events)
│   │   │   ├── app.module.ts
│   │   │   └── main.ts
│   │   ├── test/
│   │   └── .env.example
│   ├── group-service/
│   ├── expense-service/
│   ├── ledger-service/
│   ├── notification-service/
│   └── outbox-relay/              # Cloud Functions 2nd gen: trigger outbox mỗi database + quét định kỳ
├── packages/
│   ├── domain-core/               # chia tiền, số dư, simplifyDebts, VietQR — frontend/ cũng import
│   ├── contracts/                 # zod schema cho REST + sự kiện CloudEvents + ROUTES (nguồn sinh OpenAPI)
│   ├── platform/                  # auth guard, Firestore client theo database, outbox,
│   │                              # consumer idempotent, idempotency-key, logger, problem+json, bootstrap
│   └── testing/                   # helper emulator, factory dữ liệu mẫu
├── infra/
│   ├── firestore/                 # *.rules, *.indexes.json cho từng database
│   ├── gateway/                   # SINH TỪ contracts (pnpm gen:openapi):
│   │   ├── openapi.yaml           #   OpenAPI 3.1 — FE sinh type từ file này
│   │   └── api-config.yaml        #   Swagger 2.0 — cấu hình Cloud API Gateway (x-google-backend)
│   ├── hosting/                   # trang /join, /claim + file xác minh App Links / Universal Links
│   ├── storage.rules
│   └── terraform/                 # Pub/Sub, Cloud Run, Scheduler, IAM, named databases, API Gateway
├── scripts/                       # dev-gateway (giả lập Gateway local), setup-local-pubsub
├── Dockerfile                     # dùng chung cho 5 service: --build-arg SERVICE=<tên>
├── firebase.json                  # emulator + deploy rules/indexes/functions/hosting
├── tsconfig.base.json
└── README.md
```

`pnpm-workspace.yaml` và `turbo.json` đặt ở gốc repo để `frontend/` dùng được `@gombill/domain-core` và `@gombill/contracts` qua `workspace:*`.

**Quy tắc phụ thuộc** (kiểm tra bằng `pnpm check:boundaries` — script không phụ thuộc thư viện ở `scripts/check-boundaries.mjs`, chạy trong CI):
- `apps/*` được import `packages/*`; **không** import lẫn nhau.
- `packages/domain-core` không import gì ngoài thư viện chuẩn.
- `api/` không chạm Firestore SDK; chỉ `outbox-relay` dùng Pub/Sub SDK (service phát sự kiện qua outbox trong transaction).
- `frontend/` chỉ được import `domain-core` và `contracts`, không import `platform` hay code trong `apps/`.

---

## 2. Lộ trình 4 tuần (phần backend)

| Tuần | Mục tiêu | Đầu ra cụ thể | Điều kiện hoàn thành |
|---|---|---|---|
| **1 — Nền móng** | Khung monorepo chạy được end-to-end trên emulator. | `packages/platform` (auth, outbox, consumer, problem+json), `packages/contracts`, `packages/domain-core` (chia tiền + test); **identity-service** đầy đủ; **group-service**: tạo nhóm, mã mời, tham gia, guest; outbox-relay; CI chạy test với emulator. | Tạo nhóm → sự kiện `group.created` tới được một consumer giả lập trên emulator. |
| **2 — Khoản chi & Số dư** | Luồng "thêm khoản chi → số dư realtime". | **expense-service** (CRUD, signed URL, history); **ledger-service** phần số dư + `simplifyDebts`; security rules + indexes; triển khai lên `gombill-dev`. | App mobile thêm khoản chi và thấy số dư cập nhật trên máy khác. Test thuộc tính cho domain-core xanh. |
| **3 — Thanh toán** | Tất toán 2 bước & VietQR. | Ledger: `payment-qr`, settlements (PENDING/CONFIRMED/REJECTED/CANCELLED/record); BR-09, BR-11, BR-13b; nhận hồ sơ guest; **notification-service** bản cơ bản (đăng ký thiết bị, push theo sự kiện). | Quét QR bằng app ngân hàng thật thấy đúng số tiền & nội dung; xác nhận làm số dư về 0. |
| **4 — Nhắc nợ & Ổn định** | Hoàn thiện & phát hành. | Nhắc thủ công (BR-15), nhắc tự động + Scheduler (BR-16, BR-17), hộp thư, job đối soát; Gateway + IAM production; dashboard log/cảnh báo; kiểm thử E2E; triển khai `gombill-prod`. | Toàn bộ AC trong tài liệu 01 đạt; DLQ trống sau 24h chạy thử. |

Lịch đặt cạnh phần frontend: [docs/05-quy-trinh-phoi-hop.md](../../docs/05-quy-trinh-phoi-hop.md).

### 2.1. Thứ tự ưu tiên khi bị trễ (cắt từ dưới lên)
1. *(Bắt buộc)* Khoản chi, số dư, gợi ý, tất toán 2 bước, VietQR.
2. *(Bắt buộc)* Push khi có tất toán cần xác nhận.
3. Nhận hồ sơ guest *(có thể tạm thay bằng Admin đổi tên guest và mời lại)*.
4. Nhắc nợ tự động *(giữ nhắc thủ công)*.
5. Lịch sử phiên bản khoản chi, hộp thư thông báo, job đối soát.

---

## 3. Backlog Epic → Story → Service

| Epic | Story | Service | Tuần |
|---|---|---|---|
| A. Tài khoản | US-01 | identity | 1 |
| B. Nhóm | US-02, US-03, US-04 | group | 1 |
| B. Nhóm | US-05 (nhận hồ sơ guest) | group (+ consumer ở expense/ledger/notification) | 3 |
| C. Khoản chi | US-06, US-07 | expense, ledger | 2 |
| D. Công nợ | US-08 | ledger | 2 |
| D. Thanh toán | US-09, US-10, US-11 | ledger, notification | 3 |
| E. Nhắc nợ | US-12 | notification | 4 |
| E. Thông báo | US-13 | notification | 3–4 |

---

## 4. Chiến lược kiểm thử

| Tầng | Công cụ | Phạm vi |
|---|---|---|
| Unit + property-based | Vitest + fast-check | `domain-core`: chia tiền, số dư, simplifyDebts, VietQR. Mục tiêu độ phủ ≥ 95%. |
| Tích hợp service | Vitest + Firebase Emulator | Repository, transaction, outbox, consumer idempotent (gửi cùng sự kiện 2 lần, gửi sai thứ tự). |
| Security rules | `@firebase/rules-unit-testing` | Người ngoài nhóm không đọc được; mọi lệnh ghi từ client bị từ chối. |
| Hợp đồng | Schema zod trong `contracts` | Producer/consumer cùng dùng một schema; test serialize/parse cho mỗi sự kiện. |
| E2E | Script gọi API trên emulator | Kịch bản: 3 người (1 guest) đi ăn → 4 khoản chi → thanh toán → xác nhận → số dư về 0. |

---

## 5. Sổ đăng ký rủi ro

| # | Rủi ro | Khả năng | Ảnh hưởng | Giảm thiểu |
|---|---|---|---|---|
| R1 | Khối lượng microservice quá lớn cho 1 người trong 4 tuần. | Cao | Cao | Ưu tiên theo mục 2.1; dồn hạ tầng dùng chung vào `platform` ở tuần 1; cho phép gộp identity + group vào 1 container. |
| R2 | Eventual consistency làm người dùng thấy số dư "trễ". | Trung bình | Trung bình | Ordering key, `min-instances` cho ledger, UI hiển thị trạng thái "Đang cập nhật". |
| R3 | Sai số tiền do bug làm tròn/cấn trừ. | Thấp | Rất cao | Bất biến Σ=0 trong mọi transaction; property-based test; job đối soát hằng đêm. |
| R4 | VietQR thay đổi định dạng/ngừng dịch vụ ảnh miễn phí. | Thấp | Cao | Bọc trong một hàm duy nhất; phương án dự phòng là tự sinh chuỗi EMVCo/Napas và render QR phía app. |
| R5 | Expo Push giới hạn tần suất/token hết hạn. | Trung bình | Trung bình | Gửi theo lô, đọc push receipt, xóa token `DeviceNotRegistered`; hộp thư trong app là kênh dự phòng. |
| R6 | Chi phí đọc Firestore tăng do security rules `get()`. | Thấp | Thấp | Nhúng `memberUids` vào document hay được đọc (`balances`, `groups`). |
| R7 | Rủi ro tuân thủ dữ liệu cá nhân (số tài khoản, danh bạ). | Trung bình | Cao | Thực hiện các biện pháp ở G14, G15, NFR-05; rà soát pháp lý trước khi phát hành. |

---

## 6. Definition of Done (mỗi story phía backend)

- Code có test (unit + tích hợp emulator) và qua CI.
- Schema request/response/sự kiện nằm trong `packages/contracts`; OpenAPI được cập nhật và FE đã được báo.
- Lệnh tạo có Idempotency-Key, lệnh sửa có `If-Match`.
- Log có `traceId`, `groupId`; lỗi trả về problem+json với mã trong bảng mã lỗi.
- Security rules được cập nhật và có test nếu story mở thêm dữ liệu cho client đọc.
- Các tiêu chí nghiệm thu (AC) trong docs/01 được kiểm tra trên môi trường `dev`.
