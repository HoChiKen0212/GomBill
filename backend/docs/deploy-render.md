# Deploy API lên Render

Tài liệu này mô tả cách chạy **phần API** của GomBill (5 microservice + gateway) trên [Render](https://render.com), còn dữ liệu và hệ thống sự kiện vẫn ở Google Cloud. Cấu hình nằm ở [`render.yaml`](../../render.yaml) (Render Blueprint) ở gốc repo.

> Cách triển khai chính vẫn là Cloud Run ([`infra/terraform`](../infra/terraform/main.tf)). Render là phương án thay thế cho phần chạy container; khi dùng Render, bỏ qua các resource Cloud Run và Cloud API Gateway trong Terraform.

## Kiến trúc khi chạy trên Render

```text
App (Expo) ──HTTPS──▶ gombill-api-gateway (Render, công khai)
                          │  URL công khai (gói free) hoặc private network (gói trả phí)
                          ▼
        gombill-{identity,group,expense,ledger,notification}-service (Render)
                          │  firebase-admin + key service account
                          ▼
   GCP: Firestore (5 database) · Firebase Auth · Storage · Pub/Sub · Cloud Scheduler · outbox-relay (Cloud Functions)
                          │
   Pub/Sub push / Scheduler ──HTTPS + OIDC──▶ https://gombill-<service>-service.onrender.com/internal/*
```

| Thành phần | Chạy ở đâu | Ghi chú |
|---|---|---|
| 5 service (`backend/apps/*-service`) | Render, Docker | Dùng chung [`backend/Dockerfile`](../Dockerfile), chọn service bằng biến `SERVICE` (Render chuyển biến môi trường thành Docker build arg). |
| `api-gateway` (`backend/apps/api-gateway`) | Render, Docker | Định tuyến `/v1/*` theo `contracts/routes.ts`; route ngoài hợp đồng (kể cả `/internal/*`) trả 404. Không kiểm tra token: `FirebaseAuthGuard` của từng service tự xác thực Firebase ID token. |
| Firestore, Auth, Storage, Pub/Sub, Scheduler | GCP | Không đổi. |
| `outbox-relay` | Cloud Functions (gói Blaze) | Trigger Firestore, không chạy được trên Render. |

## 1. Chuẩn bị phía GCP

Cần sẵn: project GCP `gombill-d98e4` **ở gói Blaze** (gói Spark không deploy được Cloud Functions và không truy cập được Cloud Storage), đã có 5 Firestore database, topic/subscription Pub/Sub, bucket mặc định của Firebase `gombill-d98e4.firebasestorage.app`, service account `<service>-svc` và `gombill-invoker`, outbox-relay đã deploy. Có thể dùng Terraform với `-target` cho các resource này (bỏ `google_cloud_run_v2_service*`, `google_api_gateway_*` và `google_storage_bucket*` vì dùng bucket mặc định).

**Tạo key cho từng service account** (mỗi service một key, giữ nguyên nguyên tắc mỗi service chỉ có quyền trên database của mình):

```bash
PROJECT=gombill-d98e4
for s in identity group expense ledger notification; do
  gcloud iam service-accounts keys create "$s.sa.json" \
    --iam-account="$s-svc@$PROJECT.iam.gserviceaccount.com" --project="$PROJECT"
done
```

**Quyền trên bucket ảnh.** Ảnh dùng bucket mặc định của Firebase. identity (avatar), expense (hóa đơn) và ledger (ảnh chuyển khoản) cần quyền đọc/ghi object; đồng thời deploy `storage.rules` để chặn client đọc/ghi trực tiếp (ảnh chỉ đi qua signed URL):

```bash
BUCKET=gs://gombill-d98e4.firebasestorage.app
for s in identity expense ledger; do
  gcloud storage buckets add-iam-policy-binding "$BUCKET" --project="$PROJECT" \
    --member="serviceAccount:$s-svc@$PROJECT.iam.gserviceaccount.com" --role=roles/storage.objectAdmin
done
(cd backend && pnpm exec firebase deploy --only storage --project "$PROJECT")
```

- Key là thông tin bí mật dài hạn: không commit, xóa file khỏi máy sau khi tải lên Render, và có kế hoạch xoay vòng. Nếu tổ chức chặn tạo key (`iam.disableServiceAccountKeyCreation`), cần xin ngoại lệ hoặc giữ phương án Cloud Run.
- Signed URL (avatar, ảnh hóa đơn, ảnh chuyển khoản) được ký bằng private key trong file này, nên không cần thêm quyền `signBlob`.

## 2. Tạo service trên Render

1. Kiểm tra `envVarGroups` trong `render.yaml` (project `gombill-d98e4`, bucket `gombill-d98e4.firebasestorage.app`), commit và push.
2. Dashboard Render → **New → Blueprint** → chọn repo và nhánh. Blueprint Path để mặc định (`render.yaml`).
3. Nhập `EXPO_ACCESS_TOKEN` khi được hỏi (biến `sync: false`). `PAYMENT_TOKEN_SECRET` được Render sinh ngẫu nhiên.
4. **Gói:** `render.yaml` hiện để cả 6 service ở gói `free` để thử. Ở gói này service ngủ sau khoảng 15 phút không có truy cập (lần gọi đầu chờ vài chục giây, Pub/Sub có thể phải giao lại), và không nhận request qua private network, nên gateway gọi URL công khai `https://gombill-<service>-service.onrender.com`. Nếu Render thêm hậu tố vào URL thật, sửa `*_URL` của gateway trên dashboard. Khi lên production: đổi `plan` sang gói trả phí (vd `0.5c-512mb`, cần thẻ thanh toán) và thay `*_URL` bằng `fromService ... property: hostport` để đi private network.
5. **Deploy Blueprint.** Lần deploy đầu, 5 service sẽ lỗi khi gọi Firestore vì chưa có key; đây là bình thường.
6. Với **từng** service `gombill-<service>-service`: **Environment → Secret Files → Add**, tên file `gcp-sa.json`, nội dung là file `<service>.sa.json` tương ứng. Render mount file ở `/etc/secrets/gcp-sa.json`, khớp `GOOGLE_APPLICATION_CREDENTIALS`. Lưu rồi **Manual Deploy**. Gateway không cần key.

`.dockerignore` đã loại `gcp-sa.json` và `*.sa.json`, nên secret file mà Render chép vào build context không lọt vào image.

## 3. Trỏ Pub/Sub và Cloud Scheduler sang Render

Lấy URL thật của từng service trên dashboard (Render có thể thêm hậu tố nếu tên đã bị dùng). Audience OIDC phải **trùng khớp** URL đó: service tự lấy audience từ `RENDER_EXTERNAL_URL` (hoặc `INTERNAL_AUTH_AUDIENCE` nếu đặt).

```bash
PROJECT=gombill-d98e4
INVOKER="gombill-invoker@$PROJECT.iam.gserviceaccount.com"
url() { echo "https://gombill-$1-service.onrender.com"; }   # sửa nếu URL thật khác

# consumer → producer, khớp SUBSCRIPTIONS trong contracts/src/events.ts
for pair in group:identity group:ledger expense:group ledger:identity ledger:group ledger:expense \
            notification:identity notification:group notification:expense notification:ledger; do
  c=${pair%%:*}; p=${pair##*:}
  gcloud pubsub subscriptions modify-push-config "$c-from-$p" --project="$PROJECT" \
    --push-endpoint="$(url $c)/internal/events" \
    --push-auth-service-account="$INVOKER" \
    --push-auth-token-audience="$(url $c)"
done

gcloud scheduler jobs update http auto-reminders --project="$PROJECT" --location=asia-southeast1 \
  --uri="$(url notification)/internal/jobs/auto-reminders" \
  --oidc-service-account-email="$INVOKER" --oidc-token-audience="$(url notification)"
gcloud scheduler jobs update http ledger-reconcile --project="$PROJECT" --location=asia-southeast1 \
  --uri="$(url ledger)/internal/jobs/reconcile" \
  --oidc-service-account-email="$INVOKER" --oidc-token-audience="$(url ledger)"
```

`/internal/*` của service là công khai trên Internet nhưng chỉ nhận OIDC token do Google ký cho `INTERNAL_ALLOWED_INVOKERS` với đúng audience. Ở `APP_ENV=prod`, service từ chối khởi động nếu `INTERNAL_AUTH_DISABLED=true`.

## 4. Trỏ app về gateway

Trong cấu hình build của app (EAS hoặc `.env`):

```bash
EXPO_PUBLIC_API_BASE_URL=https://gombill-api-gateway.onrender.com
EXPO_PUBLIC_USE_EMULATORS=false
```

Firebase web config của app phải thuộc cùng project với `GOOGLE_CLOUD_PROJECT`.

## 5. Kiểm tra

```bash
GW=https://gombill-api-gateway.onrender.com
curl -s $GW/healthz                 # {"ok":true}
curl -s -o /dev/null -w '%{http_code}\n' $GW/v1/me   # 401 (chưa có token)
curl -s -o /dev/null -w '%{http_code}\n' $GW/internal/events   # 404: gateway không mở /internal
```

Sau đó tạo nhóm và một khoản chi trên app. Nếu tạo khoản chi báo "Bạn không còn là thành viên của nhóm này", sự kiện `group.*` chưa tới expense-service: xem log của service (lỗi 401 nghĩa là audience hoặc invoker không khớp) và số lần giao lại của subscription `expense-from-group`.

## Chạy thử gateway ở máy

```bash
pnpm --filter @gombill/api-gateway... build
IDENTITY_URL=127.0.0.1:3001 GROUP_URL=127.0.0.1:3002 EXPENSE_URL=127.0.0.1:3003 \
LEDGER_URL=127.0.0.1:3004 NOTIFICATION_URL=127.0.0.1:3005 PORT=3010 \
  node backend/apps/api-gateway/dist/main.js
```

Ở local vẫn dùng `pnpm dev:gateway`, vì gateway production không giả lập Storage emulator.
