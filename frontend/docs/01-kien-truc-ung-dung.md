# FE-01 — KIẾN TRÚC ỨNG DỤNG MOBILE — GomBill Frontend

> Đọc trước: [docs/02 — tổng quan](../../docs/02-tong-quan-he-thong.md), [docs/03 — API](../../docs/03-hop-dong-api.md), [docs/04 — realtime](../../docs/04-hop-dong-realtime-va-thong-bao.md).
> App là **client** của hệ thống microservice: gọi REST qua Cloud API Gateway, đọc realtime trực tiếp từ Firestore database của từng service. Các thư viện ngoài SRS dưới đây là **đề xuất** — bạn FE có toàn quyền điều chỉnh, miễn giữ đúng hợp đồng với BE.

## 1. Tech stack

| Hạng mục | Lựa chọn | Nguồn |
|---|---|---|
| Framework | **React Native (Expo SDK) + TypeScript**, build `.apk` qua **EAS Build** | SRS |
| Xác thực | **Firebase Authentication** (Email/Mật khẩu), duy trì phiên bằng `AsyncStorage` (`initializeAuth` + `getReactNativePersistence`) | SRS |
| Dữ liệu realtime | **Cloud Firestore** `onSnapshot`, kết nối nhiều named database (`group-db`, `expense-db`, `ledger-db`, `notification-db`, `identity-db`) | SRS + ADR-04 |
| Native APIs | `expo-camera` (quét QR), `expo-contacts` (mời bạn), `expo-notifications` (push), `expo-sharing` (chia sẻ QR), `expo-image-picker` (chụp bill) | SRS |
| Thanh toán | Ảnh QR từ `img.vietqr.io` (URL do ledger-service trả về) | SRS |
| Điều hướng | `expo-router` | Đề xuất |
| Gọi API | `openapi-fetch` + type sinh bằng `openapi-typescript` từ `backend/infra/gateway/openapi.yaml` | Đề xuất |
| Server state | TanStack Query (cache, retry, invalidate) | Đề xuất |
| Form | `react-hook-form` + `zod` (schema từ `@gombill/contracts`) | Đề xuất |
| Tiền & chia | `@gombill/domain-core` — xem trước phép chia giống hệt backend (BR-05) | ADR-08 |
| QR mời nhóm | `react-native-qrcode-svg` (sinh QR từ `inviteDeepLink`) | Đề xuất |
| Danh sách dài | `@shopify/flash-list` | Đề xuất |

> **Lưu ý offline:** theo G16, MVP chỉ cần **đọc offline**, còn ghi thì bắt buộc có mạng. Firebase JS SDK trên React Native chỉ có cache trong bộ nhớ (mất khi tắt app). Nếu muốn dữ liệu còn sau khi mở lại app khi mất mạng, bạn FE có thể cân nhắc `@react-native-firebase/firestore` (cần dev build) — đây là lựa chọn bên trong app, không ảnh hưởng backend.

---

## 2. Cấu trúc thư mục `frontend/`

```text
frontend/
├── app/                              # expo-router
│   ├── _layout.tsx                   # Providers: Query, Auth gate, Notification handler
│   ├── (auth)/sign-in.tsx · sign-up.tsx · forgot-password.tsx
│   ├── (onboarding)/bank-setup.tsx
│   ├── (tabs)/index.tsx              # Dashboard
│   ├── (tabs)/notifications.tsx
│   ├── (tabs)/profile.tsx
│   ├── groups/new.tsx
│   ├── groups/[groupId]/index.tsx    # Chi tiết nhóm: Chi tiêu | Công nợ | Thành viên
│   ├── groups/[groupId]/expenses/new.tsx · [expenseId]/index.tsx · [expenseId]/edit.tsx
│   ├── groups/[groupId]/settle/[toMemberId].tsx      # modal VietQR
│   ├── groups/[groupId]/record-payment.tsx
│   ├── groups/[groupId]/settlements/[settlementId].tsx
│   ├── groups/[groupId]/invite.tsx · guests/new.tsx · members/[memberId].tsx
│   ├── scan.tsx
│   ├── join/[code].tsx · claim/[token].tsx
│   └── settings/bank.tsx · settings/notifications.tsx
├── src/
│   ├── features/{auth,groups,expenses,balances,settlements,notifications,profile}/
│   │   ├── api/          # hook gọi REST: useCreateExpense, useConfirmSettlement…
│   │   ├── realtime/     # hook onSnapshot: useGroup, useExpenses, useBalances…
│   │   ├── components/
│   │   └── screens/
│   ├── data/
│   │   ├── firebase.ts   # initializeApp, auth, 5 getFirestore(app, '<db>')
│   │   ├── api.ts        # openapi-fetch + gắn ID token, Idempotency-Key, map lỗi
│   │   └── schema.d.ts   # sinh tự động từ openapi.yaml
│   ├── shared/{ui,lib,config}/   # lib/money.ts, lib/errors.ts, lib/date.ts
│   └── i18n/vi.ts
├── app.config.ts · eas.json
└── README.md
```

---

## 3. Data layer

### 3.1. Đọc (realtime)

