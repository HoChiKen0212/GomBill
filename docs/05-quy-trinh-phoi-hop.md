# 05 — QUY TRÌNH PHỐI HỢP FE ↔ BE — GomBill

> Mục tiêu: hai người (BE và FE) làm **song song** suốt 4 tuần, ít phải chờ nhau, ít vỡ tích hợp. Tài liệu này chỉ nói về cách làm việc, không thay đổi kiến trúc.

## 1. Cấu trúc repository

```text
GomBill/
├── docs/          # Tài liệu chung: nghiệp vụ, tổng quan, API, realtime, quy trình
├── backend/       # Bạn BE: 5 service, outbox-relay, packages (domain-core, contracts, platform), infra
│   ├── README.md
│   └── docs/
├── frontend/      # Bạn FE: Expo app
│   ├── README.md
│   └── docs/
├── pnpm-workspace.yaml   # backend/apps/*, backend/packages/*, frontend
└── README.md
```

- Một repo, một pnpm workspace: `frontend/` import `@gombill/domain-core` (xem trước phép chia) và `@gombill/contracts` (type API) qua `workspace:*`.
- `backend/` và `frontend/` build, test, deploy độc lập.

### 1.1. CODEOWNERS

```text
/backend/                       @be-owner
/frontend/                      @fe-owner
/backend/packages/contracts/    @be-owner @fe-owner
/backend/packages/domain-core/  @be-owner @fe-owner
/docs/                          @be-owner @fe-owner
```
*(Thay bằng tài khoản GitHub thật.)*

### 1.2. CI theo đường dẫn

| Thay đổi ở | CI chạy |
|---|---|
| `backend/**` | Lint, test (Firebase Emulator), build image, deploy `dev` khi merge |
| `frontend/**` | Lint, typecheck, test |
| `backend/packages/contracts/**`, `domain-core/**` | Như backend + **typecheck frontend** |

---

## 2. Làm việc theo hợp đồng API

1. Trước khi code một tính năng, BE cập nhật schema trong `backend/packages/contracts` (request, response, mã lỗi) → sinh `openapi.yaml`. PR gắn nhãn `contract-change`, FE duyệt trong ngày.
2. FE sinh type từ `openapi.yaml` và làm màn hình với **mock** (MSW hoặc Prism dựng từ `openapi.yaml`); dữ liệu Firestore dùng file mẫu theo schema ở [04](04-hop-dong-realtime-va-thong-bao.md).
3. BE cài API thật, deploy lên `dev`.
4. Ghép trên `dev`, đối chiếu tiêu chí nghiệm thu trong [01](01-phan-tich-nghiep-vu.md).

---

## 3. Dữ liệu cho môi trường `dev`

- BE cung cấp script seed: vài tài khoản test và 3 nhóm mẫu (nhóm mới tạo, nhóm đang có nợ chéo, nhóm đã tất toán xong). Mật khẩu test để trong file `.env.example` của backend, không dán vào chat.
- Thử quét QR: dùng tài khoản ngân hàng thật của thành viên dự án với số tiền nhỏ (VietQR không có sandbox chuyển tiền).

---

## 4. Lịch song song 4 tuần

Bám theo lộ trình backend ([backend/docs/04](../backend/docs/04-lo-trinh-va-cau-truc.md)) và frontend ([frontend/docs/04](../frontend/docs/04-lo-trinh-va-kiem-thu.md)).

| Tuần | Backend | Frontend | Điểm hẹn cuối tuần (demo chung) |
|---|---|---|---|
| **1** | Monorepo, `platform`, `contracts`, `domain-core`; identity-service; group-service (tạo nhóm, mã mời, tham gia, guest); outbox-relay; CI. | Khởi tạo Expo + Firebase Auth; đăng nhập/đăng ký; thiết lập ngân hàng; Dashboard; tạo nhóm; mời/quét QR; tham gia; thêm khách. | Tạo tài khoản, tạo nhóm, người thứ hai quét QR tham gia. |
| **2** | expense-service (CRUD, signed URL, history); ledger-service (số dư, rút gọn nợ); security rules + indexes; deploy `dev`. | Form thêm/sửa khoản chi (3 kiểu chia, xem trước); chụp/nén/upload bill; tab Chi tiêu & Công nợ (realtime). | Hai máy thêm khoản chi, số dư cập nhật realtime trên cả hai. |
| **3** | Tất toán 2 bước, VietQR; nhận hồ sơ guest; notification-service cơ bản (thiết bị, push theo sự kiện). | Modal VietQR (lưu/chia sẻ); xác nhận/từ chối/hủy; ghi nhận tiền mặt; nhận hồ sơ khách; đăng ký push; link mời/nhận hồ sơ. | Quét QR bằng app ngân hàng thật, xác nhận, số dư về 0. |
| **4** | Nhắc nợ thủ công + tự động; hộp thư; job đối soát; Gateway + IAM production; E2E; deploy `prod`. | Nút Nhắc nợ; hộp thư; cài đặt thông báo; trạng thái loading/offline/lỗi; kiểm thử thiết bị thật; build `.apk`. | Kịch bản E2E đầy đủ trên `prod`; phát hành APK nội bộ. |

---

## 5. Nhịp làm việc

| Hoạt động | Khi nào | Nội dung |
|---|---|---|
| Đồng bộ nhanh | Hằng ngày, 10 phút | Hôm qua/hôm nay/đang chờ ai. |
| Review hợp đồng | Khi có PR `contract-change` | Trả lời trong ngày. |
| Demo chung | Cuối mỗi tuần | Chạy điểm hẹn ở mục 4 trên thiết bị thật. |
| Báo lỗi tích hợp | Bất kỳ lúc nào | Kèm `traceId` trong phản hồi lỗi, màn hình, bước tái hiện. |

---

## 6. Definition of Ready & Done (chung)

**Ready:** story có tiêu chí nghiệm thu trong [01](01-phan-tich-nghiep-vu.md); schema API liên quan đã merge và có mock.

**Done:** API chạy trên `dev`; màn hình FE chạy với `dev` (không phải mock) và có đủ trạng thái; tiêu chí nghiệm thu được cả hai kiểm tra trên ít nhất một máy Android thật.
