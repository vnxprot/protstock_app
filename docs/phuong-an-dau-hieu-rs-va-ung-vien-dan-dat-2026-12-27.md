**Phương án: nhận dạng RS lập đỉnh mới trước giá và sàng lọc cổ phiếu dẫn dắt**

Ngày: 27/12/2026. Phương án đề xuất dựa trên mã nguồn hiện có.

**Trạng thái:** người dùng đã chốt các đề xuất ở mục 6. Bản đầu đã được code trong ngày 27/12/2026: dấu hiệu RS lập đỉnh mới trước giá theo tuần, và sàng lọc Ứng viên dẫn dắt ba bước với năm tiêu chí giá và khối lượng, lợi nhuận theo quy tắc C của CAN SLIM, Trend Template và trạng thái FTD của VN-Index. Hướng dẫn sử dụng nằm ở `docs/suc-manh-dan-dat.md`. Kiểm chứng lịch sử ở mục 5 chưa làm.

**1. Những gì hệ thống đã có**

| Phần | Nội dung | Vị trí |
|---|---|---|
| Chuỗi RS theo ngày | Giá của mã và VN-Index đã ghép ngày từ 2021, trả về trọn một chuỗi cho mỗi mã | Hàm `relative_strength_series`, tab Sức mạnh dẫn dắt |
| Xếp hạng RS | Phân vị lợi suất 252 phiên trong Prot Universe (`rs_percentile`) | `pipeline/protstock/investment_modules.py` |
| Trạng thái nền | NEAR_PIVOT, BREAKOUT (giá vượt đỉnh 50 phiên, khối lượng từ 1,5 lần), PULLBACK, BUILDING_BASE | Cùng tệp trên |
| VCP theo ngày | 2 đến 4 nhịp co, mỗi nhịp tối đa 80% nhịp trước, khối lượng cạn, độ hẹp | `pipeline/protstock/vcp.py` |
| FTD của VN-Index | Đáy phiên trong 30 phiên gần nhất, từ ngày thứ 4, phiên tăng từ 1% với khối lượng cao hơn phiên trước | `recovery_status` trong `challenger_research.py` |
| Cổng thị trường | Trên 40% mã trên SMA50 và VN-Index không giảm | `regime_ok` trong `market_regime.py` |
| Lợi nhuận | EPS theo quý và theo năm của VCI, quy tắc tăng trưởng do người dùng đặt | Dữ liệu CAN SLIM (`canslim_vci_data`) |

**2. Vấn đề 1: RS lập đỉnh mới khi giá còn dưới đỉnh cũ**

**2.1. Bản chất**

RS tại tuần t cao hơn RS tại một tuần trước đó khi và chỉ khi `P_t / P_trước > I_t / I_trước`. Vì vậy RS lập đỉnh mới nghĩa là mã đã giữ giá tốt hơn VN-Index so với mọi mốc trong kỳ, kể cả tuần lập đỉnh giá cũ. Nói cách khác, mã giảm ít hơn VN-Index tính từ thời điểm lập đỉnh giá.

Hệ quả cần nói rõ trên giao diện: dấu hiệu này xuất hiện nhiều nhất khi thị trường đang điều chỉnh. RS lập đỉnh mới có thể do mã đi ngang trong lúc VN-Index giảm, không nhất thiết do mã tăng. Mỗi lần phát hiện phải hiện ba con số: giá cách đỉnh cũ, VN-Index cách mức tại ngày lập đỉnh, và RS cao hơn mức cũ bao nhiêu.

**2.2. Cách tính (đề xuất)**

- **Chuỗi tuần.** Gom chuỗi ngày đã ghép theo tuần, lấy phiên cuối mỗi tuần cho cả mã và VN-Index. Vì lấy từ chuỗi đã ghép ngày, hai luôn cùng ngày. Tuần đang diễn ra bị loại.
- **Đỉnh cũ.** Đỉnh giá và đỉnh RS cao nhất trong 52, 104 hoặc 156 tuần, không tính 4 tuần gần nhất. Như vậy một đỉnh mới không bị so với chính nó.
- **Điều kiện phát hiện tại tuần t**, cả bốn phải đúng:
  1. RS tuần t cao hơn đỉnh RS cũ ít nhất 0,5%.
  2. Giá đóng cửa tuần t thấp hơn đỉnh giá cũ từ 2% đến 25%. Dưới 2% là sắp vượt đỉnh; dưới 25% là quá xa.
  3. Tuần t là tuần đã đóng cửa.
  4. Đỉnh RS cũ cách ít nhất 8 tuần, tránh đỉnh mới chỉ hơn đỉnh vài tuần trước.
