# GomBill — Backend

**Stack:** Node.js 24 LTS, TypeScript, NestJS, Cloud Run, Cloud API Gateway, Firestore (named databases), Pub/Sub, Firebase Auth, Cloud Storage, Cloud Scheduler.

## Tài liệu

| # | Tài liệu | Nội dung |
|---|---|---|
| BE-01 | [Kiến trúc microservice](docs/01-kien-truc-microservice.md) | ADR, sơ đồ, phân rã 5 service, giao tiếp đồng bộ/bất đồng bộ, outbox, luồng chính, bảo mật, hạ tầng. |
| BE-02 | [Sự kiện & API nội bộ](docs/02-su-kien-va-api-noi-bo.md) | Endpoint `/internal/*`, catalog sự kiện CloudEvents, ma trận phát/nhận. |
| BE-03 | [Dữ liệu & thuật toán](docs/03-du-lieu-va-thuat-toan.md) | Schema từng database, security rules, indexes, chia tiền, số dư, rút gọn nợ, VietQR. |
| BE-04 | [Cấu trúc, lộ trình, kiểm thử](docs/04-lo-trinh-va-cau-truc.md) | Thư mục code, kế hoạch 4 tuần, backlog, kiểm thử, rủi ro, DoD. |
| BE-05 | [Cơ sở dữ liệu](docs/05-co-so-du-lieu.md) | Từ điển dữ liệu từng trường (đối chiếu code), ERD, gốc/bản sao, index ↔ truy vấn, TTL, PII, dữ liệu mẫu. |

API công khai mà FE dùng: [../docs/03-hop-dong-api.md](../docs/03-hop-dong-api.md).

## Các service

| Service | Trách nhiệm |
|---|---|
| `identity-service` | Hồ sơ, tài khoản ngân hàng nhận tiền, danh sách ngân hàng VietQR |
| `group-service` | Nhóm, thành viên, guest, mã mời, nhận hồ sơ guest |
| `expense-service` | Khoản chi, phép chia, ảnh hóa đơn, lịch sử |
| `ledger-service` | Số dư, rút gọn nợ, tất toán 2 bước, sinh VietQR |
| `notification-service` | Thiết bị, push (Expo), hộp thư, nhắc nợ thủ công & tự động |
| `outbox-relay` | Đẩy sự kiện từ Firestore outbox lên Pub/Sub |

---

## Chạy API trên Render

[render.yaml](../render.yaml) khai báo một Web Service Node.js ở Singapore, gói Free.
Khi tạo thủ công từ Git Provider, chọn nhánh `codex/render-backend`, để trống Root Directory,
build bằng `bash backend/scripts/render-build.sh`, chạy bằng `node backend/scripts/render.mjs`.
Năm app Nest dùng chung một cổng HTTP. Mỗi app giữ database riêng.

- `GET /healthz` trả 200 sau khi cả năm app khởi động. `dataEnabled` cho biết trạng thái cấu hình, không kiểm tra kết nối Firestore.
- Mặc định các route trong hợp đồng `/v1` trả 503. Route nội bộ và proxy Storage emulator không được công khai.
- Để bật dữ liệu, chuẩn bị Firebase Auth, năm database cùng rules và index theo `backend/firebase.json`, và bucket riêng tư.
  Dùng Secret File của Render cho JSON tài khoản dịch vụ có quyền cần thiết trên các database và bucket.
  Đặt `GOOGLE_APPLICATION_CREDENTIALS` bằng đường dẫn tệp trong `/etc/secrets/`, cùng `GOOGLE_CLOUD_PROJECT` và `STORAGE_BUCKET`.
  Khi tạo thủ công, tạo riêng `PAYMENT_TOKEN_SECRET` ngẫu nhiên tối thiểu 32 ký tự và giữ ổn định.
