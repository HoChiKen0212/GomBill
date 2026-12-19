# 01 — PHÂN TÍCH NGHIỆP VỤ (BA) — GomBill

> **Nguồn đầu vào:** SRS "Ứng dụng Di động Chia tiền nhóm & Nhắc nợ tự động tích hợp VietQR" (MVP 4 tuần).
> **Mục đích tài liệu:** Chuẩn hóa nghiệp vụ, chỉ ra các điểm SRS còn mơ hồ/rủi ro, chốt quy tắc nghiệp vụ (Business Rules) và user story có tiêu chí nghiệm thu, làm đầu vào chung cho cả Backend và Frontend (tài liệu 02–05, thư mục `backend/docs`, `frontend/docs`).
> **Đối tượng đọc:** cả BE và FE. Tiêu chí nghiệm thu (AC) ở mục 6 là căn cứ nghiệm thu chung.

## 0. Giả định khi phân tích

| # | Giả định | Ảnh hưởng nếu sai |
|---|---|---|
| A1 | Backend do 1 người phụ trách, dùng hệ sinh thái Firebase/Google Cloud. | Nếu nhiều người → có thể chia mỗi người 1–2 service. |
| A2 | Chỉ dùng đơn vị VND, số nguyên, không có số lẻ dưới 1đ. | Đa tiền tệ cần thiết kế lại module tiền tệ. |
| A3 | Ứng dụng **không giữ tiền, không xử lý thanh toán**; VietQR chỉ là mã chuyển khoản giữa cá nhân. Hệ thống không biết tiền đã thực sự về tài khoản hay chưa. | Nếu sau này tích hợp đối soát ngân hàng (webhook) → thêm trạng thái tự động xác nhận. |
| A4 | Quy mô nhóm nhỏ: ≤ 50 thành viên/nhóm, ≤ 2.000 khoản chi/nhóm. | Ảnh hưởng tới cách tính số dư và chi phí đọc Firestore. |
| A5 | Ứng dụng mobile (React Native/Expo) do bạn hoặc người khác làm; backend phục vụ qua REST + Firestore realtime (chỉ đọc). | — |

---

## 1. Phạm vi MVP

### 1.1. Trong phạm vi (In scope)
1. Đăng ký/đăng nhập Email + mật khẩu; hồ sơ; khai báo tài khoản ngân hàng nhận tiền.
2. Tạo nhóm, mời thành viên bằng mã/QR, thêm **thành viên khách (guest)**, liên kết guest với tài khoản thật.
3. Thêm/sửa/xóa khoản chi; 3 kiểu chia: **Chia đều / Số tiền cụ thể / Theo %**; đính kèm ảnh hóa đơn.
4. Tính số dư ròng, **rút gọn nợ chéo**, hiển thị ai trả ai.
5. Thanh toán qua **mã VietQR động**, quy trình **tất toán 2 bước**; ghi nhận trả tiền mặt.
6. Nhắc nợ thủ công + **nhắc nợ tự động theo lịch**; push notification.

### 1.2. Ngoài phạm vi (Out of scope) — đề xuất đưa vào backlog sau MVP
- Đa tiền tệ, quy đổi tỷ giá.
- OCR đọc hóa đơn tự động, chia theo từng món (itemized).
- Đối soát tự động với ngân hàng (webhook biến động số dư).
- Đăng nhập Google/Apple/SĐT OTP.
- Báo cáo thống kê chi tiêu, xuất Excel.
- Web app quản trị.

---

## 2. Tác nhân (Actors)

| Tác nhân | Mô tả | Quyền chính |
|---|---|---|
| **Người dùng đăng ký (User)** | Đã cài app, có tài khoản. | Tạo nhóm, tham gia nhóm, thêm khoản chi, thanh toán, xác nhận. |
| **Quản trị nhóm (Group Admin)** | User tạo nhóm hoặc được cấp quyền admin. | Thêm/xóa thành viên, thêm guest, tạo link nhận hồ sơ guest, sửa/xóa mọi khoản chi, lưu trữ nhóm. |
| **Thành viên khách (Guest)** | Người chưa có app, chỉ là "tên đại diện" trong nhóm. | Không đăng nhập, không thao tác. Mọi thao tác thay mặt guest do User trong nhóm thực hiện. |
| **Hệ thống lịch (Scheduler)** | Tác nhân kỹ thuật. | Kích hoạt nhắc nợ tự động, dọn dữ liệu hết hạn. |
| **VietQR / Expo Push** | Hệ thống bên ngoài. | Sinh ảnh QR; gửi thông báo đẩy. |

