# Thay đổi trên GomBill Mobile

## Chưa phát hành

### Biểu mẫu và thiết lập tài khoản (C)

- Có thể chọn ngày chi theo giờ Việt Nam. Khi chỉ sửa ghi chú, ứng dụng giữ ngày chi và ảnh hóa đơn cũ.
- Tên nhóm tối đa 80 ký tự, tên khoản chi tối đa 100 ký tự. Ghi chú khoản chi tối đa 500 ký tự, ghi chú tiền mặt tối đa 200 ký tự. Khi báo chưa nhận tiền, người nhận cần nhập lý do từ 1 đến 200 ký tự.
- Sau khi đăng ký, người dùng có thể thêm tài khoản ngân hàng hoặc chọn **Để sau**. Nếu khởi tạo hồ sơ thất bại, màn hình hiển thị lỗi và nút **Thử lại**. Số tài khoản nhận từ 4 đến 30 chữ cái hoặc chữ số và giữ số 0 ở đầu.
- Người dùng có thể bật, tắt nhắc nợ riêng cho từng nhóm hoặc dùng lại cài đặt mặc định. Ứng dụng giữ tùy chọn của các nhóm đã lưu trữ.

### Công nợ và thông báo (D)

- Đồng bộ thời điểm tạo giao dịch chờ xác nhận, loại thông báo và thời điểm hết hạn với Firestore. Dữ liệu mẫu dùng đúng mã thành viên và thời hạn lưu thông báo 90 ngày.
- Trong nhóm đã lưu trữ, người nhận có thể xác nhận hoặc báo chưa nhận tiền, người trả có thể hủy giao dịch đang chờ. Chế độ demo vẫn chỉ cho xem.
- Khi mở ứng dụng từ thông báo, ứng dụng chờ đăng nhập rồi mở đúng màn hình một lần. Với loại thông báo chưa hỗ trợ, ứng dụng mở nhóm liên quan hoặc hộp thư.

### Thông báo lỗi và điều hướng (E, F)

- Hiển thị lỗi tiếng Việt khi tạo nhóm, lưu khoản chi, nhắc nợ và tất toán. Nếu số tiền vượt gợi ý, ứng dụng hiển thị mức tối đa khi máy chủ cung cấp. Khi thiếu thông tin, ứng dụng vẫn hiển thị câu đầy đủ.
- Sửa lỗi thông báo cũ che mất kết quả thao tác mới khi quản lý ngân hàng, thành viên và giao dịch. Ẩn lỗi tải ảnh trong lúc thử lại.
- Sửa lỗi menu bên bị kẹt khi thao tác đóng bị gián đoạn. Mục **Nhóm mới cập nhật** hiển thị tối đa ba nhóm đang hoạt động theo thời điểm cập nhật.
- Sửa lỗi mở nhầm tab khi vào **Công nợ** trước lúc màn hình nhóm hiển thị xong.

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
