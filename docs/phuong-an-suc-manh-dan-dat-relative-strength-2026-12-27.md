**Phương án tab Sức mạnh dẫn dắt (Relative Strength so với VN-Index)**

Ngày: 27/12/2026. Đây là phương án đề xuất dựa trên đọc mã nguồn frontend, pipeline và migration hiện có. Bản dựng tại protstock.vercel.app (v0.0.0) yêu cầu đăng nhập, nên hiện trạng giao diện được xác minh từ mã nguồn.

**Trạng thái:** người dùng đã chốt các đề xuất ở mục 11. Bản đầu đã được code trong ngày 27/12/2026: hàm SQL, thư viện tính, tab một mã với biểu đồ hai khung, dải chỉ số và kiểm thử. Hướng dẫn sử dụng nằm ở `docs/suc-manh-dan-dat.md`. So sánh nhiều mã, URL, bảng số liệu, khung tuần/tháng và bảng xếp hạng thuộc giai đoạn sau.

**1. Mục tiêu**

Thêm tab thứ ba vào trang **Thị trường**, đứng cạnh **Radar dòng tiền**.

| Thứ tự | Tab | Trạng thái |
|---|---|---|
| 1 | Nhóm ngành | Hiện có |
| 2 | Radar dòng tiền | Hiện có |
| 3 | Sức mạnh dẫn dắt | Mới. Relative Strength của một cổ phiếu trong Prot Universe so với VN-Index, dữ liệu từ 2021 |

Tab trả lời ba câu hỏi: mã này mạnh hơn hay yếu hơn VN-Index; mức độ và thời điểm vượt hoặc thua; so với các mã khác thì thế nào. Tab mô tả tương quan giá, không phát tín hiệu mua bán.

**2. Hiện trạng đã kiểm tra**

- Thị trường hiện có hai tab, khai trong mảng tại `src/components/MarketPageCalendar.tsx` (dòng 229). Phím mũi tên, Home và End hiện chỉ đổi giữa hai tab (dòng 222 đến 228).
- Giá cổ phiếu nằm ở `daily_prices.close`, lưu bằng nghìn đồng/cổ phiếu (`STOCK_PRICE_UNIT`), là giá đã điều chỉnh theo sự kiện của VCI (`price_basis = VENDOR_CORPORATE_ACTION_ADJUSTED`).
- VN-Index nằm ở `market_index_prices.close`, lưu bằng điểm (`INDEX_PRICE_UNIT`).
- Chương trình dữ liệu lịch sử bắt đầu từ `HISTORY_START = 2021-01-01` (`pipeline/protstock/eod.py`).
- Prot Universe là các mã có `symbols.active = true`.
- Hệ thống đã có một chỉ báo RS. Hàm `relative_strength()` trong `pipeline/protstock/indicators.py` tính chênh hiệu suất 63 phiên: hiệu suất mã trừ hiệu suất VN-Index. Core Pack Relative Strength Leader dùng ngưỡng trên 5%. Con số này khác đường RS tỷ số của tab mới, nên tab hiển thị cả hai để tránh nhầm lẫn.
- Database có trần 450 MB và tác vụ nạp bù dừng ở 440 MB (`docs/database-capacity-2026-10.md`). Vì vậy phương án không thêm bảng lưu RS.

**3. Chuẩn dữ liệu**

Tab dùng đúng bộ lọc mà trang Phân tích mã đang dùng cho giá, và bộ lọc chỉ số mà EOD đang dùng cho VN-Index.

| Thành phần | Nguồn | Quy tắc |
|---|---|---|
| Giá cổ phiếu | `daily_prices.close` của một mã | Mã đang hoạt động. Chỉ bản ghi có `quality_status = 'VALID'`, hoặc `WARNING` kèm `VENDOR_CORPORATE_ACTION_ADJUSTED`. Chỉ bản ghi cùng `data_revision` mới nhất của mã, giống `stock_analysis_data` |
| VN-Index | `market_index_prices.close` của mã `VNINDEX` | Từ 2021-01-01 đến phiên đã công bố. Chỉ dùng một họ nguồn của phiên mới nhất, giống `_coherent_benchmark_rows` |
| Căn ngày | Ghép trong (`inner join`) theo `trading_date` | RS chỉ tồn tại ở phiên cả hai cùng có giá đóng cửa. Không lấy giá phiên trước điền vào phiên thiếu |
| Điểm kết thúc | Phiên đã công bố của `latestSignalPublication()` | Cùng phiên với dòng “Dữ liệu thị trường đến” ở đầu trang |

