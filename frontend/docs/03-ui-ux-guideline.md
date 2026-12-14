# FE-03 — HƯỚNG DẪN UI/UX & CÂU CHỮ — GomBill Frontend

## 1. Nguyên tắc trải nghiệm

1. **Không ngại ngùng.** Sản phẩm sinh ra để bạn bè khỏi phải đòi nợ nhau. Câu chữ luôn nhẹ nhàng, không dùng từ "nợ xấu", "quá hạn", "phạt". Ưu tiên "còn", "nhắc nhẹ", "chờ xác nhận".
2. **Tiền phải rõ ràng tuyệt đối.** Số tiền luôn đủ chữ số, có phân cách nghìn, không làm tròn, không viết tắt "200k" trong màn hình giao dịch.
3. **Trạng thái luôn rõ ràng.** Khi đang lưu, đang cập nhật số dư hay đang offline, người dùng luôn thấy được.
4. **Một hành động chính mỗi màn.** Thanh toán, Xác nhận, Lưu — nổi bật; các hành động khác ở mức phụ.
5. **Dùng được bằng một tay, khi đang đứng ở quán.** Nút chính ở nửa dưới màn hình; vùng chạm ≥ 44×44pt.

## 2. Định dạng

| Loại | Quy ước | Ví dụ |
|---|---|---|
| Tiền | `lib/money.ts`: dấu chấm phân cách nghìn + hậu tố `đ` | `1.250.000đ` |
| Tiền có dấu | Chỉ dùng màu + nhãn, **không** dùng dấu `-` cho người dùng | "Bạn đang nợ 200.000đ" thay vì "-200.000đ" |
| Ô nhập tiền | Bàn phím số, tự định dạng khi gõ, không cho số thập phân | `600.000` |
| Phần trăm | Tối đa 2 số lẻ, dấu phẩy thập phân | `33,33%` |
| Ngày (gần) | Tương đối | "Vừa xong", "2 giờ trước", "Hôm qua" |
| Ngày (xa) | `dd/MM/yyyy` | `13/12/2026` |
| Tên khách | Kèm nhãn nhỏ "Khách" | `Lê Văn C · Khách` |
| Số tài khoản | Che, chỉ hiện 4 số cuối | `******6789` |

## 3. Màu ngữ nghĩa

| Ngữ nghĩa | Token | Dùng cho |
|---|---|---|
| Được nhận | `color.positive` (xanh lá) | Số dư dương, "Bạn sắp nhận" |
| Đang nợ | `color.attention` (**cam**, không dùng đỏ) | Số dư âm, "Bạn cần trả" — tránh cảm giác bị phạt |
| Chờ xác nhận | `color.pending` (vàng hổ phách) | Chip `PENDING`, khoản đang gửi |
| Đã xong | `color.neutral` (xám) | Số dư 0, `CONFIRMED` trong lịch sử |
| Lỗi | `color.danger` (đỏ) | Lỗi form, lệnh thất bại, `REJECTED` |
| Thương hiệu | `color.brand` | Nút chính, tab đang chọn |

Hỗ trợ dark mode từ đầu (token có hai giá trị). Màu không phải tín hiệu duy nhất — luôn kèm chữ/biểu tượng.

## 4. Bộ thành phần (design system tối thiểu)

| Thành phần | Mô tả | Dùng ở |
|---|---|---|
| `MoneyText` | Hiển thị tiền + màu ngữ nghĩa + nhãn trợ năng ("hai trăm nghìn đồng") | Mọi nơi |
| `AmountInput` | Ô nhập tiền định dạng sẵn, giới hạn 10 tỷ | S12, S14, S15 |
| `MemberAvatar` | Ảnh/chữ cái đầu; viền nét đứt cho khách | Mọi nơi |
| `MemberPicker` | Chọn một/nhiều thành viên | S12, S15 |
| `SplitEditor` | 3 chế độ chia + dòng "Còn lại" + xem trước | S12 |
| `BalanceSummaryCard` | Thẻ "đang nợ / sắp nhận" | S05, S10 |
| `SuggestionRow` | "B → A 200.000đ" + nút hành động theo vai trò | S10 |
| `SettlementStatusChip` | PENDING / CONFIRMED / REJECTED / CANCELLED | S09, S10, S16 |
| `ExpenseItem` | Mục khoản chi: tiêu đề, người trả, phần của bạn, biểu tượng bill | S09 |
| `QRCard` | Ảnh QR + thông tin người nhận + sao chép nội dung | S14, S17 |
| `SavingButton` | Nút có trạng thái "Đang lưu…", chặn bấm lặp | S06, S12, S14, S16 |
| `OfflineBanner` | Banner offline toàn cục | Layout gốc |
| `EmptyState`, `ErrorState`, `Skeleton*` | Trạng thái chuẩn | Mọi màn |
| `ConfirmSheet` | Bottom sheet xác nhận hành động liên quan tiền | S14, S16, xóa |

