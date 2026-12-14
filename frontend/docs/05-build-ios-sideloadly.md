# FE-05 — NỐI FIREBASE & BUILD iOS QUA GITHUB ACTIONS + SIDELOADLY — GomBill Frontend

> Mục tiêu: cài bản iOS lên iPhone để thử, **không cần máy Mac và không cần tài khoản Apple Developer trả phí**.
> GitHub Actions (máy macOS) build file `.ipa` chưa ký → bạn tải về → **Sideloadly** (Windows/Mac) ký bằng Apple ID của bạn rồi cài lên iPhone.
> Android không cần Sideloadly: vẫn build APK như [FE-04](04-lo-trinh-va-kiem-thu.md).

```mermaid
flowchart LR
    A[Run workflow<br/>iOS Sideloadly] --> B[macOS runner<br/>expo prebuild → pod install<br/>xcodebuild không ký]
    B --> C[Artifact<br/>GomBill-preview-xxxxxxx.ipa]
    C --> D[Sideloadly<br/>ký bằng Apple ID]
    D --> E[iPhone]
    E -- Auth + đọc realtime --> F[(Firebase<br/>gombill-dev)]
    E -- REST --> G[API Gateway / backend]
```

---

## 1. Nối Firebase (làm một lần cho mỗi môi trường)

App dùng **Firebase JS SDK**, nên chỉ cần cấu hình của một **Web app**. Không cần `GoogleService-Info.plist`.

