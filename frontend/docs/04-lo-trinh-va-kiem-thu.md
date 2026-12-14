# FE-04 — LỘ TRÌNH, KIỂM THỬ & PHÁT HÀNH — GomBill Frontend

## 1. Lộ trình 4 tuần (phần frontend)

Khớp lịch chung ở [docs/05-quy-trinh-phoi-hop.md](../../docs/05-quy-trinh-phoi-hop.md). Mỗi tuần bắt đầu bằng **mock** (từ `openapi.yaml` + dữ liệu Firestore mẫu), kết thúc bằng **ghép với `dev` thật**.

| Tuần | Màn hình / việc | Phụ thuộc BE | Hoàn thành khi |
|---|---|---|---|
| **1** | Khởi tạo Expo + TypeScript, Firebase Auth (AsyncStorage), kết nối 5 named database, client API sinh từ OpenAPI; S01–S08, S11, S17, S18. | identity-service, group-service trên `dev`. | Hai máy: tạo nhóm, quét QR tham gia. |
| **2** | S09, S10 (hiển thị), S12, S13: danh sách khoản chi realtime, số dư, thêm/sửa/xóa khoản chi, xem trước phép chia bằng `domain-core`, chụp/nén/upload bill. | expense-service, ledger-service (số dư), rules + indexes trên `dev`. | Thêm khoản chi trên máy A, máy B thấy khoản chi + số dư mới. |
| **3** | S14, S15, S16, S19, S20: VietQR (lưu/chia sẻ), tất toán 2 bước, tiền mặt, nhận hồ sơ khách; đăng ký push + điều hướng khi bấm; link mời/nhận hồ sơ. | ledger settlements, group claim, notification devices + push. | Quét QR bằng app ngân hàng thật, xác nhận; bấm push mở đúng màn. |
| **4** | Nút Nhắc nợ, S21, S22, banner offline, trạng thái lỗi, kiểm thử thiết bị thật, build `.apk`. | Nhắc nợ, hộp thư, preferences. | Kịch bản E2E chạy qua trên `prod`; APK nội bộ phát hành. |

### 1.1. Cắt giảm khi trễ (từ dưới lên)
1. *(Không cắt)* Đăng nhập, ngân hàng, nhóm, khoản chi, Công nợ, VietQR, xác nhận.
2. *(Không cắt)* Push cho tất toán.
3. Nhận hồ sơ khách (S19, S20).
4. Cài đặt thông báo chi tiết.
5. Lịch sử phiên bản khoản chi.

---

## 2. Kiểm thử

| Tầng | Công cụ | Phạm vi |
|---|---|---|
| Unit | Jest | `lib/money` (định dạng, nhập liệu), `lib/errors`, logic chọn nút theo vai trò ở tab Công nợ. |
| Component | React Native Testing Library + mock API | `SplitEditor` (3 chế độ, dòng "Còn lại", ví dụ 100.000đ/3), form khoản chi gặp `SPLIT_SUM_MISMATCH` và `412`. |
| Dữ liệu mẫu | Firestore emulator hoặc dữ liệu giả | S05/S09/S10 với 3 kịch bản: nhóm mới, nhóm nợ chéo, nhóm đã tất toán. |
| E2E | Maestro (hoặc Detox) trên Android + `dev` | Đăng ký → ngân hàng → tạo nhóm; thêm khoản chi 3 kiểu; thanh toán → xác nhận (2 tài khoản). |
| Thủ công trên máy thật | Danh sách kiểm | Quét QR với ≥ 3 app ngân hàng phổ biến; push khi app đóng/mở/nền; link mời từ Zalo/Messenger; Android tầm trung. |

---

## 3. Build & phát hành

| Việc | Cách làm |
|---|---|
| Build APK (SRS) | `eas build -p android --profile preview` với `buildType: apk`. |
| Bản production | Profile `production`. |
| Push Android | Upload FCM V1 credentials lên EAS để Expo Push gửi được tới Android. |
| Phiên bản | `version` theo SemVer, `android.versionCode` tự tăng. |

---

## 4. Rủi ro (phần frontend)

| # | Rủi ro | Giảm thiểu |
|---|---|---|
| F1 | API đổi giữa chừng làm vỡ màn hình. | Type sinh tự động từ `openapi.yaml` → typecheck báo ngay; FE duyệt PR `contract-change`. |
| F2 | Nhiều listener tới 5 database làm chậm/tốn pin. | Chỉ mở listener ở màn đang xem; giới hạn số bản ghi; đóng khi rời màn. |
| F3 | QR không quét được ở một số app ngân hàng. | Thử sớm ngày đầu tuần 3; nút sao chép số tài khoản/nội dung làm phương án dự phòng. |
| F4 | Push không tới trên một số máy Android (tối ưu pin). | Hộp thư trong app; hướng dẫn tắt tối ưu pin. |
| F5 | Mất mạng giữa chừng khi đang ở quán/đi du lịch. | Banner offline; vô hiệu nút ghi; Idempotency-Key cho phép bấm lại an toàn khi có mạng. |

---

## 5. Definition of Done (frontend)

- Màn hình chạy với `dev` thật (không phải mock), đủ trạng thái loading/empty/error/offline.
- Không có chuỗi hiển thị viết cứng ngoài `i18n/vi.ts`; mọi lỗi API đi qua `lib/errors`.
- Không dùng số thực cho tiền; logic tiền/chia có test.
- Kiểm tra trên ít nhất 1 máy Android thật.
- Tiêu chí nghiệm thu của story trong [docs/01](../../docs/01-phan-tich-nghiep-vu.md) được BE và FE cùng xác nhận.
