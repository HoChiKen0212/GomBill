# FE-02 — DANH SÁCH MÀN HÌNH & LUỒNG NGƯỜI DÙNG — GomBill Frontend

> SRS có 5 màn hình chính (Onboarding & Bank Setup, Dashboard, Group Detail, Add Expense, VietQR Payment Modal). Khi phủ hết user story trong [docs/01](../../docs/01-phan-tich-nghiep-vu.md), app cần thêm một số màn phụ. Mỗi màn dưới đây ghi rõ đọc dữ liệu từ đâu và gọi API nào.

## 1. Sơ đồ điều hướng

```mermaid
flowchart TD
    subgraph AUTH["Chưa đăng nhập"]
        SI[Đăng nhập] <--> SU[Đăng ký]
        SI --> FP[Quên mật khẩu]
    end
    SU --> BS[Thiết lập ngân hàng]
    SI --> DB
    BS --> DB

    subgraph TABS["Tab bar"]
        DB[🏠 Dashboard]
        NT[🔔 Thông báo]
        PF[👤 Tài khoản]
    end

    DB --> NG[Tạo nhóm]
    DB --> SC[Quét QR / nhập mã] --> JN[Tham gia]
    DB --> GD[Chi tiết nhóm]

    subgraph GROUP["Chi tiết nhóm"]
        GD --> T1[Tab Chi tiêu] --> ED[Chi tiết khoản chi] --> EE[Sửa khoản chi]
        GD --> T2[Tab Công nợ]
        GD --> T3[Tab Thành viên] --> INV[Mời: QR/link/danh bạ]
        T3 --> AG[Thêm khách]
        T3 --> MD[Chi tiết thành viên<br/>tạo link nhận hồ sơ]
        GD --> AE[➕ Thêm khoản chi]
        T2 --> QR[Modal VietQR]
        T2 --> RP[Ghi nhận tiền mặt]
        T2 --> SD[Chi tiết tất toán]
    end

    PF --> BK[Ngân hàng nhận tiền]
    PF --> NS[Cài đặt thông báo]
    NT --> SD & ED & T2
    LINK((Link mời /<br/>nhận hồ sơ)) --> JN & CL[Nhận hồ sơ khách]
```

---

## 2. Bảng màn hình

| # | Màn hình | Đọc | Ghi (API) | Story |
|---|---|---|---|---|
| S01 | Đăng nhập | — | Firebase Auth → `me:bootstrap` | US-01 |
| S02 | Đăng ký | — | Firebase Auth → `me:bootstrap` | US-01 |
| S03 | Quên mật khẩu | — | Firebase Auth | — |
| S04 | Ngân hàng nhận tiền *(SRS: Bank Setup)* | `GET /v1/banks`, `identity-db/users/{uid}` | `PUT/DELETE /v1/me/payment-account` | US-01 |
| S05 | Dashboard *(SRS)* | `group-db/groups` (của tôi), `GET /v1/me/summary` | — | US-08 |
| S06 | Tạo nhóm | — | `POST /v1/groups` | US-02 |
| S07 | Quét QR / nhập mã | camera | — | US-03 |
| S08 | Tham gia nhóm | — | `POST /v1/groups:join` | US-03 |
| S09 | Chi tiết nhóm — tab Chi tiêu *(SRS)* | `group-db/groups/{g}`, `expense-db/.../expenses` | — | US-06 |
| S10 | Chi tiết nhóm — tab Công nợ *(SRS)* | `ledger-db/balances/{g}`, `group-db/groups/{g}` | `POST /reminders` | US-08, US-12 |
| S11 | Chi tiết nhóm — tab Thành viên | `group-db/groups/{g}` | `:leave` | US-04 |
| S12 | Thêm/sửa khoản chi *(SRS: Add Expense)* | `group-db/groups/{g}`; khoản chi (khi sửa) | `receipts:upload-url`, `POST/PUT expenses` | US-06, US-07 |
| S13 | Chi tiết khoản chi | `expense-db/.../expenses/{e}`, `history`; `receipts/...:download-url` | `DELETE expenses` | US-07 |
| S14 | Modal VietQR *(SRS)* | `GET payment-qr` | `POST settlements` | US-09 |
| S15 | Ghi nhận tiền mặt | `group-db/groups/{g}`, `balances/{g}` | `settlements:record` | US-11 |
| S16 | Chi tiết tất toán | `ledger-db/groups/{g}/settlements/{s}` | `:confirm / :reject / :cancel` | US-10 |
| S17 | Mời thành viên | `group-db/groups/{g}` (`inviteCode`) | `invite-code:rotate` | US-02, US-03 |
| S18 | Thêm khách | `group-db/groups/{g}` | `POST guests` | US-04 |
| S19 | Chi tiết thành viên | `group-db/groups/{g}` | `PATCH/DELETE members`, `claim-links` | US-05 |
| S20 | Nhận hồ sơ khách | — | `POST /v1/guest-claims:accept` | US-05 |
| S21 | Thông báo | `notification-db/users/{uid}/inbox` | `notifications:mark-read` | US-13 |
| S22 | Tài khoản & cài đặt | `identity-db/users/{uid}`, `GET preferences` | `PATCH /v1/me`, `PUT preferences`, `DELETE /v1/me` | US-12 |

---

## 3. Đặc tả các màn hình quan trọng

### S05 — Dashboard
- **Thẻ tổng quan** (SRS): "Bạn đang nợ" / "Bạn sắp nhận" từ `GET /v1/me/summary`.
- **Banner** "Thêm tài khoản ngân hàng để bạn bè trả tiền cho bạn" nếu `users/{uid}.paymentAccount == null`.
- **Danh sách nhóm** từ `group-db`: tên, số thành viên; nhóm lưu trữ xếp cuối.
- **Hành động:** "Tạo nhóm", "Quét mã tham gia".
- **Trạng thái:** skeleton · empty ("Chưa có nhóm nào — tạo nhóm đầu tiên hoặc quét mã của bạn bè") · offline banner.

