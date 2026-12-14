# GomBill — Frontend (Mobile App)

**Stack (theo SRS):** React Native (Expo SDK) + TypeScript, Firebase Authentication, Cloud Firestore (realtime), `expo-camera`, `expo-contacts`, `expo-notifications`, `expo-sharing`, VietQR. Build `.apk` qua EAS.

## Tài liệu

| # | Tài liệu | Nội dung |
|---|---|---|
| FE-01 | [Kiến trúc ứng dụng](docs/01-kien-truc-ung-dung.md) | Tech stack, cấu trúc thư mục, đọc realtime từ các database, gọi API, auth, push, môi trường. |
| FE-02 | [Màn hình & luồng](docs/02-man-hinh-va-luong.md) | Sơ đồ điều hướng, 22 màn hình (dữ liệu & API từng màn), đặc tả màn quan trọng, trạng thái chuẩn. |
| FE-03 | [UI/UX & câu chữ](docs/03-ui-ux-guideline.md) | Nguyên tắc, định dạng tiền/ngày, màu ngữ nghĩa, bộ thành phần, câu chữ theo mã lỗi, trợ năng. |
| FE-04 | [Lộ trình, kiểm thử, phát hành](docs/04-lo-trinh-va-kiem-thu.md) | Kế hoạch 4 tuần, kiểm thử, build APK, rủi ro, DoD. |

**Hợp đồng với backend (đọc bắt buộc):**
- [docs/03 — Đặc tả API](../docs/03-hop-dong-api.md)
- [docs/04 — Realtime, push, link, upload](../docs/04-hop-dong-realtime-va-thong-bao.md)

## Quy tắc vàng
1. **Không bao giờ ghi Firestore** — đọc realtime, ghi qua REST (Cloud API Gateway).
2. **Không dùng số thực cho tiền** — dùng `@gombill/domain-core` để xem trước phép chia.
3. **Type API sinh tự động** từ `openapi.yaml` — không viết tay.