## 5. Câu chữ theo mã lỗi (`i18n/vi.ts`)

| `code` | Câu hiển thị |
|---|---|
| `NOT_GROUP_MEMBER` | Bạn không còn là thành viên của nhóm này. |
| `ADMIN_REQUIRED` | Chỉ quản trị nhóm mới làm được việc này. |
| `DISPLAY_NAME_TAKEN` | Tên này đã có trong nhóm, bạn thử thêm họ hoặc biệt danh nhé. |
| `ALREADY_MEMBER` | Bạn đã ở trong nhóm này rồi. |
| `NOT_FOUND` (khi tham gia nhóm) | Mã mời không đúng hoặc đã được đổi. Bạn hỏi lại người mời nhé. |
| `CLAIM_LINK_INVALID` | Link này đã được dùng hoặc hết hạn. Bạn nhờ quản trị nhóm gửi link mới nhé. |
| `SETTLEMENT_PENDING_EXISTS` | Bạn đã báo chuyển khoản cho người này, đang chờ họ xác nhận. |
| `VERSION_MISMATCH` | Khoản chi vừa được người khác cập nhật. Mình đã tải lại bản mới nhất. |
| `SPLIT_SUM_MISMATCH` | Tổng phần chia chưa khớp tổng tiền (còn lệch {amount}). |
| `AMOUNT_EXCEEDS_SUGGESTION` | Số tiền lớn hơn số bạn đang cần trả ({amount}). |
| `PAYEE_NO_BANK_ACCOUNT` | {name} chưa thêm tài khoản ngân hàng. Bạn có thể trả tiền mặt rồi ghi nhận lại. |
| `MEMBER_HAS_BALANCE` | Cần hoàn tất các khoản còn lại trước khi rời nhóm. |
| `GROUP_ARCHIVED` | Nhóm đã được lưu trữ, không thêm khoản chi mới được. |
| `RATE_LIMITED` | Bạn vừa nhắc rồi, thử lại sau {hours} giờ nhé. |
| *(mạng / 5xx / mã lạ)* | Bạn đang offline, vui lòng kết nối mạng rồi thử lại. / Có lỗi xảy ra, vui lòng thử lại. |

## 6. Câu chữ nhạy cảm

| Ngữ cảnh | Nên | Tránh |
|---|---|---|
| Nút nhắc nợ | "Nhắc nhẹ" | "Đòi nợ" |
| Push nhắc nợ (BE soạn, FE xem lại) | "Nhắc nhẹ: bạn còn 200.000đ với nhóm Đà Lạt 2026" | "Bạn đang nợ quá hạn" |
| Từ chối tất toán | "Chưa nhận được" | "Từ chối", "Gian lận" |
| Số dư âm | "Bạn cần trả" | "Bạn nợ" (dùng được trong ngữ cảnh trung tính, tránh in đậm đỏ) |
| Hết nợ | "Mọi người đã hết nợ 🎉" | — |

> Câu chữ push do notification-service soạn (vì gửi từ server); FE góp ý giọng văn để thống nhất với app.

## 7. Trợ năng (Accessibility)

- Mọi số tiền có `accessibilityLabel` đọc thành chữ.
- Hỗ trợ cỡ chữ hệ thống tới 130% không vỡ layout (số tiền lớn được phép xuống dòng).
- Độ tương phản chữ ≥ 4.5:1 ở cả sáng và tối.
- Mọi biểu tượng hành động có nhãn; thứ tự focus hợp lý trong form chia tiền.