---

## 3. Thuật ngữ (Glossary)

| Thuật ngữ | Định nghĩa |
|---|---|
| **Khoản chi (Expense)** | Một hóa đơn do 1 thành viên trả trước (`paidBy`), được chia cho nhiều thành viên (`splits`). |
| **Phần phải chịu (Owed share)** | Số tiền 1 thành viên phải gánh trong 1 khoản chi. |
| **Số dư ròng (Net balance)** | Tổng tiền đã ứng − tổng phần phải chịu + tiền đã trả nợ (đã xác nhận) − tiền đã nhận nợ (đã xác nhận). Dương = chủ nợ; âm = người nợ. Tổng số dư của cả nhóm luôn = 0. |
| **Số dư tạm tính (Provisional balance)** | Số dư ròng + các khoản tất toán đang `PENDING` (coi như đã trả). Dùng để gợi ý thanh toán, tránh trả trùng. |
| **Gợi ý chuyển tiền (Suggested transfer)** | Kết quả thuật toán rút gọn nợ: "X chuyển cho Y số tiền Z". Không phải là nợ cố định — thay đổi mỗi khi có khoản chi mới. |
| **Tất toán (Settlement)** | Một lần trả nợ thực tế giữa 2 thành viên (qua VietQR hoặc tiền mặt). |
| **Mã tham chiếu thanh toán (Payment ref)** | Mã ngắn duy nhất (vd `K7Q2M9XA`) đưa vào nội dung chuyển khoản để chủ nợ đối chiếu sao kê. |

---

## 4. Rà soát SRS gốc — Các điểm cần làm rõ & đề xuất quyết định

Đây là phần quan trọng nhất của tài liệu. Mỗi dòng là một chỗ SRS chưa đủ để code, hoặc có rủi ro khi lên kiến trúc microservice.