- Triển khai riêng outbox-relay trên Firebase Functions, các topic và subscription theo `SUBSCRIPTIONS` của contracts.
  Dùng URL push `/internal/<tên-service>/events` (ví dụ `/internal/ledger/events`).
  Scheduler dùng `/internal/jobs/auto-reminders` và `/internal/jobs/reconcile`.
  Cấu hình OIDC với audience bằng URL gốc của dịch vụ Render và khai báo email tài khoản gọi trong `INTERNAL_ALLOWED_INVOKERS`.
  `INTERNAL_AUTH_AUDIENCE` mặc định lấy từ `RENDER_EXTERNAL_URL`.
- Sau khi hoàn tất cấu hình, đặt `GOMBILL_DATA_ENABLED=true` và triển khai lại. Kiểm tra `GET /v1/me` không có token trả 401,
  rồi kiểm tra luồng đăng nhập và đồng bộ số dư trước khi dùng dữ liệu thật. Không tải file .env local lên Render.

## Chạy local

Yêu cầu: Node 24 (`.nvmrc`), `corepack enable` (pnpm theo `packageManager`), Java 21 (Firebase emulator). `firebase-tools` đã có sẵn trong repo (`pnpm exec firebase …`).

**Chạy cả stack bằng một lệnh (dùng khi demo hoặc test bằng app trên điện thoại):**

```bash
pnpm install        # lần đầu, hoặc sau khi pull
pnpm demo           # build → emulators → nạp dữ liệu đã lưu / seed → 5 service → dev-gateway
```

Đợi dòng **Stack đã sẵn sàng** (lần đầu 1–3 phút); script in luôn IP để điện thoại gọi tới. Để nguyên cửa sổ đó trong lúc dùng. **Ctrl+C một lần** để lưu dữ liệu rồi tắt (nếu Windows hỏi `Terminate batch job (Y/N)?` thì gõ `Y`); lần sau `pnpm demo` có lại đúng dữ liệu cũ. `pnpm demo --fresh` bỏ dữ liệu đã lưu và seed lại từ đầu.

Dữ liệu lưu ở `backend/emulator-data/` (không commit). Script tự lưu từng named database qua API của Firestore emulator, vì `firebase emulators:start --export-on-exit` chỉ lưu database `(default)` — dùng cờ đó với GomBill sẽ giữ được tài khoản nhưng mất hết nhóm, khoản chi, số dư. Đóng cửa sổ thay vì Ctrl+C thì phiên đó không được lưu (bản lưu trước vẫn nguyên).

**Chạy từng phần (khi phát triển backend, cần tự khởi động lại khi sửa code):**

```bash
# 1. Cài & build (ở gốc repo)
pnpm install
pnpm build:backend

# 2. Firebase Emulator Suite: auth 9099 · firestore 8080 · pubsub 8085 · functions 5001 (outbox-relay) · storage 9199 · UI 4000
pnpm emulators                                   # = cd backend && firebase emulators:start --project demo-gombill

# 3. (terminal khác, ở gốc repo) tạo topic + push subscription → /internal/events của từng service
pnpm dev:pubsub

# 3b. (tùy chọn) nạp dữ liệu mẫu nhất quán cho Auth + 5 database (BE-05 mục 11)
pnpm seed:firestore

# 4. Chạy service: sao chép apps/<service>/.env.example thành .env trước (lần đầu)
pnpm --filter @gombill/identity-service dev      # 3001 — tương tự group 3002, expense 3003, ledger 3004, notification 3005
#    hoặc tất cả cùng lúc: pnpm turbo run dev --filter="./backend/apps/*-service"

# 5. Gateway giả lập (định tuyến /v1/* tới đúng service theo contracts/routes.ts)
pnpm dev:gateway                                 # http://localhost:3000
```

**Ảnh (hóa đơn, avatar, chuyển khoản) ở local:** khi có `FIREBASE_STORAGE_EMULATOR_HOST`, service trả URL dạng `http://localhost:3000/__storage/o/...` và `dev-gateway` đổi host thành địa chỉ app đang gọi (vd `192.168.1.20:3000`), nhận `PUT` rồi chuyển thành upload của emulator, và phục vụ ảnh. Nhờ vậy điện thoại thật tải và xem ảnh được mà không cần sửa `.env`. Gọi thẳng emulator thì không được: điện thoại không tới được `127.0.0.1`, emulator chỉ nhận `POST`, và `storage.rules` chặn client đọc. Production dùng signed URL v4 như cũ.

