# 02 — TỔNG QUAN HỆ THỐNG (FE + BE) — GomBill

> **Đối tượng đọc:** cả Backend và Frontend.
> **Kiến trúc:** microservice như đã thiết kế — 5 service trên Cloud Run, Cloud API Gateway, Pub/Sub, mỗi service một Firestore database. Chi tiết đầy đủ ở [backend/docs/01-kien-truc-microservice.md](../backend/docs/01-kien-truc-microservice.md). Tài liệu này chỉ tóm tắt những gì **cả hai bên** cần biết: ai sở hữu phần nào và FE nói chuyện với BE qua những kênh nào.

## 1. Sơ đồ tổng thể

```mermaid
flowchart LR
    subgraph FE["📱 frontend/ — Expo app"]
        UI[Màn hình]
        FSDK[Firestore SDK<br/>chỉ đọc realtime]
        ASDK[Firebase Auth SDK]
        PN[expo-notifications]
    end

    ASDK -- đăng nhập --> FAUTH[(Firebase Auth)]
    UI -- "① REST + ID token" --> GW[Cloud API Gateway]

    subgraph BE["☁️ backend/ — Cloud Run"]
        IDS[identity-service]
        GRS[group-service]
        EXS[expense-service]
        LGS[ledger-service]
        NTS[notification-service]
        PS{{Pub/Sub}}
    end

    GW --> IDS & GRS & EXS & LGS & NTS
    IDS --- IDDB[(identity-db)]
    GRS --- GRDB[(group-db)]
    EXS --- EXDB[(expense-db)]
    LGS --- LGDB[(ledger-db)]
    NTS --- NTDB[(notification-db)]
    IDS & GRS & EXS & LGS & NTS <-. sự kiện .-> PS

    FSDK -. "② onSnapshot (chỉ đọc)" .-> IDDB & GRDB & EXDB & LGDB & NTDB
    NTS -- "③ Expo Push" --> PN
    UI -- "④ PUT ảnh (signed URL)" --> GCS[(Cloud Storage)]
```

### 1.1. Bốn kênh giao tiếp FE ↔ BE

| Kênh | Hướng | Dùng cho | Hợp đồng |
|---|---|---|---|
| ① **REST qua Cloud API Gateway** | FE → BE | Mọi lệnh thay đổi dữ liệu; vài truy vấn không cần realtime (sinh QR, tổng quan Dashboard, danh sách ngân hàng). | [03-hop-dong-api.md](03-hop-dong-api.md) |
| ② **Firestore realtime (chỉ đọc)** | BE → FE | Nhóm, khoản chi, số dư, tất toán, hộp thư, hồ sơ của mình — đọc trực tiếp từ database của từng service. | [04-hop-dong-realtime-va-thong-bao.md](04-hop-dong-realtime-va-thong-bao.md) |
| ③ **Push notification** | BE → FE | Báo sự kiện khi app đóng (khoản chi mới, nhắc nợ, tất toán). | [04 — mục 3](04-hop-dong-realtime-va-thong-bao.md) |
| ④ **Upload file qua signed URL** | FE → Cloud Storage | Ảnh hóa đơn, ảnh đại diện. | [04 — mục 5](04-hop-dong-realtime-va-thong-bao.md) |

> Quy tắc vàng: **FE không bao giờ ghi Firestore** (security rules `write: false` ở mọi database). Đọc = realtime, ghi = REST.

---

## 2. Ranh giới trách nhiệm

| Hạng mục | Frontend | Backend | Cùng duyệt |
|---|---|---|---|
| Giao diện, điều hướng, trạng thái loading/empty/error/offline | ✔ | | |
| Nén ảnh, quét QR, đọc danh bạ trên máy, chia sẻ QR | ✔ | | |
| Thông điệp lỗi tiếng Việt (map từ mã lỗi) | ✔ | | |
| Xin quyền & đăng ký push token, xử lý bấm thông báo | ✔ | | |
| Cấu hình deep link trong app | ✔ | | |
| 5 service, quy tắc nghiệp vụ, phân quyền, tính tiền chính thức | | ✔ | |
| API Gateway, Pub/Sub, outbox, security rules, hạ tầng | | ✔ | |
| Gửi push, nhắc nợ tự động | | ✔ | |
| `backend/packages/contracts` — schema API & sự kiện, sinh `openapi.yaml` | | Viết | ✔ FE duyệt phần API |
| `backend/packages/domain-core` — chia tiền, VietQR | | Viết | ✔ FE dùng để xem trước phép chia |
| Tài liệu nghiệp vụ [01](01-phan-tich-nghiep-vu.md) | | | ✔ |

---

## 3. Luồng đầu-cuối mẫu: thêm khoản chi

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant FE as App (FE)
    participant GW as API Gateway
    participant EX as expense-service
    participant LG as ledger-service
    participant DB as expense-db / ledger-db
    U->>FE: Điền form, bấm Lưu
    FE->>FE: domain-core tính thử phần chia (xem trước)
    FE->>GW: POST /v1/groups/{g}/expenses (Idempotency-Key)
    GW->>EX: chuyển tiếp (ID token hợp lệ)
    EX-->>FE: 201 expense v1
    DB-->>FE: onSnapshot expense-db → khoản chi xuất hiện trong danh sách
    EX-)LG: expense.created (Pub/Sub)
    LG->>DB: cập nhật balances/{g}
    DB-->>FE: onSnapshot ledger-db → số dư mới (1–3 giây sau)
```

---

## 4. Môi trường

| Môi trường | Backend chạy ở | Frontend trỏ tới | Dùng khi |
|---|---|---|---|
| `mock` | — | Mock sinh từ `openapi.yaml` + dữ liệu Firestore mẫu | FE làm màn hình trước khi BE xong API. |
| `local` | Firebase Emulator + service chạy local | Từng service local + Firestore emulator | BE phát triển; FE ghép thử khi cần debug sâu. |
| `dev` | Project `gombill-dev`, tự deploy khi merge `main` | Gateway `dev` + Firestore `gombill-dev` | Môi trường tích hợp hằng ngày của cả hai. |
| `prod` | Project `gombill-prod`, deploy theo tag | Gateway `prod` + Firestore `gombill-prod` | Phát hành. |

Cách hai người phối hợp hằng ngày: [05-quy-trinh-phoi-hop.md](05-quy-trinh-phoi-hop.md).