| # | Vấn đề trong SRS | Tác động | Đề xuất (đã áp dụng vào tài liệu này) |
|---|---|---|---|
| G1 | **App tự gọi Expo Push API** từ thiết bị, kèm danh sách `pushToken` của người khác. | Lộ push token của thành viên; bất kỳ ai cũng có thể spam thông báo; không kiểm soát tần suất nhắc nợ. | Chuyển việc gửi push về **Notification Service** ở backend. Client không bao giờ thấy token của người khác. |
| G2 | **App tự ghi dữ liệu trực tiếp vào Firestore** và tự tính số dư. | Client có thể sửa số tiền, tự xác nhận "đã nhận" thay chủ nợ; dữ liệu sai lệch khi 2 người sửa cùng lúc. | **Mọi thao tác ghi đi qua API** của các service. Firestore chỉ mở **quyền đọc realtime** cho thành viên nhóm (security rules `write: false`). |
| G3 | Quy tắc làm tròn: phần dư cộng cho "người đầu tiên **hoặc** người trả tiền". | Hai lập trình viên sẽ cài 2 cách khác nhau; chia theo % chưa có quy tắc. | Chốt **BR-05**: phương pháp **phần dư lớn nhất (largest remainder)**, ưu tiên người trả tiền rồi tới thứ tự danh sách. Áp dụng chung cho cả 3 kiểu chia. |
| G4 | Thuật toán Greedy được mô tả như "giảm thiểu tối đa" số giao dịch. | Kỳ vọng sai: bài toán số giao dịch tối thiểu là NP-hard; Greedy chỉ đảm bảo **≤ N−1 giao dịch**. | Ghi rõ trong tài liệu 04: Greedy là heuristic, đủ tốt cho nhóm ≤ 50 người. Không hứa "tối ưu tuyệt đối" trên UI. |
| G5 | Không nói gì về khoản tất toán `pending` khi tính gợi ý. | Người nợ có thể bị gợi ý trả thêm lần nữa trong lúc chờ chủ nợ xác nhận → **chuyển trùng tiền thật**. | Chốt **BR-09**: gợi ý được tính trên **số dư tạm tính** (đã tính cả `PENDING`). |
| G6 | Không có trạng thái **từ chối** — chủ nợ chưa nhận được tiền thì sao? | Giao dịch kẹt mãi ở `pending`. | Bổ sung trạng thái `REJECTED` (chủ nợ báo chưa nhận) và `CANCELLED` (người nợ tự hủy). Xem state machine mục 7.1. |
| G7 | **Thanh toán cho guest**: guest không có tài khoản ngân hàng trong hệ thống. | Không sinh được VietQR, không ai bấm "xác nhận đã nhận". | Chốt **BR-12**: giao dịch có guest tham gia chỉ được **ghi nhận tiền mặt/ngoài app** bởi bên là User (hoặc Admin), tự động `CONFIRMED`, lưu vết người ghi nhận. |
| G8 | **Liên kết guest với tài khoản thật** chỉ ghi "nhập mã mời". Mã mời là mã nhóm hay mã của từng guest? | Nếu dùng mã nhóm, người lạ có thể "nhận vơ" hồ sơ guest có nợ/có tiền. | Tách 2 loại mã: **mã mời nhóm** (tham gia nhóm) và **link nhận hồ sơ guest** (dùng 1 lần, hết hạn 7 ngày, do Admin tạo cho đúng người). |
| G9 | Sửa/xóa khoản chi sau khi đã có người thanh toán. | Số dư thay đổi, có thể đảo chiều (chủ nợ thành người nợ). | Cho phép, vì tất toán là khoản trả tiền độc lập — toán học số dư vẫn đúng. Bắt buộc **lưu lịch sử thay đổi (audit)** và thông báo cho người liên quan. Xóa là **xóa mềm**. |
| G10 | Rời nhóm / xóa thành viên khi còn nợ. | Mất dấu nợ, tổng số dư nhóm ≠ 0. | Chốt **BR-14**: chỉ xóa/rời được khi số dư = 0 và không có tất toán `PENDING`. |
| G11 | Tên tính năng là "**nhắc nợ tự động**" nhưng SRS chỉ mô tả nút "Nhắc nợ" thủ công. | Thiếu yêu cầu cho lịch tự động. | Bổ sung **US-12**: Scheduler chạy hằng ngày, nhắc theo quy tắc **BR-16** (giới hạn tần suất, giờ yên tĩnh, cho phép tắt). |
| G12 | Không có giới hạn nhắc nợ thủ công. | Bị dùng để quấy rối, đúng điều SRS muốn tránh ("ngại ngùng"). | **BR-15**: tối đa 1 lần nhắc thủ công / cặp người / 24 giờ. |
| G13 | Bấm "Tôi đã chuyển khoản" 2 lần do mạng chậm. | Tạo 2 bản ghi tất toán. | Mọi API tạo dữ liệu nhận **Idempotency-Key**; tất toán dùng `paymentRef` làm khóa chính tự nhiên. |
| G14 | Thông tin ngân hàng (`bankAccount`) nằm chung document `users` — ai đọc được? | Lộ số tài khoản, SĐT, email cho người không cùng nhóm. | Tách thông tin thanh toán; chỉ trả số tài khoản của chủ nợ cho người **đang nợ người đó trong cùng nhóm**, qua API sinh QR. |
| G15 | `expo-contacts` đọc danh bạ. | Dữ liệu cá nhân của bên thứ ba; rủi ro tuân thủ quy định bảo vệ dữ liệu cá nhân. | Chỉ đọc danh bạ **trên thiết bị** để chọn người mời; **không tải danh bạ lên server**. Xin đồng ý rõ ràng trước khi truy cập. |
| G16 | Offline: SRS có nhắc "xử lý offline". | Khi chuyển ghi qua API (G2), mất khả năng ghi offline sẵn có của Firestore SDK. | MVP: **đọc offline được** (cache Firestore), **ghi cần mạng**; UI báo rõ. Hàng đợi ghi offline đưa vào backlog. |
| G17 | `members` lưu dạng map trong document nhóm, `memberIds` chỉ chứa uid. | Khó tra cứu nhóm theo user; guest không có uid. | Giữ `memberUids` (để query/rules) và `members` (map theo `memberId`). Quy ước: **mọi nghiệp vụ tiền dùng `memberId`**, không dùng `uid`. |

---