- **Gộp đợt.** RS có thể lập đỉnh mới nhiều tuần liên tiếp. Các tuần liên tiếp gộp thành một đợt. Đợt kết thúc khi giá đóng cửa vượt đỉnh cũ, hoặc khi RS giảm hơn 10% so với đỉnh của đợt.

**2.3. Hiển thị trong tab Sức mạnh dẫn dắt**

- Dấu gắn trên đường RS tại tuần bắt đầu mỗi đợt, và một đường ngang mức đỉnh giá cũ trên khung giá.
- Bảng các đợt trong kỳ, mỗi dòng gồm: ngày bắt đầu, số tuần kéo dài, giá cách đỉnh cũ, VN-Index cách mức ngày lập đỉnh, RS hơn mức cũ, trạng thái (đang kéo dài, giá đã vượt đỉnh, RS đã đổ).
- Nút chọn kỳ 1 năm, 2 năm, 3 năm. Mã niêm yết muộn hơn thì kỳ dài hơn hiện "Chưa đủ dữ liệu".
- Không thay đổi cơ sở dữ liệu: chuỗi ngày từ 2021 đã được trả về trọn vẹn, mọi phép tính làm ở client.

**2.4. Giới hạn**

- Dùng giá điều chỉnh và cùng một phiên bản giá, nên sự kiện chia cổ tức không tạo đỉnh giả.
- Tuần là đơn vị thô: đỉnh mới và đỉnh cũ cách nhau 0,5% vẫn tính là mới.
- Chưa có kiểm chứng lịch sử. Trước khi tin dấu hiệu này, nên đếm số đợt từ 2021 và so kết quả 13, 26, 52 tuần sau của mã với Prot Universe. Bước này tách riêng ở mục 5.

**3. Vấn đề 2: Sàng lọc cổ phiếu dẫn dắt**

**3.1. Sáu tiêu chí và cách đo**

Mọi tiêu chí tính theo tuần đã đóng cửa. "Dấu vết dòng tiền tổ chức" gọi là dấu ấn giá và khối lượng, vì dữ liệu không cho biết người mua là ai.

| Tiêu chí | Cách đo (ngưỡng khởi đầu) |
|---|---|
| Giảm nông hơn thị trường | VN-Index đang dưới đỉnh 52 tuần ít nhất 5%. Trong cùng thời điểm đó, mức giảm của mã từ đỉnh 52 tuần của nó tối đa 75% mức giảm của VN-Index, và lợi suất 13 tuần của mã không thấp hơn của VN-Index |
| RS đi ngang hoặc đi lên | Hệ số dáng RS qua 26 tuần không âm, và RS tuần cuối không thấp hơn trung bình 20 tuần của RS |
| Giữ đường trung bình lớn | Giá đóng cửa tuần trên MA40 tuần. Có thể chuyển sang MA10 tuần. Đường trung bình đang dâng lên |
| Nền co hẹp | Trong 26 tuần có từ 2 nhịp điều chỉnh về, mỗi nhịp tối đa 80% nhịp trước, nhịp cuối tối đa 12%. Tổng khối lượng 4 tuần gần nhất tối đa 75% trung bình 20 tuần. Độ rộng nền tối đa 20% |
| Dấu ấn giá và khối lượng | Trong 13 tuần: tổng khối lượng các tuần tăng chia tổng khối lượng các tuần giảm từ 1,2; có ít nhất 3 tuần tăng với khối lượng trên 1,2 lần trung bình 10 tuần; giá đứng vững trong các phiên bán tháo (mục 3.2) |
| Lợi nhuận tăng mạnh | Quy tắc C của CAN SLIM do người dùng chọn, theo EPS của VCI. Ghi rõ "nguồn VCI, chưa kiểm chứng" |

"Phiên bán tháo" là phiên VN-Index giảm từ 1%, trong 52 tuần. Chỉ số đứng vững là tỷ lệ các phiên đó mà mã có lợi suất cao hơn VN-Index. Yêu cầu ít nhất 5 phiên và tỷ lệ từ 70%.

Khối lượng dùng cùng một cơ sở so sánh theo chuẩn `volume_basis`. Cửa sổ khối lượng không so sánh được thì tiêu chí hiện "Chưa đủ dữ liệu", không tính là đạt hay trượt.

**3.2. Trend Template**

Trend Template là bộ lọc tám điều kiện của Mark Minervini, dùng để trả lời một câu hỏi trước khi tìm điểm mua: cổ phiếu có đang trong xu hướng tăng giai đoạn 2 hay không. Ông yêu cầu đạt ít nhất 7 trong 8 điều kiện tại thời điểm mua, và lý tưởng là đủ 8.

