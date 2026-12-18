# GomBill — Frontend (Mobile App)

**Stack (theo SRS):** React Native (Expo SDK) + TypeScript, Firebase Authentication, Cloud Firestore (realtime), `expo-camera`, `expo-contacts`, `expo-notifications`, `expo-sharing`, VietQR. Build `.apk` qua EAS.

Ứng dụng dùng hook trong `src/features/<feature>/api/` để gọi REST qua `src/data/api.ts`. Firestore cung cấp dữ liệu realtime. Bản demo chạy cục bộ, chỉ xem dữ liệu mẫu.

## Kiểm tra hook API

Chạy `pnpm --filter @gombill/mobile test` sau khi build hai gói dùng chung theo hướng dẫn bên dưới. Bộ test `tests/api-hooks.test.mjs` dùng `matchRoute` và schema của `@gombill/contracts` để kiểm tra phương thức, đường dẫn, tham số và nội dung yêu cầu. HTTP, Firebase Auth và chức năng thiết bị được giả lập. Cần tài khoản Firebase và API Gateway để thử luồng thực tế.

| Màn hình | Hook tiêu biểu |
|---|---|
| Tài khoản, ngân hàng | `useProfile`, `useUpdateProfile`, `useUploadAvatar`, `useDeletePaymentAccount` |
| Nhóm, thành viên | `useUpdateGroup`, `useRotateInviteCode`, `useAddGuest`, `useUpdateMember`, `useCreateClaimLink` |
| Khoản chi | `usePreviewExpense`, `useUploadReceipt`, `useReceiptDownloadUrl`, `useExpenseHistory` |
| Công nợ | `useSummary`, `useGroupBalances`, `useSettlementHistory`, `useSettlementTransitions` |
| Thông báo | `useMarkNotificationsRead`, `useNotificationPages`, `useUpdateNotificationPreferences` |

## Tài liệu

| # | Tài liệu | Nội dung |
|---|---|---|
| FE-01 | [Kiến trúc ứng dụng](docs/01-kien-truc-ung-dung.md) | Tech stack, cấu trúc thư mục, đọc realtime từ các database, gọi API, auth, push, môi trường. |
| FE-02 | [Màn hình & luồng](docs/02-man-hinh-va-luong.md) | Sơ đồ điều hướng, 22 màn hình (dữ liệu & API từng màn), đặc tả màn quan trọng, trạng thái chuẩn. |
| FE-03 | [UI/UX & câu chữ](docs/03-ui-ux-guideline.md) | Nguyên tắc, định dạng tiền/ngày, màu ngữ nghĩa, bộ thành phần, câu chữ theo mã lỗi, trợ năng. |
| FE-04 | [Lộ trình, kiểm thử, phát hành](docs/04-lo-trinh-va-kiem-thu.md) | Kế hoạch 4 tuần, kiểm thử, build APK, rủi ro, DoD. |
| FE-05 | [Nối Firebase & build iOS qua GitHub Actions + Sideloadly](docs/05-build-ios-sideloadly.md) | Tạo Web app Firebase, biến GitHub Environment, workflow build `.ipa` không ký, cài bằng Sideloadly, giới hạn Apple ID miễn phí. |

**Hợp đồng với backend (đọc bắt buộc):**
- [docs/03 — Đặc tả API](../docs/03-hop-dong-api.md)
- [docs/04 — Realtime, push, link, upload](../docs/04-hop-dong-realtime-va-thong-bao.md)

## Quy tắc vàng
1. **Không bao giờ ghi Firestore** — đọc realtime, ghi qua REST (Cloud API Gateway).
2. **Không dùng số thực cho tiền** — dùng `@gombill/domain-core` để xem trước phép chia.
3. **Type API sinh tự động** từ `openapi.yaml` — không viết tay.

---

## Bắt đầu

Yêu cầu: Node 24 (xem `.nvmrc` ở gốc repo), `corepack enable`, Android Studio (máy ảo) hoặc điện thoại có Expo Go / dev client.

```bash
# ở gốc repo
pnpm install
pnpm --filter @gombill/domain-core --filter @gombill/contracts build   # app import 2 package này
pnpm gen:openapi                                                     # contracts → backend/infra/gateway/openapi.yaml
pnpm --filter @gombill/mobile gen:api                                # openapi.yaml → src/data/schema.d.ts

cp frontend/.env.example frontend/.env.local                          # điền Firebase web config
pnpm --filter @gombill/mobile start
```

**Chạy cùng backend local** (xem [backend/README.md](../backend/README.md)): bật Firebase emulator + các service + `pnpm dev:gateway` (cổng 3000). Đặt `EXPO_PUBLIC_USE_EMULATORS=true`; máy ảo Android gọi máy host qua `10.0.2.2`.