## 5. Quy tắc nghiệp vụ chuẩn hóa (Business Rules)

### 5.1. Tiền tệ & chia tiền
- **BR-01** — Mọi số tiền là **số nguyên VND > 0**, lưu kiểu integer. Tối đa **10.000.000.000đ** cho một khoản chi.
- **BR-02** — Tổng `owedAmount` của các phần chia **luôn bằng đúng** `totalAmount`. Hệ thống từ chối mọi khoản chi vi phạm.
- **BR-03** — Kiểu chia `EQUAL`: chia đều cho danh sách thành viên được chọn (≥ 1 người, có thể không gồm người trả).
- **BR-04** — Kiểu chia `EXACT`: người dùng nhập số tiền từng người; tổng phải bằng `totalAmount`. `PERCENT`: nhập theo phần trăm với tối đa 2 chữ số thập phân, lưu dạng **basis point** (1% = 100), tổng phải bằng 10.000.
- **BR-05** — Làm tròn (áp dụng cho `EQUAL` và `PERCENT`): mỗi người nhận phần nguyên `floor(total × w / W)`; số đồng còn dư được cộng **mỗi người 1đ** theo thứ tự: phần lẻ lớn hơn trước → **người trả tiền** → thứ tự trong danh sách chia. *Ví dụ:* 100.000đ chia 3, A trả → A 33.334đ, B 33.333đ, C 33.333đ.
- **BR-06** — Phép chia được tính **ở backend** (nguồn sự thật). App dùng chung thư viện `domain-core` chỉ để xem trước.

### 5.2. Số dư & rút gọn nợ
- **BR-07** — Số dư ròng thành viên *i*: `Net_i = Σ(đã ứng) − Σ(phải chịu) + Σ(tất toán đã trả, CONFIRMED) − Σ(tất toán đã nhận, CONFIRMED)`. Tổng `Net` của nhóm luôn = 0 (bất biến, được kiểm tra mỗi lần cập nhật).
- **BR-08** — Gợi ý chuyển tiền được tính lại mỗi khi có khoản chi hoặc tất toán thay đổi. Gợi ý **không** phải là nghĩa vụ cố định giữa 2 người.
- **BR-09** — Gợi ý dựa trên **số dư tạm tính** (Net + các tất toán `PENDING`), để không ai được gợi ý trả trùng.
- **BR-10** — Các khoản dưới **1.000đ** vẫn được hiển thị nhưng không gửi nhắc nợ tự động (tránh làm phiền vì số lẻ). *(Ngưỡng có thể cấu hình — chờ PO chốt, xem câu hỏi Q3.)*

### 5.3. Tất toán
- **BR-11** — Người nợ chỉ được tạo tất toán tới người đang là chủ nợ trong **gợi ý của chính mình**, số tiền `0 < amount ≤ số gợi ý`. Cho phép trả một phần.
- **BR-12** — Nếu một trong hai bên là **guest**, hoặc trả **tiền mặt**: bên là User (hoặc Admin) ghi nhận, ghi rõ `recordedBy`.
  - Admin ghi nhận, **chủ nợ** (User) tự ghi nhận, hoặc người nợ (User) ghi nhận cho chủ nợ là guest → `CONFIRMED` ngay.
  - **Người nợ** ghi nhận cho chủ nợ là **User** (vd chủ nợ chưa khai báo ngân hàng nên không có VietQR) → `PENDING`, method `CASH`; chủ nợ xác nhận hoặc từ chối như BR-13, áp dụng BR-13b. Như vậy người nợ không tự xóa nợ một phía được.
  - Người ngoài cặp (không phải Admin) không được ghi nhận.
- **BR-13** — Chỉ **chủ nợ** được xác nhận (`CONFIRMED`) hoặc từ chối (`REJECTED`). Chỉ **người nợ** được hủy (`CANCELLED`) khi còn `PENDING`. Không có tự động xác nhận.
- **BR-13b** — Mỗi cặp (người nợ → chủ nợ) trong một nhóm có tối đa **1** tất toán `PENDING` cùng lúc (khóa nút "Thanh toán" theo SRS).