| Điều kiện | Nội dung |
|---|---|
| 1 | Giá trên MA150 ngày và MA200 ngày |
| 2 | MA150 trên MA200 |
| 3 | MA200 đi lên trong ít nhất 1 tháng |
| 4 | MA50 trên MA150 và MA200 |
| 5 | Giá trên MA50 |
| 6 | Giá cao hơn đáy 52 tuần ít nhất 30% |
| 7 | Giá trong khoảng 25% dưới đỉnh 52 tuần |
| 8 | Xếp hạng RS từ 70 trở lên |

Hệ thống đã có một phần trong `vcp.py::_stage_two`: điều kiện 1 (một phần), 3 và 7. Cần thêm hàm `trend_template` trả về tám cờ. Điều kiện 8 dùng phân vị RS Prot sẵn có (`rs_percentile` từ 70), vì hệ thống không có RS Rating của IBD.

**3.3. Quy trình ba bước**

| Bước | Việc | Trạng thái hiển thị |
|---|---|---|
| 1. Lọc hằng tuần | Chạy sau mỗi EOD cho toàn universe. Mỗi mã có điểm từ 0 đến 6 theo số tiêu chí đạt. Thêm nhãn "thị trường đang điều chỉnh" khi VN-Index dưới đỉnh 52 tuần từ 5% | Danh sách "Ứng viên dẫn dắt", sắp theo điểm rồi theo RS |
| 2. Chờ FTD | Tính trạng thái VN-Index bằng đúng quy tắc `recovery_status`: NEW_LOW, RALLY_ATTEMPT hoặc FTD_CONFIRMED, kèm ngày FTD | Trước FTD: danh sách chỉ để theo dõi. Sau FTD: các mã đủ điều kiện mới sang bước 3 |
| Bước 3. Vượt nền sớm | Mã vượt đỉnh 10 tuần với khối lượng phiên từ 1,5 lần trung bình 50 phiên. Ngành thuộc 3 nhóm sức khỏe cao nhất và có ít nhất 2 mã ứng viên cùng ngành. Trend Template từ 7 trong 8 | Danh sách "Vượt nền sớm", mỗi dòng ghi đủ hay thiếu điều kiện nào |

Hai mốc kỹ thuật được tách rõ. Mốc "vượt nền" mô tả giá và khối lượng. Mốc "cho phép mua" chỉ mở sau FTD và sau khi cổng `regime_ok` đã đạt. Tab không đặt lệnh và không phát tín hiệu.

**3.4. Nơi lưu và nơi hiển thị**

- **Tính:** thêm bằng chứng tuần vào module Chu kỳ cổ phiếu (`investment_modules.py`), module đã chạy sau mỗi EOD và lưu một dòng hiện hành cho mỗi mã. Dung lượng tăng ước dưới 100 KB. Không tạo bảng mới.
- **Hiển thị:** thêm bảng "Ứng viên dẫn dắt" vào tab Sức mạnh dẫn dắt, dưới biểu đồ. Bấm vào mã để mở biểu đồ RS của mã đó.
- **FTD và cổng thị trường:** tính tại chỗ từ chuỗi VN-Index mà client đọc được, không cần lưu thêm.

**4. Những điểm cần lưu ý cho thị trường Việt Nam**

- Dữ liệu từ 2021, nên điều kiện 3 năm và MA200 hơi hạn chế ở các mã niêm yết muộn. Mã thiếu lịch sử hiện "Chưa đủ dữ liệu".
- Cổ phiếu niêm yết thụt lùi về khối lượng sau sự kiện chia tách có thể làm các phép so khối lượng sai. Vì vậy tiêu chí khối lượng luôn kiểm tra cửa sổ so sánh được.
- Điểm sàng lọc là số tiêu chí đạt, không phải xác suất tăng. Không gọi nó là điểm IBD.

**5. Lộ trình**

1. **Dấu hiệu RS.** Gom tuần, phát hiện và gộp đợt, dấu gắn trên biểu đồ, bảng các đợt. Chỉ sửa client.
2. **Sàng lọc dẫn dắt.** Hàm `trend_template`, bằng chứng tuần trong module Chu kỳ, bảng Ứng viên dẫn dắt, trạng thái FTD.
3. **Tùy chọn.** Kiểm chứng lịch sử hai nội dung trên từ 2021 trước khi quyết định ngưỡng cuối. Bản theo ngày và cảnh báo không đề xuất.

**6. Điểm cần chốt**

1. Dấu hiệu RS tính theo tuần (đề xuất) hay theo ngày. Ngày nhạy hơn và nhiều tín hiệu giả hơn.
2. Ngưỡng ở mục 2.2 và 3.1 là mốc khởi đầu. Bạn có muốn số nào khác.
3. Lợi nhuận có đưa vào điểm sàng lọc hay chỉ hiển thị bên cạnh.
4. Sàng lọc đặt trong tab Sức mạnh dẫn dắt (đề xuất) hay trong Bộ lọc tín hiệu.