Sau khi cài lần đầu, nên chạy `npx expo install --check` trong `frontend/` để Expo căn lại phiên bản các module native theo SDK.

> **pnpm + Metro:** repo đặt `nodeLinker: hoisted` trong `pnpm-workspace.yaml` (cách Expo khuyến nghị cho pnpm) — đã thử `expo export` bundle được.

---

## Bản đồ code

```text
frontend/
├── app/                          # expo-router: mỗi file = một màn; chỉ re-export screen từ src/features
│   ├── _layout.tsx               # QueryClient, AuthProvider, OfflineBanner, auth gate (Stack.Protected), mở push
│   ├── (auth)/ (onboarding)/ (tabs)/ groups/ join/ claim/ settings/ scan.tsx
├── src/
│   ├── data/                     # TẦNG DỮ LIỆU — mọi truy cập backend đi qua đây
│   │   ├── firebase.ts           # 1 app, 5 named database (identity/group/expense/ledger/notification-db)
│   │   ├── refs.ts               # đường dẫn đọc realtime (khớp docs/04 mục 1) — không có hàm ghi
│   │   ├── models.ts             # kiểu document app đọc (khớp docs/04 mục 2)
│   │   ├── realtime.ts           # useLiveDoc / useLiveQuery: mở listener khi mount, đóng khi unmount
│   │   ├── api.ts                # openapi-fetch: ID token, retry 401 một lần, unwrap → ApiError
│   │   └── schema.d.ts           # SINH TỰ ĐỘNG từ openapi.yaml
│   ├── features/<feature>/
│   │   ├── realtime/             # hook đọc: useGroup, useExpenses, useBalances, useInbox, useMe…
│   │   ├── api/                  # hook ghi (TanStack Query mutation): useCreateExpense, usePaymentQr…
│   │   ├── lib/                  # logic thuần, dễ test: preview phép chia, suy ra hành động công nợ
│   │   ├── components/ screens/
│   ├── shared/
│   │   ├── lib/                  # money.ts, date.ts, errors.ts (ApiError), idempotency.ts
│   │   ├── ui/                   # MoneyText, SavingButton, OfflineBanner, States, PlaceholderScreen, theme
│   │   └── config/env.ts         # EXPO_PUBLIC_*
│   └── i18n/vi.ts                # câu chữ theo mã lỗi — Record<ErrorCode, string> nên thiếu mã là TS báo
├── app.config.ts · eas.json · .env.example
```

### Luồng dữ liệu một lệnh ghi

```text
Bấm "Lưu" → useCreateExpense (Idempotency-Key giữ nguyên khi thử lại)
         → api.POST('/v1/groups/{groupId}/expenses')  ── Gateway ── expense-service
         → thành công: đóng màn. KHÔNG tự sửa danh sách —
           listener expense-db nhận khoản chi mới, listener ledger-db nhận số dư mới sau 1–3 giây.
         → lỗi: ApiError.code → i18n/vi.ts → hiển thị; fieldErrors → tô đỏ ô.
```

### Thêm một màn mới
1. Tạo route trong `app/` (re-export một screen) và khai báo trong `Stack.Protected` ở `app/_layout.tsx`.
2. Đọc dữ liệu: thêm path vào `src/data/refs.ts` + hook trong `features/<x>/realtime/` dùng `useLiveDoc/useLiveQuery`.
3. Ghi dữ liệu: hook trong `features/<x>/api/` gọi `unwrap(api.<METHOD>(path, …))`; lệnh tạo dùng `useIdempotencyKey`, lệnh sửa/xóa gửi `If-Match: ifMatch(version)`.
4. Có đủ 6 trạng thái chuẩn (FE-02 mục 5): loading, empty, lỗi, offline, đang lưu, không có quyền.

### Ranh giới import (CI kiểm tra bằng `pnpm check:boundaries`)
`frontend/` chỉ được import từ backend hai package: `@gombill/domain-core` (thuật toán chia tiền) và `@gombill/contracts` (mã lỗi, type). Không import code của service.

---

## Lệnh

| Lệnh | Việc |
|---|---|
| `pnpm --filter @gombill/mobile start` | Chạy Metro |
| `pnpm --filter @gombill/mobile typecheck` | Kiểm tra type |
| `pnpm --filter @gombill/mobile gen:api` | Sinh lại `src/data/schema.d.ts` (CI báo nếu lệch) |
| `pnpm --filter @gombill/mobile build:apk` | Build APK nội bộ (EAS profile `preview`) |