### 5.4. Thành viên & nhóm
- **BR-14** — Chỉ được xóa/rời nhóm khi số dư = 0 và không có tất toán `PENDING`. Nhóm luôn có ít nhất 1 Admin là User.
- **BR-14b** — Tên hiển thị trong một nhóm là duy nhất (không phân biệt hoa thường) để tránh nhầm guest.
- **BR-14c** — Link nhận hồ sơ guest: dùng 1 lần, hết hạn sau 7 ngày, chỉ Admin tạo. User đã là thành viên nhóm thì không nhận thêm hồ sơ guest khác (tránh 1 người 2 danh tính) — trường hợp này cần Admin **gộp** thủ công (backlog).

### 5.5. Nhắc nợ & thông báo
- **BR-15** — Nhắc nợ thủ công: chủ nợ nhắc người nợ, tối đa **1 lần / cặp / 24 giờ**.
- **BR-16** — Nhắc nợ tự động: chạy 1 lần/ngày lúc 09:00 (giờ Việt Nam); nhắc khi khoản nợ tồn tại ≥ 3 ngày; lặp lại tối đa mỗi 3 ngày; không gửi trong giờ yên tĩnh 22:00–08:00; người dùng có thể tắt theo nhóm.
- **BR-17** — Nhắc chủ nợ xác nhận khi có tất toán `PENDING` quá 24 giờ.

---

## 6. User Story & Tiêu chí nghiệm thu

Định dạng: *Là [vai trò], tôi muốn [mục tiêu], để [lợi ích]*. Tiêu chí nghiệm thu (AC) theo Given/When/Then.

### EPIC A — Tài khoản & Ngân hàng

**US-01 — Đăng ký & khai báo ngân hàng**
*Là người dùng mới, tôi muốn đăng ký và khai báo tài khoản ngân hàng, để bạn bè quét QR trả tiền cho tôi.*
- AC1: Given email chưa tồn tại, When đăng ký với mật khẩu ≥ 8 ký tự, Then tạo tài khoản và chuyển tới màn hình thiết lập ngân hàng.
- AC2: Given danh sách ngân hàng lấy từ VietQR, When chọn ngân hàng và nhập số tài khoản 6–19 chữ số, Then lưu thành công; `accountName` được chuẩn hóa IN HOA không dấu.
- AC3: Given chưa khai báo ngân hàng, When người khác muốn trả tiền cho tôi, Then họ thấy thông báo "Người nhận chưa thiết lập tài khoản" và chỉ có lựa chọn ghi nhận tiền mặt.
- AC4: Số tài khoản **không bao giờ** hiển thị cho người không cùng nhóm.

### EPIC B — Nhóm & Thành viên

**US-02 — Tạo nhóm**: tạo nhóm với tên (1–60 ký tự); người tạo là Admin; hệ thống sinh mã mời 6–8 ký tự không trùng và mã QR.

**US-03 — Tham gia nhóm bằng mã/QR**
- AC1: Given mã mời hợp lệ, When quét QR hoặc nhập mã, Then tôi trở thành thành viên và thấy nhóm trên Dashboard trong ≤ 2 giây.
- AC2: Given tôi đã là thành viên, When nhập lại mã, Then hệ thống mở nhóm, không tạo trùng.
- AC3: Admin có thể đổi mã mời; mã cũ hết hiệu lực ngay.

**US-04 — Thêm thành viên khách**: Admin/thành viên thêm guest bằng tên hiển thị (theo BR-14b); guest dùng được ngay trong khoản chi.

**US-05 — Nhận hồ sơ guest**
- AC1: Given Admin tạo link nhận hồ sơ cho guest "Lê Văn C", When C (đã đăng nhập) mở link, Then C được liên kết vào hồ sơ guest đó, giữ nguyên toàn bộ lịch sử khoản chi và số dư.
- AC2: Given link đã dùng hoặc quá 7 ngày, When mở link, Then báo "Link không còn hiệu lực".
- AC3: Given C đã là thành viên của nhóm, When mở link, Then báo lỗi và hướng dẫn liên hệ Admin.

### EPIC C — Khoản chi