Giá của mã tính bằng nghìn đồng và VN-Index tính bằng điểm, nên RS thô là một số rất nhỏ và phụ thuộc đơn vị. Tab chỉ hiển thị RS sau chuẩn hoá; chuẩn hoá triệt tiêu đơn vị.

**4. Công thức**

Với `C_t` là giá đóng cửa của mã và `V_t` là VN-Index tại cùng phiên `t`:

- RS thô: `RS_t = C_t / V_t`.
- Phiên nền `b` là phiên đầu tiên trong khoảng đang xem mà cả hai cùng có giá.
- Giá và VN-Index chuẩn hoá: `P*_t = C_t / C_b × 100` và `V*_t = V_t / V_b × 100`.
- RS chuẩn hoá: `RS*_t = RS_t / RS_b × 100`, bằng `P*_t / V*_t × 100`. Cách này làm ba đường trên biểu đồ khớp nhau tuyệt đối.
- Hiệu suất tương đối trong kỳ: `(1 + hiệu suất mã) / (1 + hiệu suất VN-Index) − 1`, bằng `RS*cuối kỳ / 100 − 1`.
- Chênh hiệu suất 63 phiên: `hiệu suất mã − hiệu suất VN-Index` trên 63 phiên, đúng cách của `relative_strength()` và ngưỡng 5% của Core Pack.

Ví dụ: trong kỳ, mã tăng 20% và VN-Index tăng 10%. Giá chuẩn hoá là 120, VN-Index chuẩn hoá là 110, RS chuẩn hoá là 109,1. Hiệu suất tương đối là +9,1%. Chênh hiệu suất theo cách của Core Pack là +10,0 điểm phần trăm.

Đường giá trong tab là giá điều chỉnh của VCI theo chuẩn lưu trữ. Với các sự kiện chia cổ tức hoặc phát hành cổ phiếu, VCI điều chỉnh lại toàn bộ lịch sử. RS chuẩn hoá không đổi khi đó vì mọi giá cùng nhân một hệ số.

**5. Giao diện tab**

```
[Mã: FPT ▾]  [Kỳ: 3 tháng | 6 tháng | 1 năm | YTD | Từ 2021 | Tuỳ chọn]  [+ Thêm mã so sánh]
+--------------------------------------------------------------+
| Giá so với VN-Index · 100 = đầu kỳ     [Chuẩn hoá | Giá đóng cửa] |
|   đường giá của mã, đường VN-Index                                 |
+--------------------------------------------------------------+
| RS chuẩn hoá · 100 = đầu kỳ                                       |
|   đường RS của mã, đường ngang 100, đường RS của các mã so sánh  |
+--------------------------------------------------------------+
| Giá cuối | VN-Index | RS cuối | Hiệu suất mã / VN-Index / tương đối | Chênh 63 phiên | Phiên căn được |
Ghi chú: nguồn, số phiên thiếu giá, phiên đầu và cuối, trạng thái dẫn dắt, “Xem cách tính”
```