### S09 — Tab Chi tiêu
- Danh sách khoản chi realtime theo `expenseDate` (mới nhất trên cùng), nhóm theo ngày.
- Mỗi mục: tiêu đề, "A đã trả 600.000đ", **phần của bạn** (từ `splits`), biểu tượng ảnh nếu có bill.
- Tên người lấy từ `group.members[memberId].displayName`.
- Nút "➕ Thêm khoản chi" (ẩn khi nhóm lưu trữ).

### S10 — Tab Công nợ
- **Số dư của tôi** (`net[me]`), dòng phụ nếu khác `provisional[me]`.
- "Đang cập nhật số dư…" khi khoản chi mới nhất mới hơn `lastExpenseVersionAt`.
- **Bạn cần trả**: gợi ý `from == me` → **Thanh toán** (S14).
- **Bạn sẽ nhận**: gợi ý `to == me` → **Nhắc nợ** (gặp `RATE_LIMITED` → vô hiệu, "Thử lại sau X giờ").
- **Đang chờ xác nhận**: `pending`; `to == me` → **Xác nhận / Chưa nhận được**; `from == me` → **Hủy**.
- **Các thành viên khác** (thu gọn): gợi ý giữa người khác.
- Empty: "Mọi người đã hết nợ 🎉".

### S12 — Thêm/Sửa khoản chi (SRS: Add Expense)
| Thành phần | Chi tiết |
|---|---|
| Tên khoản chi | Bắt buộc. |
| Tổng tiền | Bàn phím số, tự chấm phân cách nghìn, > 0, ≤ 10 tỷ (BR-01). |
| Người trả | Mặc định là tôi; chọn từ thành viên (kể cả khách). |
| Ảnh hóa đơn | Chụp/chọn → nén → upload qua signed URL (SRS). |
| Kiểu chia | **Chia đều / Số tiền cụ thể / Theo %** (SRS). |
| Chia đều | Chọn người tham gia (mặc định tất cả). |
| Số tiền cụ thể | Ô nhập từng người + dòng "Còn lại: X đ" (đỏ nếu ≠ 0). |
| Theo % | Ô % (tối đa 2 số lẻ) + "Còn lại: X%". |
| Xem trước | Phần của từng người tính bằng `domain-core` (giống BE): 100.000đ/3, A trả → 33.334 / 33.333 / 33.333. |
| Lưu | `POST expenses` với Idempotency-Key; xong → đóng màn, danh sách tự cập nhật qua listener. |
| Sửa | Mở từ `splitInput` + `version`; gặp `412` → "Khoản chi vừa được người khác cập nhật", tải lại. |

### S14 — Modal VietQR (SRS)
1. Mở → `GET payment-qr`. Gặp `PAYEE_NO_BANK_ACCOUNT` → chuyển sang S15.
2. Hiển thị: ảnh QR (`qrImageUrl`), ngân hàng, `accountName`, `accountNumberMasked`, số tiền, nội dung `GOMBILL <paymentRef>` (nút sao chép).
3. **Lưu/Chia sẻ mã QR** (SRS, `expo-sharing`): tải ảnh về bộ nhớ tạm rồi chia sẻ.
4. **Tôi đã chuyển khoản** (SRS) → xác nhận → `POST settlements { paymentToken }` → đóng modal; mục "Đang chờ xác nhận" xuất hiện ở S10, nút thanh toán tới người này bị khóa.

### S16 — Chi tiết tất toán
- Ai → ai, số tiền, phương thức, mã tham chiếu, lịch sử trạng thái (`statusHistory`).
- Chủ nợ + `PENDING`: **Xác nhận đã nhận** · **Chưa nhận được** (nhập lý do).
- Người nợ + `PENDING`: **Hủy**; `REJECTED`: hiển thị lý do + "Thanh toán lại".

### S17, S19, S20 — Mời & nhận hồ sơ
- S17: QR sinh từ `https://gombill.app/join/{inviteCode}`, mã chữ, nút chia sẻ link, nút **chọn từ danh bạ** (đọc trên máy, mở SMS/Zalo kèm link — không gửi danh bạ lên server, G15), Admin có nút **Đổi mã**.
- S19: Admin bấm "Gửi link nhận hồ sơ" → `claim-links` → chia sẻ link.
- S20: mở link → `POST /v1/guest-claims:accept` → thành công thì vào nhóm; `CLAIM_LINK_INVALID` / `ALREADY_MEMBER` có màn báo lỗi riêng.

---

## 4. Luồng trả nợ

`Push nhắc nợ` → S10 → **Thanh toán** → S14 → mở app ngân hàng, quét QR → quay lại → **Tôi đã chuyển khoản** → chủ nợ nhận push → S16 **Xác nhận** → người nợ nhận push → số dư về 0.

---

## 5. Trạng thái chuẩn mọi màn hình phải có

| Trạng thái | Cách thể hiện |
|---|---|
| Loading lần đầu | Skeleton theo hình dạng nội dung. |
| Empty | Một câu + một nút hành động chính. |
| Lỗi | Câu theo mã lỗi + "Thử lại". |
| Offline | Banner trên cùng; nút ghi bị vô hiệu (G16). |
| Đang lưu | Nút hiển thị spinner, chặn bấm lặp. |
| Không có quyền | `permission-denied` / `NOT_GROUP_MEMBER` → về Dashboard + thông báo nhẹ. |
