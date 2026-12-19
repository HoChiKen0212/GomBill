# Thay đổi trên GomBill Mobile

## Chưa phát hành

### Đăng nhập và tài khoản

- Khi phiên Firebase không còn hợp lệ, ứng dụng đưa người dùng về màn hình đăng nhập. Mất mạng tạm thời vẫn giữ phiên.
- Nếu lỗi mạng hoặc lỗi máy chủ làm gián đoạn việc khởi tạo hồ sơ, ứng dụng thử lại tối đa ba lần. Khi có mạng trở lại, ứng dụng tiếp tục khởi tạo hồ sơ rồi mới đăng ký thiết bị nhận thông báo.
- Khi nhiều ngân hàng dùng chung mã BIN, ứng dụng chỉ hiển thị mục đầu tiên hỗ trợ chuyển khoản. Cách này xử lý lỗi trùng khóa danh sách với mã `971022`.
- Sửa giá trị chuyển màu SVG ở hình nền và linh vật.

### Nhóm và công nợ

- Mã mời nhập tay, quét QR hoặc mở từ liên kết đều được chuyển sang chữ hoa và kiểm tra đủ 6 ký tự từ A–Z hoặc 0–9.
- Quản trị viên duy nhất không thể tự hạ quyền. Trước khi rời nhóm, quản trị viên cần cấp quyền cho một thành viên khác nếu còn người có tài khoản đang hoạt động. Nếu chỉ còn khách, quản trị viên vẫn có thể rời nhóm.
- Sau khi thêm, sửa hoặc xóa khoản chi, tab Công nợ hiển thị “Đang cập nhật số dư…” cho đến khi có số dư mới. Trong thời gian này, ứng dụng ẩn thông báo hết nợ.

### Thanh toán và xác nhận

- Trong mục **Bạn sẽ nhận**, hàng của khách giải thích cách ghi nhận tiền. Nút **Đã nhận** điền sẵn người trả, người nhận và số tiền để người dùng kiểm tra trước khi lưu. Quản trị viên có thể chia sẻ liên kết mời khách nhận hồ sơ.
- Khi người nhận chưa có tài khoản ngân hàng, màn hình ghi nhận tiền mặt giữ lại người nhận và số tiền từ VietQR. Người trả mặc định là người đang đăng nhập nếu chưa được chọn.
- Khi ghi nhận tiền mặt, ứng dụng báo rõ khoản nào còn chờ người nhận xác nhận (`PENDING`) và khoản nào đã được ghi nhận (`CONFIRMED`).
- Người trả có thể đính kèm ảnh chuyển khoản khi thanh toán bằng VietQR. Chỉ người trả, người nhận và quản trị viên nhóm xem được ảnh trong chi tiết giao dịch.