- **Chọn mã.** Ô gợi ý mã trong Prot Universe, giống `SymbolAutocomplete`. Mặc định là mã đang mở ở trang Tổng quan hoặc Phân tích mã.
- **Kỳ.** Đếm theo phiên VN-Index đã công bố, cùng cách chọn chu kỳ của Radar: 3 tháng là 63 phiên, 6 tháng là 126 phiên, 1 năm là 252 phiên. “Tuỳ chọn” dùng hai ô ngày.
- **Khung trên.** Mặc định hiển thị giá của mã và VN-Index cùng chuẩn hoá về 100 để so trực tiếp. Nút chuyển sang giá đóng cửa thật khi cần xem mức giá.
- **Khung dưới.** Đường RS với đường ngang mức 100. Khi thêm mã so sánh, các đường RS của mã khác vẽ thêm bằng màu phụ. Giới hạn bốn mã để giữ biểu đồ đọc được.
- **Hai khung chung một trục thời gian**, dựng bằng hai pane của `lightweight-charts` v5 (`addPane`, `moveToPane`). Khi đổi kích thước hoặc chủ đề thì vẽ lại, như `HistoryChart` đang làm.
- **Ngắt đường.** Phiên thiếu dùng điểm trắng để đường ngắt đúng chỗ, theo cách `HistoryChart` đang vẽ đoạn liền mạch.
- **Trạng thái dẫn dắt** là nhãn mô tả. “Dẫn dắt”: RS cuối kỳ trên 100 và cao hơn RS của 20 phiên trước. “Đi sau”: RS cuối kỳ dưới 100 và thấp hơn RS của 20 phiên trước. Các trường hợp khác ghi “Chưa rõ”. Dưới 21 điểm thì ghi “Chưa đủ dữ liệu”.
- **Di động.** Hai khung xếp dọc, tổng chiều cao khoảng 360 px. Dùng khóa vuốt của `StockChart` để cuộn trang không bị biểu đồ giữ.
- **Trạng thái rỗng và lỗi.** Chưa chọn mã, mã không còn hoạt động, mã chưa có giá sau 2021, và lỗi tải có thông báo riêng. Lỗi tải có nút thử lại.
- **URL.** Lưu `#market?view=rs&symbol=FPT&range=1y&to=2026-12-26` để quay lại đúng màn hình.

**6. Nguồn dữ liệu**

Thêm một hàm SQL, tính khi được gọi và không ghi bảng nào.

`public.relative_strength_series(p_symbol text, p_to date default null) returns jsonb`

- Trả về toàn bộ chuỗi đã căn ngày từ 2021-01-01 đến `p_to`, gồm ba mảng bằng độ dài `d` (phiên), `p` (giá của mã) và `i` (VN-Index), kèm `missing` (phiên VN-Index mà mã không có giá hợp lệ) và thông tin mã, nguồn, `data_revision`.
- Kèm các thuộc tính `stable`, `security invoker`, `set search_path = ''`. Thu hồi quyền thực thi từ `public` và `anon`, cấp cho `authenticated`, giống các hàm của Radar.
- Truy vấn chỉ đọc theo khóa chính của một mã và một chỉ số, khoảng 1.500 phiên kể từ 2021.

Frontend gọi hàm một lần cho mỗi mã cho đến phiên đã công bố, giữ kết quả trong React Query. Đổi kỳ chỉ cắt lại chuỗi sẵn có, nên không phải tải lại. Toàn bộ phép tính (chuẩn hoá, hiệu suất, trạng thái) nằm ở một thư viện thuần TypeScript để kiểm thử được.

Phương án dự phòng nếu không muốn thêm migration: frontend tự đọc `daily_prices` và `market_index_prices` và áp dụng đúng bộ lọc ở mục 3. Cách này phải phân trang 1.000 bản ghi và sao chép chuẩn dữ liệu ra client, nên chỉ dùng khi cần.

**7. Xử lý dữ liệu hụt**

| Tình huống | Cách hiển thị |
|---|---|
| Mã không có giá ở một phiên VN-Index (ngừng giao dịch, thiếu dữ liệu, bản ghi thuộc `data_revision` khác) | Không có RS ở phiên đó. Đường giá và đường RS của mã ngắt tại đó bằng điểm trắng, không nối liền. Ghi số phiên thiếu |
| Mã niêm yết sau 2021 | RS bắt đầu từ phiên đầu tiên trùng nhau. Ghi “Có dữ liệu từ ngày …” |
| Kỳ đang xem có dưới hai phiên căn được | Không vẽ, ghi “Chưa đủ dữ liệu” |
| Mã ngoài Prot Universe hoặc đã ngừng hoạt động | Không cho chọn ở ô gợi ý |