**US-06 — Thêm khoản chi**
- AC1: Given nhập tên, tổng tiền, người trả, kiểu chia, When lưu, Then khoản chi hiện realtime với mọi thành viên và số dư được cập nhật trong ≤ 3 giây.
- AC2: Given kiểu `EXACT` có tổng ≠ tổng tiền, When lưu, Then báo lỗi chỉ rõ số chênh lệch.
- AC3: Given chia đều 100.000đ cho 3 người, A trả, Then phần chia là 33.334 / 33.333 / 33.333 (BR-05).
- AC4: Ảnh hóa đơn tùy chọn, JPEG/PNG/HEIC ≤ 5MB, được nén phía app trước khi tải lên.
- AC5: Bấm lưu 2 lần liên tiếp không tạo 2 khoản chi (Idempotency-Key).

**US-07 — Sửa/xóa khoản chi**: người tạo, người trả hoặc Admin được sửa/xóa; xóa mềm; lưu lịch sử phiên bản; thành viên liên quan nhận thông báo.

### EPIC D — Công nợ & Thanh toán

**US-08 — Xem công nợ**: tab Công nợ hiển thị số dư của tôi, danh sách gợi ý chuyển tiền, các tất toán đang chờ; Dashboard hiển thị tổng "Bạn đang nợ" / "Bạn sắp nhận" trên mọi nhóm.

**US-09 — Thanh toán qua VietQR**
- AC1: Given tôi nợ B 200.000đ và B đã khai báo ngân hàng, When bấm "Thanh toán", Then hiển thị QR có sẵn số tiền, tên người nhận và nội dung `GOMBILL <paymentRef>`.
- AC2: When bấm "Lưu/Chia sẻ mã QR", Then ảnh QR được lưu/chia sẻ qua ứng dụng khác.
- AC3: When bấm "Tôi đã chuyển khoản", Then tất toán ở trạng thái `PENDING`, nút thanh toán tới B bị khóa, B nhận push.
- AC4: Bấm "Tôi đã chuyển khoản" 2 lần chỉ tạo 1 tất toán.
- AC5: Khi bấm "Tôi đã chuyển khoản", tôi **có thể** đính kèm ảnh chụp màn hình chuyển khoản thành công (JPG/PNG/HEIC, ≤ 5MB; không bắt buộc). Chủ nợ xem được ảnh này trước khi xác nhận; ngoài hai bên chỉ Admin được xem, vì ảnh có thể lộ số tài khoản và số dư.

**US-10 — Xác nhận/Từ chối**
- AC1: Given có tất toán `PENDING` gửi tới tôi, When bấm "Xác nhận đã nhận", Then trạng thái `CONFIRMED`, số dư 2 bên cập nhật, người nợ nhận push.
- AC2: When bấm "Chưa nhận được" kèm lý do, Then trạng thái `REJECTED`, gợi ý thanh toán xuất hiện lại cho người nợ.

**US-11 — Ghi nhận tiền mặt / giao dịch với guest** theo BR-12.
- AC1: Given chủ nợ là User chưa khai báo ngân hàng, When người nợ ghi nhận đã trả tiền mặt, Then tạo tất toán `PENDING` và chủ nợ nhận push để xác nhận.
- AC2: Given tôi là chủ nợ hoặc Admin, hoặc chủ nợ là guest, When ghi nhận tiền mặt, Then tất toán `CONFIRMED` ngay.

### EPIC E — Nhắc nợ & Thông báo

**US-12 — Nhắc nợ**: chủ nợ bấm "Nhắc nợ" (BR-15); hệ thống tự nhắc theo BR-16, BR-17; người dùng tắt/bật nhắc tự động theo từng nhóm.

**US-13 — Thông báo**: nhận push khi: có khoản chi mới liên quan, bị nhắc nợ, có tất toán cần xác nhận, tất toán được xác nhận/từ chối, được thêm vào nhóm. Có hộp thư thông báo trong app.

---

## 7. Vòng đời đối tượng (State machines)

### 7.1. Tất toán (Settlement)