1. **Tạo project** `gombill-dev` trên [Firebase console](https://console.firebase.google.com) (gói Blaze, vì named database và Cloud Run cần billing).
2. **Authentication** → Sign-in method → bật **Email/Password**.
3. **Tạo 5 Firestore database** `identity-db`, `group-db`, `expense-db`, `ledger-db`, `notification-db` ở `asia-southeast1`. Cách khuyến nghị là chạy Terraform (`backend/infra/terraform`). Hoặc tạo tay:
   ```bash
   gcloud firestore databases create --project=gombill-dev --location=asia-southeast1 --database=group-db
   # lặp lại cho 4 database còn lại
   ```
4. **Deploy rules + indexes** (ở gốc repo):
   ```bash
   pnpm exec firebase login
   pnpm firebase:deploy-rules
   ```
5. **Đăng ký Web app**: Project settings → Your apps → biểu tượng `</>` → đặt tên `gombill-mobile`. Sao chép các giá trị `apiKey`, `authDomain`, `projectId`, `storageBucket`, `appId`.
6. Dán các giá trị đó vào:
   - **máy dev**: `frontend/.env.local` (xem `.env.example`) và đặt `EXPO_PUBLIC_USE_EMULATORS=false`;
   - **GitHub**: biến của Environment (mục 2).

> Đây là cấu hình **công khai** (được nhúng vào app), không phải bí mật. Dữ liệu được bảo vệ bằng security rules ở `backend/infra/firestore/`: app chỉ đọc, không ghi được.

---

## 2. Biến trên GitHub

Repo → **Settings → Environments** → tạo `preview` (và `production` khi cần) → **Variables**:

| Biến | Ví dụ | Ghi chú |
|---|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | `https://<gateway>.gateway.dev` | URL Cloud API Gateway. Trước khi deploy backend, có thể dùng IP LAN của máy dev (mục 5). |
| `EXPO_PUBLIC_FIREBASE_API_KEY` | `AIza…` | Từ Web app |
| `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN` | `gombill-dev.firebaseapp.com` | |
| `EXPO_PUBLIC_FIREBASE_PROJECT_ID` | `gombill-dev` | |
| `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` | `gombill-dev.firebasestorage.app` | |
| `EXPO_PUBLIC_FIREBASE_APP_ID` | `1:123…:web:abc…` | |

Workflow dừng sớm và báo rõ thiếu biến nào nếu chưa điền đủ.

---

## 3. Build `.ipa` trên GitHub Actions

- Vào tab **Actions → iOS (Sideloadly) → Run workflow** → chọn `preview` → Run.
  Hoặc đẩy tag `ios-v0.1.0` để build tự động.
- Workflow [`.github/workflows/ios-sideload.yml`](../../.github/workflows/ios-sideload.yml) chạy khoảng 20–30 phút:
  `pnpm install` → build `domain-core`/`contracts` → ghi `.env.local` từ biến → `expo prebuild` (với `SIDELOAD=true`) → `pod install` → `xcodebuild` Release **không ký** → đóng gói `Payload/*.app` thành `.ipa`.
- Tải artifact `GomBill-preview-<sha>.ipa` ở cuối trang của lần chạy đó (giữ 14 ngày).

> Repo private dùng phút macOS của GitHub Actions, và phút macOS tính hệ số cao hơn Linux. Chỉ chạy khi cần cài bản mới.

---

## 4. Cài bằng Sideloadly

1. Cài **Sideloadly** từ trang chính thức `sideloadly.io`. Trên Windows cần thêm **iTunes** và **iCloud** bản tải từ Apple (không dùng bản Microsoft Store).
2. Cắm iPhone vào máy, bấm **Tin cậy** trên iPhone.
3. Kéo file `.ipa` vào Sideloadly → nhập Apple ID → **Start**. Lần đầu Apple có thể hỏi mã xác thực hai lớp.
4. Trên iPhone:
   - **Cài đặt → Cài đặt chung → Quản lý VPN & thiết bị** → chọn Apple ID của bạn → **Tin cậy**;
   - iOS 16 trở lên: **Cài đặt → Quyền riêng tư & Bảo mật → Chế độ nhà phát triển** → bật, rồi khởi động lại máy.

> Nên dùng **một Apple ID riêng để thử nghiệm**, không dùng Apple ID chính, vì Sideloadly là công cụ bên thứ ba và bạn đăng nhập Apple ID qua nó.

---

## 5. Giới hạn của Apple ID miễn phí (đã xử lý trong code)

| Giới hạn | Ảnh hưởng | Cách xử lý |
|---|---|---|
| App hết hạn sau **7 ngày** | App không mở được nữa | Ký lại bằng Sideloadly (dữ liệu vẫn còn). Sideloadly có chế độ tự làm mới khi máy tính và iPhone cùng Wi-Fi. |
| Tối đa **3 app** sideload cùng lúc | — | — |
| **Không có Push** (entitlement `aps-environment`) | Không nhận thông báo đẩy | Build `SIDELOAD=true` bỏ plugin `expo-notifications` và bỏ qua bước đăng ký thiết bị. **Hộp thư trong app vẫn hoạt động** vì đọc realtime từ `notification-db`. |
| **Không có Associated Domains** | Link `https://gombill.app/join/…` không tự mở app | Quét QR / nhập mã trong app, hoặc dùng link `gombill://join/<mã>`. |

Muốn có push, Universal Links và hết giới hạn 7 ngày thì cần **Apple Developer Program** (99 USD/năm). Khi đó chuyển sang EAS Build/TestFlight như FE-01 và bỏ `SIDELOAD`.

**Thử với backend chạy trên máy dev (trước khi deploy):** điện thoại không gọi được `10.0.2.2` (địa chỉ đó chỉ dành cho máy ảo Android). Có hai cách: đặt `EXPO_PUBLIC_API_BASE_URL=http://<IP-LAN-máy-dev>:3000` (app đã cho phép HTTP trong mạng LAN qua `NSAllowsLocalNetworking`), hoặc dùng một tunnel HTTPS. Lưu ý app dùng Firebase **thật** thì các service cũng phải trỏ vào `gombill-dev` thay vì emulator: bỏ các biến `*_EMULATOR_HOST` trong `.env` và chạy `gcloud auth application-default login`.

---

## 6. Lỗi thường gặp

| Hiện tượng | Nguyên nhân / cách xử lý |
|---|---|
| Workflow báo `Thiếu biến …` | Chưa điền đủ biến ở GitHub Environment đúng tên (`preview`). |
| `xcodebuild` lỗi phiên bản Xcode/SDK | Runner chưa có Xcode đủ mới cho React Native của Expo SDK hiện tại. Đổi `runs-on` sang image macOS mới hơn hoặc ghim `xcode-version`. |
| Sideloadly báo lỗi entitlement | File `.ipa` không được build với `SIDELOAD=true`. Chạy lại workflow này, không dùng file từ EAS. |
| App mở rồi tắt ngay | Chưa bật Developer Mode, hoặc chưa tin cậy Apple ID trong Quản lý VPN & thiết bị. |
| Đăng nhập được nhưng không thấy dữ liệu | `EXPO_PUBLIC_FIREBASE_PROJECT_ID` khác project mà backend ghi vào, hoặc rules/indexes chưa deploy (mục 1.4). |
| Gọi API lỗi mạng | Sai `EXPO_PUBLIC_API_BASE_URL`, hoặc điện thoại và máy dev không cùng mạng. |