| Hook | Nguồn | Dùng ở |
|---|---|---|
| `useMe()` | `identity-db/users/{uid}` | Hồ sơ, kiểm tra đã có ngân hàng |
| `useMyGroups()` | `group-db/groups` where `memberUids array-contains uid` | Dashboard |
| `useGroup(g)` | `group-db/groups/{g}` | Header nhóm, thành viên, tra tên theo `memberId` |
| `useExpenses(g)` | `expense-db/groups/{g}/expenses` (30 mục, phân trang) | Tab Chi tiêu |
| `useBalances(g)` | `ledger-db/balances/{g}` | Tab Công nợ |
| `useSettlements(g)` | `ledger-db/groups/{g}/settlements` | Chi tiết/lịch sử tất toán |
| `useInbox()` | `notification-db/users/{uid}/inbox` | Hộp thư |
| `useSummary()` | `GET /v1/me/summary` (REST, refetch khi focus) | Thẻ tổng quan Dashboard |

- Mở listener khi vào màn hình, đóng khi rời màn hình (riêng `useMe`, `useMyGroups` mở suốt phiên đăng nhập).
- Gặp lỗi `permission-denied` trên dữ liệu nhóm → người dùng đã bị xóa khỏi nhóm → về Dashboard, thông báo nhẹ.
- `myMemberId` = key trong `group.members` có `userId == uid`.

### 3.2. Ghi (REST)
- Mọi lệnh qua `src/data/api.ts`: gắn `Authorization: Bearer <idToken>`; lệnh tạo gắn `Idempotency-Key` (UUID sinh một lần khi người dùng bấm, dùng lại khi thử lại); lệnh sửa/xóa gắn `If-Match: "<version>"`.
- Sau khi API trả thành công, **không cần tự cập nhật danh sách** — listener Firestore sẽ nhận bản mới. Trong lúc chờ, nút hiển thị trạng thái "Đang lưu…".
- Số dư cập nhật sau khoản chi 1–3 giây (eventual consistency) → hiển thị "Đang cập nhật số dư…" theo quy tắc ở [docs/04 — 2.3](../../docs/04-hop-dong-realtime-va-thong-bao.md).
- Offline: vô hiệu nút ghi, hiển thị banner (G16).

### 3.3. Lỗi
`lib/errors.ts` đọc problem+json → trả `{ code, fieldErrors, message }`, `message` lấy từ `i18n/vi.ts` theo `code` ([FE-03 — mục 5](03-ui-ux-guideline.md)). Gặp `401` → `getIdToken(true)` rồi thử lại một lần.

---

## 4. Khởi động app & xác thực

```mermaid
flowchart TD
    S[Mở app] --> A{Đã đăng nhập?}
    A -- chưa --> L[Đăng nhập / Đăng ký]
    L --> B
    A -- rồi --> B[POST /v1/me:bootstrap<br/>idempotent]
    B --> P{users/uid có paymentAccount?}
    P -- chưa --> O[Thiết lập ngân hàng<br/>cho phép 'Để sau']
    P -- rồi --> D[Dashboard]
    O --> D
    D --> N[Xin quyền thông báo → PUT /v1/devices/installationId]
```

Đăng xuất: `DELETE /v1/devices/{installationId}` → đóng listener → xóa cache → `signOut()`.

---

## 5. Push, link mời, ảnh, tiền

- **Push:** `getExpoPushTokenAsync({ projectId })` → `PUT /v1/devices/{installationId}`. Bấm thông báo → đọc `data.type` + id → mở màn tương ứng ([docs/04 — mục 3](../../docs/04-hop-dong-realtime-va-thong-bao.md)).
- **Link mời/nhận hồ sơ:** `join/[code]` → `POST /v1/groups:join`; `claim/[token]` → `POST /v1/guest-claims:accept`. Chưa đăng nhập → lưu link, đăng nhập xong mới xử lý.
- **Ảnh hóa đơn, đại diện và chuyển khoản** dùng chung `ImageField`. Chụp hoặc chọn từ thư viện, tùy chọn cắt và xoay. Ảnh gửi đi là JPEG (chất lượng 0.7, thử lại ở 0.5 nếu cần), cạnh dài tối đa 1600 px và dung lượng dưới 5 MB. Gửi dung lượng sau nén để xin URL rồi `PUT` file với `Content-Type: image/jpeg`.
- **Xem ảnh đại diện** qua `GET /v1/me/avatar:download-url` của chính người đăng nhập. Hồ sơ, Dashboard và Sidebar dùng chữ cái khi chưa có ảnh hoặc tải ảnh lỗi.
- **Tiền:** luôn là số nguyên; ô nhập giữ chuỗi chữ số, hiển thị `600.000`, gửi `600000`; định dạng hiển thị `600.000đ`.

---

## 6. Môi trường

| Profile EAS | API (Gateway) | Firebase project | Phân phối |
|---|---|---|---|
| `development` | mock hoặc `dev` | `gombill-dev` | Dev client |
| `preview` | `dev` | `gombill-dev` | **APK nội bộ** |
| `production` | `https://api.gombill.app` | `gombill-prod` | APK / store |
| iOS thử nghiệm *(không cần Apple Developer)* | biến GitHub Environment `preview` | `gombill-dev` | `.ipa` từ GitHub Actions → Sideloadly ([FE-05](05-build-ios-sideloadly.md)) |

Biến công khai qua `EXPO_PUBLIC_*`; app không chứa bí mật nào.