Kiểm tra nhanh: `curl localhost:3001/healthz` → `{"ok":true}`; `curl localhost:3000/v1/me` → `401` problem+json.

Kiểm thử toàn luồng không cần app: `pnpm smoke:flow` (cần đủ bước 2–5, kể cả `seed:firestore` để có tài khoản An/Bình/Chi). Script tạo một nhóm mới mỗi lần chạy rồi đi qua: tham gia nhóm → khoản chi → số dư (qua sự kiện) → ghi nhận tiền mặt BR-12 → VietQR hủy/từ chối/xác nhận BR-13 → hộp thư. Dừng ở bước lỗi đầu tiên, exit code 1.

`demo-gombill` là project chỉ dùng cho emulator (không cần tài nguyên thật). App FE phải dùng **cùng** project ID để thấy dữ liệu (xem `frontend/.env.example`).

## Lệnh thường dùng

| Lệnh (ở gốc repo) | Việc |
|---|---|
| `pnpm demo [--fresh]` | Bật cả stack bằng một lệnh, giữ dữ liệu giữa các lần chạy; `--fresh` seed lại từ đầu |
| `pnpm build:backend` | Build packages + 5 service + outbox-relay |
| `pnpm test` / `pnpm typecheck` | Unit test (vitest) / kiểm tra type toàn repo |
| `pnpm check:boundaries` | Kiểm tra quy tắc import (BE-04 mục 1) |
| `pnpm seed:firestore [--dry-run]` | Seed dữ liệu mẫu lên emulator; `--dry-run` chỉ kiểm tra bất biến (BE-05 mục 11) |
| `pnpm smoke:flow` | Kiểm thử toàn luồng qua dev-gateway trên emulator (BR-12, BR-13, BR-13b, idempotency) |
| `pnpm gen:openapi` | Sinh `infra/gateway/openapi.yaml` (cho FE) và `api-config.yaml` (cho Cloud API Gateway) từ `packages/contracts` |

**Thêm/sửa endpoint:** sửa zod schema + `ROUTES` trong `packages/contracts` → viết controller → `pnpm gen:openapi` → commit cả file sinh ra (CI báo nếu lệch). FE chạy `gen:api` để có type mới.

## Quyết định khi dựng code (bổ sung cho tài liệu, không đổi kiến trúc)

| Nội dung | Ở đâu |
|---|---|
| Mọi sự kiện `group.*` mang ảnh chụp đầy đủ thành viên; thêm sự kiện `group.member_updated.v1` | [BE-02 mục 2.2](docs/02-su-kien-va-api-noi-bo.md) |
| Thêm mã lỗi `FORBIDDEN`, `INVALID_STATE`, `PAYMENT_TOKEN_INVALID`, `INTERNAL` | [docs/03](../docs/03-hop-dong-api.md) |
| Một `Dockerfile` dùng chung cho 5 service (`--build-arg SERVICE=<tên>`) thay vì mỗi service một file | `backend/Dockerfile` |
| Cấu hình Gateway tách 2 file sinh tự động: `openapi.yaml` (OpenAPI 3.1, FE dùng) và `api-config.yaml` (Swagger 2.0 — định dạng Cloud API Gateway yêu cầu) | `infra/gateway/` |
| Gateway giả lập local `dev-gateway` và project emulator `demo-gombill` | `backend/scripts/` |
| Quy tắc phụ thuộc: tầng `application/` được dùng Firestore transaction trực tiếp (để đọc-rồi-ghi kèm outbox trong một transaction); `api/` vẫn không chạm Firestore. Bản cũ ghi "chỉ `infrastructure/`" — **cần chốt lại** | [BE-04 mục 1](docs/04-lo-trinh-va-cau-truc.md) |