Khung Tuần và Tháng (giai đoạn 2) lấy từ chuỗi ngày đã căn: mỗi tuần hoặc tháng lấy phiên cuối cùng mà cả hai cùng có giá. Không dùng `derived_bars` riêng của từng bên vì ngày hoàn tất của mã và của chỉ số có thể lệch nhau.

**8. Việc triển khai dự kiến**

| Tệp | Nội dung |
|---|---|
| `supabase/migrations/<thời_gian>_relative_strength_series.sql` | Hàm ở mục 6. Áp dụng bằng workflow Database migrations hiện có |
| `src/lib/relativeStrength.ts` | Hàm thuần: chọn kỳ, chuẩn hoá, hiệu suất, chênh 63 phiên, trạng thái |
| `src/components/RelativeStrengthTab.tsx` và `relative-strength.css` | Tab, biểu đồ hai khung, dải chỉ số, ghi chú |
| `src/components/MarketPageCalendar.tsx` | Thêm tab `rs` vào tablist và panel. Sửa điều khiển bàn phím để di chuyển tuần tự trên ba tab |
| `tests/relative-strength.test.mjs`, `tests/relative-strength-migration.mjs`, `npm run test:rs` | Kiểm thử thư viện thuần và hàm SQL, thêm vào `ci.yml` |
| `src/lib/guideContent.ts` | Mục từ điển Relative Strength, dẫn về Thị trường |
| `docs/suc-manh-dan-dat.md`, `README.md` | Hướng dẫn sử dụng và cách tính |

**9. Kiểm thử và ngân sách**

- Thư viện thuần kiểm thử bằng `node --test`: chuẩn hoá với đúng phiên nền, RS bằng tỷ số hai đường chuẩn hoá, ngắt đường tại phiên thiếu, mã niêm yết sau 2021, gom tuần/tháng, ba nhãn trạng thái, và chênh 63 phiên ra cùng một số với `relative_strength()` của Python trên cùng một bộ số mẫu.
- Python có một kiểm thử dùng cùng bộ số mẫu đó cho `relative_strength()`.
- Migration kiểm thử bằng harness PGlite hiện có nếu phù hợp. Kiểm thử thủ công trên Windows và iPhone.
- Database không tăng dung lượng vì không lưu RS. Mỗi lần mở mã tải khoảng 1.500 điểm, ước dưới 60 KB trước khi nén. Chỉ tải khi tab đang mở.

**10. Lộ trình**

1. **Bản đầu.** Hàm SQL, thư viện tính, tab với một mã, biểu đồ hai khung, dải chỉ số, ghi chú, kiểm thử.
2. **Nên có.** So sánh thêm tối đa bốn mã, lưu trạng thái trên URL, bảng “Số liệu từng phiên”.
3. **Mở rộng.** Khung Tuần và Tháng. Bảng xếp hạng RS toàn Prot Universe theo kỳ cố định 3 tháng, 6 tháng, 12 tháng, YTD và từ 2021, lọc theo sàn và ngành, tính tại chỗ bằng một hàm SQL riêng. Đường trung bình của RS và thang log cho kỳ dài.

**11. Điểm cần chốt**

1. Nền chuẩn hoá: đầu kỳ đang xem (đề xuất), hoặc cố định từ 2021. Nền đầu kỳ đổi mức khi đổi kỳ nhưng giữ nguyên độ dốc; nền 2021 giữ một mức duy nhất song không so được mã niêm yết muộn.
2. Khung trên: mặc định chuẩn hoá 100 (đề xuất) để so trực tiếp với VN-Index, hoặc mặc định giá đóng cửa thật.
3. Phạm vi bản đầu: một mã trước, rồi thêm so sánh nhiều mã (đề xuất), hoặc đưa so sánh nhiều mã vào bản đầu.
4. Bảng xếp hạng toàn universe: để giai đoạn mở rộng (đề xuất) hay đưa vào sớm.
5. Tên tab giữ là “Sức mạnh dẫn dắt”, phụ đề “Relative Strength so với VN-Index”.
