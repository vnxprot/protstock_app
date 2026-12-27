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

## RS lập đỉnh mới trước giá

Mục này nằm dưới biểu đồ. Chọn kỳ **1 năm**, **2 năm** hoặc **3 năm** để đặt đỉnh cũ. Dấu chấm trên đường RS đánh dấu tuần bắt đầu mỗi đợt, đường đứt nét trên khung giá là đỉnh giá cũ của đợt gần nhất trong kỳ đang xem.

Một đợt bắt đầu khi RS tuần này cao hơn đỉnh RS cũ từ 0,5%, trong khi giá còn thấp hơn đỉnh giá cũ từ 2% đến 25%. Đỉnh cũ tính trong kỳ đã chọn, không tính 4 tuần gần nhất và cách ít nhất 8 tuần. Các tuần liên tiếp gộp thành một đợt. Đợt kết thúc khi giá vượt đỉnh cũ hoặc RS giảm hơn 10% so với đỉnh của đợt.

Bảng các đợt ghi giá cách đỉnh cũ, VN-Index cách mức tại tuần lập đỉnh và RS hơn mức cũ. RS lập đỉnh mới nghĩa là mã giảm ít hơn VN-Index tính từ tuần lập đỉnh, nên dấu hiệu này xuất hiện nhiều nhất khi thị trường đang điều chỉnh. Mã chưa đủ tuần dữ liệu cho kỳ dài hơn thì hiện thông báo.

## Ứng viên dẫn dắt

Bảng nằm trong cùng tab, tính trên tuần đã đóng cửa và được module Chu kỳ cổ phiếu tính lại sau mỗi phiên. Kết quả được ghi vào một tệp nén khoảng 30 KB trong bucket riêng tư `leader-screen` của Supabase Storage, không vào bảng cơ sở dữ liệu. Vì vậy bảng vẫn được cập nhật cả khi database vượt mức trần 450 MB và lần làm mới bảng của module bị bỏ qua. Điểm là số tiêu chí đạt, không phải xác suất tăng.

| Bước | Nội dung |
|---|---|
| 1. Lọc hằng tuần | Năm tiêu chí giá và khối lượng: giảm nông hơn thị trường, RS đi ngang hoặc đi lên, giá trên MA40 tuần đang dâng, nền co hẹp với khối lượng cạn, dấu ấn giá và khối lượng. Tiêu chí thứ sáu là lợi nhuận theo quy tắc C của CAN SLIM. Nút chọn điểm tối thiểu từ 3, 4 hoặc 5 |
| 2. Chờ FTD | Dải chỉ số phía trên bảng cho biết VN-Index cách đỉnh 52 tuần, trạng thái hồi phục và cổng mua. Trước khi có FTD hoặc khi cổng thị trường chưa đạt, cột Bước 3 ghi "Chờ FTD" |
| 3. Vượt nền sớm | "Vượt nền sớm" khi mã vượt đỉnh 10 tuần với khối lượng từ 1,5 lần trung bình 50 phiên, đạt Trend Template từ 7 trong 8, và ngành thuộc 3 nhóm sức khỏe cao nhất với từ 2 mã ứng viên |

Bấm mã trong bảng để mở biểu đồ RS của mã đó.

## Phạm vi sau

So sánh nhiều mã trên một biểu đồ, khung tuần và tháng, và bảng xếp hạng RS toàn universe chưa có trong bản này. Dấu hiệu RS lập đỉnh mới và sàng lọc dẫn dắt chưa được kiểm chứng lịch sử. Xem [phương án tab](phuong-an-suc-manh-dan-dat-relative-strength-2026-12-27.md) và [phương án dấu hiệu RS và ứng viên dẫn dắt](phuong-an-dau-hieu-rs-va-ung-vien-dan-dat-2026-12-27.md).