```mermaid
stateDiagram-v2
    [*] --> PENDING: Người nợ bấm "Tôi đã chuyển khoản"
    [*] --> PENDING: Người nợ ghi nhận tiền mặt cho chủ nợ là User (BR-12)
    [*] --> CONFIRMED: Chủ nợ / Admin ghi nhận tiền mặt, hoặc có guest (BR-12)
    PENDING --> CONFIRMED: Chủ nợ "Xác nhận đã nhận"
    PENDING --> REJECTED: Chủ nợ "Chưa nhận được"
    PENDING --> CANCELLED: Người nợ hủy
    CONFIRMED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

| Trạng thái | Ảnh hưởng số dư ròng | Ảnh hưởng số dư tạm tính |
|---|---|---|
| `PENDING` | Không | Có |
| `CONFIRMED` | Có | Có |
| `REJECTED`, `CANCELLED` | Không | Không |

> Ghi chú: `CONFIRMED` là trạng thái cuối. Nếu xác nhận nhầm, xử lý bằng một tất toán ngược chiều (ghi nhận tiền mặt) thay vì sửa lịch sử.

### 7.2. Thành viên

```mermaid
stateDiagram-v2
    [*] --> GUEST: Thêm khách
    [*] --> ACTIVE: Tham gia bằng mã mời
    GUEST --> ACTIVE: Nhận hồ sơ qua link
    ACTIVE --> REMOVED: Rời/bị xóa (số dư = 0)
    GUEST --> REMOVED: Xóa (số dư = 0)
```

### 7.3. Khoản chi
`ACTIVE` (version 1..n, mỗi lần sửa tăng version) → `DELETED` (xóa mềm, số dư được hoàn lại).

---

## 8. Yêu cầu phi chức năng (NFR)

| Mã | Nhóm | Yêu cầu |
|---|---|---|
| NFR-01 | Hiệu năng | API ghi p95 < 500ms; cập nhật realtime tới thiết bị khác < 3s sau khi ghi. |
| NFR-02 | Tính đúng | Bất biến tổng số dư nhóm = 0 được kiểm tra trong mỗi giao dịch cập nhật số dư; job đối soát hằng đêm tính lại từ đầu và cảnh báo nếu lệch. |
| NFR-03 | Sẵn sàng | Mục tiêu 99,5%/tháng cho MVP. |
| NFR-04 | Bảo mật | Mọi API yêu cầu Firebase ID token; client không có quyền ghi Firestore; bí mật nằm trong Secret Manager; HTTPS bắt buộc. |
| NFR-05 | Riêng tư | Số tài khoản, SĐT, email chỉ lộ cho người cần; không lưu danh bạ; người dùng xóa được tài khoản (ẩn danh hóa tên trong các nhóm cũ, giữ số liệu để nhóm vẫn cân bằng). |
| NFR-06 | Kiểm toán | Lưu lịch sử thay đổi khoản chi và tất toán (ai, khi nào, giá trị cũ/mới). |
| NFR-07 | Khả năng quan sát | Log có cấu trúc kèm `traceId`, `groupId`; cảnh báo khi hàng đợi sự kiện bị lỗi (DLQ > 0). |
| NFR-08 | Bản địa hóa | Tiếng Việt; định dạng tiền `200.000đ`; múi giờ `Asia/Ho_Chi_Minh`. |

> **Lưu ý tuân thủ:** Ứng dụng xử lý dữ liệu cá nhân (họ tên, SĐT, email, số tài khoản ngân hàng, danh bạ). Nhóm nên đối chiếu với quy định hiện hành về bảo vệ dữ liệu cá nhân tại Việt Nam (Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân có hiệu lực từ 01/01/2026) trước khi phát hành. Mục này là bản nháp đầu tiên, cần người có chuyên môn pháp lý rà soát.

---

## 9. Câu hỏi mở cho Product Owner

| # | Câu hỏi | Đề xuất mặc định nếu chưa có câu trả lời |
|---|---|---|
| Q1 | Có cho phép thành viên thường (không phải Admin) thêm guest không? | Có. |
| Q2 | Có cần kiểu chia "theo tỷ lệ phần" (vd 2:1:1) không? | Đưa vào backlog; thuật toán BR-05 đã hỗ trợ sẵn. |
| Q3 | Ngưỡng tối thiểu để nhắc nợ tự động là bao nhiêu? | 1.000đ. |
| Q4 | Có làm tròn gợi ý chuyển tiền lên bội số 1.000đ cho dễ chuyển không? | Không trong MVP (sẽ làm tổng số dư lệch khỏi 0). |
| Q5 | Nhóm đã lưu trữ có còn cho thêm khoản chi không? | Không; chỉ cho thanh toán nốt. |
| Q6 | Có cần xác minh tên chủ tài khoản ngân hàng (tra cứu qua API có phí) không? | Không; người dùng tự nhập, hiển thị trên QR để người trả tự kiểm tra. |
