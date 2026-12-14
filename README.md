# GomBill — Chia tiền nhóm & Nhắc nợ tự động tích hợp VietQR

App mobile (Expo) + backend **microservice** trên Firebase / Google Cloud: 5 service trên Cloud Run (identity, group, expense, ledger, notification), Cloud API Gateway, Pub/Sub, mỗi service một Firestore database.

## Cấu trúc repo

```text
GomBill/
├── docs/        📘 Tài liệu chung — nghiệp vụ, tổng quan, API, realtime, quy trình (cả hai cùng đọc)
├── backend/     ⚙️  Phần Backend — 5 microservice, outbox-relay, packages, hạ tầng
├── frontend/    📱 Phần Frontend — Expo app (template kiến trúc)
├── scripts/     🔧 check-boundaries.mjs — kiểm tra quy tắc import giữa các phần
└── package.json · pnpm-workspace.yaml · turbo.json   # monorepo pnpm + Turborepo
```

## Bắt đầu nhanh

```bash
corepack enable       # dùng đúng pnpm theo "packageManager" (Node 24, xem .nvmrc)
pnpm install
pnpm build            # build toàn bộ (turbo)
pnpm test             # unit test
pnpm check:boundaries # quy tắc import
```

Chạy backend local: [backend/README.md › Chạy local](backend/README.md#chạy-local). Chạy app: [frontend/README.md › Bắt đầu](frontend/README.md#bắt-đầu).

## Đọc theo vai trò

| Bạn là | Đọc theo thứ tự |
|---|---|
| **Cả hai** | [01 Nghiệp vụ](docs/01-phan-tich-nghiep-vu.md) → [02 Tổng quan hệ thống](docs/02-tong-quan-he-thong.md) → [03 API](docs/03-hop-dong-api.md) → [04 Realtime & push](docs/04-hop-dong-realtime-va-thong-bao.md) → [05 Quy trình phối hợp](docs/05-quy-trinh-phoi-hop.md) |
| **Backend** | + [backend/](backend/README.md) |
| **Frontend** | + [frontend/](frontend/README.md) |

## Tài liệu chung (`docs/`)

| # | Tài liệu | Nội dung |
|---|---|---|
| 01 | [Phân tích nghiệp vụ](docs/01-phan-tich-nghiep-vu.md) | Phạm vi, 17 điểm cần làm rõ của SRS, BR-01→17, user story & tiêu chí nghiệm thu, state machine, NFR, câu hỏi cho PO. |
| 02 | [Tổng quan hệ thống](docs/02-tong-quan-he-thong.md) | Sơ đồ microservice nhìn từ FE + BE, 4 kênh giao tiếp, ranh giới trách nhiệm, môi trường. |
| 03 | [Đặc tả API](docs/03-hop-dong-api.md) | Quy ước REST, mã lỗi & cách FE xử lý, endpoint của từng service. |
| 04 | [Realtime, push, link, upload](docs/04-hop-dong-realtime-va-thong-bao.md) | Collection app được đọc trong từng database, loại push, link mời, upload ảnh. |
| 05 | [Quy trình phối hợp](docs/05-quy-trinh-phoi-hop.md) | Cấu trúc repo, CODEOWNERS, làm việc theo hợp đồng API, lịch song song 4 tuần. |
