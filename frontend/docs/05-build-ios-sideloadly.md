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

---

## 7. Bản demo LAN — nối vào backend trên laptop (không cần Firebase thật)

Dùng khi cần app **cài độc lập** trên iPhone để demo nhưng chưa có `gombill-dev` / chưa deploy backend. App nối thẳng vào Firebase Emulator và `dev-gateway` đang chạy trên laptop, qua HTTP. Lúc demo, laptop phải **đang chạy stack** và iPhone phải **tới được IP của laptop**.

### 7.1 Chọn địa chỉ iPhone sẽ gọi tới

IP được nhúng vào app lúc build: **đổi IP thì phải build lại**. Chọn địa chỉ ít thay đổi nhất:

| Cách | `lan_host` | Ghi chú |
|---|---|---|
| **Tailscale** (khuyên dùng) | IP `100.x` của laptop (`tailscale ip -4`) | Cài Tailscale trên iPhone, đăng nhập cùng tailnet. IP cố định, iPhone dùng Wi-Fi hay 4G đều được. |
| Hotspot của iPhone | IP laptop khi nối hotspot (thường `172.20.10.2`) | Không phụ thuộc Wi-Fi nơi demo. Kiểm tra lại IP mỗi lần nối. |
| Cùng Wi-Fi | IP Wi-Fi của laptop (`ipconfig`) | Router có thể cấp IP khác vào hôm sau; mạng công ty/khách sạn thường chặn máy nói chuyện với nhau. |

### 7.2 Build

Actions → **iOS (Sideloadly)** → Run workflow → `backend` = **lan**, `lan_host` = địa chỉ ở trên. Không cần biến GitHub Environment. Artifact có tên `GomBill-preview-lan-<host>-<sha>.ipa`; cài như mục 4.

Bản này bật `NSAllowsArbitraryLoads` (cho phép HTTP) và kết nối emulator `demo-gombill` — **chỉ dùng để demo**, không phát hành.

### 7.3 Chuẩn bị laptop (Windows)

1. Emulator đã nghe trên mọi địa chỉ (`backend/firebase.json`: auth/firestore `host: 0.0.0.0`). `dev-gateway` cũng vậy. Dữ liệu emulator vì thế đọc được từ máy khác trong cùng mạng — chỉ để dữ liệu mẫu ở đây.
2. Mở firewall cho các cổng app gọi (PowerShell **Run as Administrator**, làm một lần):
   ```powershell
   New-NetFirewallRule -DisplayName "GomBill demo" -Direction Inbound -Protocol TCP -LocalPort 3000,8080,9099 -Action Allow -Profile Private
   ```
   Với Wi-Fi/hotspot, đặt mạng đó là **Private** (Settings → Network → Wi-Fi → Network profile type), hoặc thêm `-Profile Private,Public` nếu không đổi được. Tailscale đã là Private.
3. **Mỗi lần demo:** ở gốc repo chạy `pnpm demo` và đợi dòng **Stack đã sẵn sàng** (in kèm IP Tailscale/Wi-Fi). Để nguyên cửa sổ đó, cắm sạc và tắt chế độ ngủ của laptop — laptop ngủ hay tắt cửa sổ là app mất kết nối. Xong thì **Ctrl+C một lần** để lưu dữ liệu (chi tiết: [backend/README.md › Chạy local](../../backend/README.md#chạy-local)).
4. Từ iPhone, mở Safari tới `http://<lan_host>:3000/v1/me` — thấy JSON lỗi `401` là app sẽ gọi được.
5. Đăng nhập app bằng tài khoản mẫu `an@example.com` / `binh@example.com` … (mật khẩu trong `backend/scripts/seed-firestore.ts`) hoặc đăng ký tài khoản mới. Tài khoản và dữ liệu tạo trên điện thoại được giữ lại cho lần `pnpm demo` sau; `pnpm demo --fresh` để về lại dữ liệu mẫu.

### 7.4 Lỗi thường gặp của bản LAN

| Hiện tượng | Cách xử lý |
|---|---|
| App báo lỗi mạng ngay khi đăng nhập | Trước hết: laptop có đang chạy `pnpm demo` không (cửa sổ còn mở, đã hiện **Stack đã sẵn sàng**, laptop không ngủ)? App chỉ là giao diện — không có stack trên laptop thì không có gì trả lời. Nếu stack đang chạy mà Safari trên iPhone vẫn không mở được `http://<lan_host>:3000` → sai IP, khác mạng, Tailscale trên iPhone đang tắt, hoặc firewall/mạng đang Public. |
| Lần đầu mở app hiện hộp thoại "Mạng cục bộ" | Chọn **Cho phép**. Nếu lỡ từ chối: Cài đặt → GomBill → bật Mạng cục bộ. |
| Đăng nhập được nhưng danh sách nhóm trống mãi | Firestore emulator (8080) không tới được — kiểm tra firewall cổng 8080. |
| Laptop đổi IP | Build lại với `lan_host` mới, hoặc chuyển sang Tailscale. |
| Safari trên iPhone mở được `http://<lan_host>:3000` nhưng app vẫn báo lỗi mạng / không đăng nhập được | ATS chặn HTTP trong app (Safari không bị ATS). Bản LAN chỉ được đặt `NSAllowsArbitraryLoads`: nếu có thêm `NSAllowsLocalNetworking`, iOS bỏ qua `NSAllowsArbitraryLoads`. Build trước commit sửa lỗi này phải build lại. |
