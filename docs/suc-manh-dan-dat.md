# Sức mạnh dẫn dắt

Mở **Thị trường → Sức mạnh dẫn dắt** để so giá một cổ phiếu trong Prot Universe với VN-Index bằng Relative Strength. Nhập hoặc chọn **Mã cổ phiếu**, rồi chọn **Kỳ** theo số phiên VN-Index đã công bố: 3 tháng, 6 tháng, 1 năm, YTD, Từ 2021. Bấm **Tuỳ chọn**, nhập hai ngày rồi bấm **Áp dụng** để tự chọn khoảng. Tab mở sẵn mã đang xem ở Tổng quan hoặc Phân tích mã.

Khung trên vẽ giá của mã và VN-Index cùng quy về 100 tại phiên đầu kỳ. Nút **Giá đóng cửa** chuyển sang giá điều chỉnh tính bằng đồng. Khung dưới vẽ RS chuẩn hoá với đường ngang mức 100. RS tăng nghĩa là mã mạnh hơn VN-Index trong kỳ đang xem.

Trên điện thoại, biểu đồ mặc định khóa vuốt để cuộn trang. Bấm **Mở chart** để cuộn và thu phóng biểu đồ.

| Chỉ số | Cách đọc |
|---|---|
| RS chuẩn hoá | Giá của mã chia VN-Index tại cùng một phiên, quy về 100 tại phiên đầu kỳ có đủ cả hai giá. Bằng tỷ số của hai đường quy về 100 ở khung trên. |
| Hiệu suất tương đối | (1 + hiệu suất mã) chia (1 + hiệu suất VN-Index) rồi trừ 1. |
| Chênh 63 phiên | Hiệu suất 63 phiên của mã trừ hiệu suất 63 phiên của VN-Index. Cùng cách với Core Pack Relative Strength Leader, ngưỡng trên 5%. |
| Dẫn dắt, Đi sau, Chưa rõ | RS cuối kỳ trên 100 và cao hơn RS của 20 phiên trước là Dẫn dắt. Dưới 100 và thấp hơn là Đi sau. Các trường hợp khác là Chưa rõ. Dưới 21 điểm thì chưa đủ dữ liệu. |
| Phiên căn được | Số phiên trong kỳ có giá của mã trùng với phiên VN-Index. Phiên không có giá của mã không có RS và đường ngắt tại đó. |

## Dữ liệu

Hàm `relative_strength_series(p_symbol, p_to)` trong Supabase trả về chuỗi giá đã ghép theo ngày từ 2021-01-01 đến ngày kết thúc. Frontend gọi hàm một lần cho mỗi mã, đến phiên đã công bố, và tính mọi chỉ số từ chuỗi đó. Không có bảng RS nào được lưu.

Giá của mã đọc từ `daily_prices` theo đúng bộ lọc của trang Phân tích mã: mã đang hoạt động, bản ghi `VALID` hoặc `WARNING` kèm `VENDOR_CORPORATE_ACTION_ADJUSTED`, và cùng `data_revision` mới nhất của mã. VN-Index đọc từ `market_index_prices`, chỉ dùng một họ nguồn của phiên mới nhất. Hàm chạy với quyền của người gọi và chỉ cấp cho `authenticated`.

Vì giá của mã là giá điều chỉnh của VCI, RS chuẩn hoá không đổi khi nhà cung cấp điều chỉnh lại lịch sử sau một sự kiện chia cổ tức hoặc phát hành cổ phiếu.

RS mô tả tương quan giá. Nó không phải tín hiệu mua bán.

## Kiểm thử

- `npm run test:rs`: chuẩn hoá, phiên nền theo kỳ, ngắt đường tại phiên thiếu, mã có dữ liệu từ giữa kỳ, trạng thái, chênh 63 phiên và cách chọn kỳ.
- `node tests/relative-strength-migration.mjs`: ghép ngày, một phiên bản giá, một họ nguồn VN-Index, phiên thiếu, mã không hoạt động và quyền thực thi hàm.

## Phạm vi sau

So sánh nhiều mã, khung tuần và tháng, và bảng xếp hạng RS toàn universe chưa có trong bản này. Xem [phương án](phuong-an-suc-manh-dan-dat-relative-strength-2026-12-27.md).
