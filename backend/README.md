# GomBill — Backend

**Stack:** Node.js 24 LTS, TypeScript, NestJS, Cloud Run, Cloud API Gateway, Firestore (named databases), Pub/Sub, Firebase Auth, Cloud Storage, Cloud Scheduler.

## Tài liệu

| # | Tài liệu | Nội dung |
|---|---|---|
| BE-01 | [Kiến trúc microservice](docs/01-kien-truc-microservice.md) | ADR, sơ đồ, phân rã 5 service, giao tiếp đồng bộ/bất đồng bộ, outbox, luồng chính, bảo mật, hạ tầng. |
| BE-02 | [Sự kiện & API nội bộ](docs/02-su-kien-va-api-noi-bo.md) | Endpoint `/internal/*`, catalog sự kiện CloudEvents, ma trận phát/nhận. |
| BE-03 | [Dữ liệu & thuật toán](docs/03-du-lieu-va-thuat-toan.md) | Schema từng database, security rules, indexes, chia tiền, số dư, rút gọn nợ, VietQR. |
| BE-04 | [Cấu trúc, lộ trình, kiểm thử](docs/04-lo-trinh-va-cau-truc.md) | Thư mục code, kế hoạch 4 tuần, backlog, kiểm thử, rủi ro, DoD. |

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
