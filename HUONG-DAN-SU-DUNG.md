# Hướng dẫn sử dụng nhanh MotoPOS

Phần mềm quản lý cửa hàng phụ tùng xe máy. Dành cho người mới bắt đầu, đọc khoảng 10 phút.

---

## 1. Bắt đầu

- Mở trang **https://phutung.medposmc.io.vn** trên máy tính hoặc điện thoại.
  Trên máy quầy cũng có thể mở **http://localhost:4001**.
- Đăng nhập bằng **tên đăng nhập và mật khẩu** do chủ cửa hàng cấp.
- Nhập sai mật khẩu **5 lần liên tiếp** thì tài khoản bị **tạm khóa 15 phút**. Muốn đăng nhập lại sớm, nhờ chủ cửa hàng bấm **Mở khóa**.
- Đổi mật khẩu: bấm vào **tên của bạn** (góc phải trên cùng), chọn **Đổi mật khẩu**.
  Mật khẩu cần ít nhất 6 ký tự.
- Trên điện thoại, menu nằm trong nút **☰** ở góc trái.

### Hai loại tài khoản

| | Chủ cửa hàng | Nhân viên |
|---|---|---|
| Bán hàng, xem hàng hóa, hóa đơn, khách hàng | ✅ | ✅ (chỉ cửa hàng của mình) |
| Xem tổng quan, báo cáo, lợi nhuận, giá vốn | ✅ | ❌ |
| Thêm/sửa hàng hóa, nhập hàng, hủy hóa đơn | ✅ | ❌ |
| Quản lý nhân viên, chi nhánh, sao lưu | ✅ | ❌ |

### Hai loại hàng hóa

| Loại | Ví dụ | Tồn kho |
|---|---|---|
| **Phụ tùng / hàng hóa** | Má phanh, bugi, nhớt, lốp, ắc quy | Có. Phải **nhập hàng** mới bán được |
| **Dịch vụ / tiền công** | Công thay nhớt, công thay má phanh, vá săm | Không. Bán được ngay, không cần nhập kho |

---

## 2. Bán hàng (dùng nhiều nhất)

Đăng nhập xong là vào thẳng **trang Bán hàng**. Muốn xem hàng hóa, nhập hàng, báo cáo... thì bấm **← Quản lý** ở góc trên; từ trang quản lý bấm **🛒 Bán hàng** để quay lại.

1. **Tìm hàng** ở ô tìm kiếm (phím tắt **F3**). Có thể gõ:
   - tên hàng: *má phanh*, *bugi*
   - mã phụ tùng: *06455-KVB*
   - dòng xe: *vision*, *wave alpha*
   - hoặc kết hợp: *má phanh vision*, *nhông xích wave*
   - **Gõ không dấu vẫn tìm được**: *cong thay nhot* ra "Công thay nhớt".
   Dùng phím ↑ ↓ để chọn, **Enter** để thêm vào giỏ. Kết quả tìm có hiện **vị trí kệ** để lấy hàng cho nhanh.
2. **Thêm tiền công** nếu có thay lắp: tìm *công thay...* và thêm vào cùng hóa đơn.
3. **Chọn đơn vị** (Cái / Bộ / Hộp / Thùng...). Giá tự đổi theo đơn vị.
4. **Sửa số lượng** bằng nút − / +, hoặc gõ trực tiếp. Có thể sửa **đơn giá** nếu bớt giá cho khách.
5. **Khách hàng** (không bắt buộc): tìm theo tên hoặc số điện thoại, hoặc bấm **+ Thêm mới**. Để trống là **khách lẻ**.
6. Nhập **giảm giá** nếu có, rồi chọn **Tiền mặt / Chuyển khoản / Thẻ**.
7. Nhập số tiền khách đưa, hoặc bấm nhanh các nút mệnh giá. Phần mềm tự tính **tiền thừa**.
8. Bấm **THANH TOÁN** (phím tắt **F9**), rồi bấm **🖨 In hóa đơn** nếu cần.

**Cần biết khi bán:**
- Ô **Ghi chú** dưới giỏ hàng dùng để ghi **biển số xe, số km, thời hạn bảo hành**... Ghi chú được in trên hóa đơn.
- Nếu báo **"Không đủ tồn kho"**, nghĩa là trong kho không đủ số lượng để bán. Kiểm tra lại ở **Hàng hóa**.
- Giá vốn được tính **nhập trước xuất trước**: hàng nhập đợt trước được bán trước, nên lợi nhuận tính đúng theo giá nhập thực tế.

### Bán hàng bằng giọng nói 🎤 (mọi nhân viên)

1. Bấm nút **🎤 Nói** cạnh ô tìm kiếm (phím tắt **F4**). Lần đầu trình duyệt hỏi quyền micro: bấm **Cho phép**.
2. Nói tên hàng và số lượng, VD: *"2 cái bugi NGK, 1 bộ má phanh trước Vision, công thay nhớt"*.
   Chữ hiện ngay trong lúc nói. Nói xong ngừng khoảng 2 giây là phần mềm tự dừng, hoặc bấm **■ Xong**.
3. Hàng nhận ra chắc chắn được **thêm thẳng vào giỏ** với đúng đơn vị và giá bán. Nói được cả **dịch vụ / tiền công** (VD "công thay nhớt"). Nói thêm hàng đã có trong giỏ thì số lượng được cộng dồn.
4. Tên chưa rõ (VD chỉ nói "má phanh" mà có cả má phanh trước và sau) hiện ở khung trên giỏ hàng: **bấm chọn đúng hàng**, hoặc ✕ để bỏ qua.
5. Kiểm tra giỏ hàng rồi **THANH TOÁN** như bình thường. Nói **không** tự tạo hóa đơn.

**Mẹo:** nói số lượng **trước** tên (VD "2 cái bugi") hoặc **sau** tên (VD "bugi 2 cái") đều được; không nói số lượng thì tính là 1.
Dùng trên **Chrome, Edge hoặc Safari** và cần Internet. Hầu hết câu nói được xử lý ngay trên máy chủ (không tốn lượt AI); chỉ câu khó mới nhờ AI (nếu chủ cửa hàng đã cài khóa AI ở mục 7).

---

## 3. Các màn hình khác

| Màn hình | Dùng để |
|---|---|
| **Tổng quan** *(chủ)* | Doanh thu, lợi nhuận hôm nay; biểu đồ 7 ngày; hàng bán chạy; **giá trị tồn kho**; **danh sách sắp hết hàng** (kèm vị trí kệ) |
| **Hàng hóa** | Tra cứu phụ tùng, giá, tồn kho, dòng xe lắp được, vị trí kệ. Lọc theo **nhóm hàng**, **hãng**, hoặc: Còn hàng / Sắp hết hàng / Hết hàng / Dịch vụ. Bấm vào một mặt hàng để xem **tồn kho theo từng đợt nhập** |
| **Nhập hàng** *(chủ)* | Tạo, sửa, hủy phiếu nhập hàng từ nhà cung cấp |
| **Hóa đơn** | Xem lại hóa đơn đã bán (lọc theo ngày, khách, trạng thái); chủ cửa hàng hủy được hóa đơn |
| **Khách hàng** | Danh sách khách, lịch sử mua hàng, tổng tiền đã mua. Ô **Ghi chú** của khách nên ghi **xe của khách** (VD: *Vision 59C2-678.90*), tìm theo đó được |
| **Nhà cung cấp** *(chủ)* | Danh sách nhà cung cấp, tổng tiền mua, **công nợ** |
| **Báo cáo** *(chủ)* | Doanh thu, giá vốn, lợi nhuận theo ngày / theo mặt hàng / theo chi nhánh |
| **Nhân viên** *(chủ)* | Tạo tài khoản, gán chi nhánh, khóa hoặc mở khóa, đặt lại mật khẩu |
| **Thiết lập** *(chủ)* | Quản lý chi nhánh, sao lưu dữ liệu |

---

## 4. Thiết lập chi nhánh (nhiều cửa hàng)

MotoPOS dùng chung cho nhiều cửa hàng của cùng một chủ. Mỗi cửa hàng là một **chi nhánh**. Nếu chỉ có một cửa hàng, chỉ cần làm Bước 1 và đổi tên "Chi nhánh 1".

### Dữ liệu nào riêng, dữ liệu nào chung

| Riêng từng chi nhánh | Dùng chung cho mọi chi nhánh |
|---|---|
| Danh mục hàng hóa, giá bán | Khách hàng (lịch sử mua ở mọi cửa hàng) |
| Tồn kho | Nhà cung cấp và công nợ |
| Hóa đơn bán hàng | Nhóm hàng (Phanh, Dầu nhớt, Lốp - Săm...) |
| Phiếu nhập hàng | Tài khoản chủ cửa hàng |
| Nhân viên làm việc tại đó | |

### Thiết lập lần đầu (làm một lần)

**Bước 1. Đặt tên các cửa hàng**
1. Vào **Thiết lập → Chi nhánh (cửa hàng)**.
2. Hệ thống có sẵn **"Chi nhánh 1"**. Bấm **Sửa** và điền:
   - **Tên chi nhánh:** tên thật, ví dụ *Phụ tùng xe máy Minh Châu*.
   - **Địa chỉ** và **Điện thoại**. Hai thông tin này **in trên hóa đơn** của cửa hàng đó.
3. Có thêm cửa hàng thì bấm **+ Thêm chi nhánh** với thông tin tương tự.

**Bước 2. Tạo tài khoản nhân viên**
1. Vào **Nhân viên → + Thêm tài khoản**.
2. Điền họ tên, tên đăng nhập, vai trò **Nhân viên**.
3. Ở ô **Chi nhánh làm việc**, chọn cửa hàng nhân viên đó làm. Ô này **bắt buộc**.
4. Đặt mật khẩu, hoặc bấm **🎲 Tạo mật khẩu ngẫu nhiên**, rồi ghi lại để đưa cho nhân viên.

**Bước 3. Nhập danh mục hàng và tồn kho ban đầu**
1. Ở ô **🏪 chọn chi nhánh** trên thanh menu, chọn cửa hàng cần thiết lập.
2. Vào **Hàng hóa → + Thêm hàng hóa** để thêm từng phụ tùng và dịch vụ (xem Mục 5).
3. Vào **Nhập hàng → + Nhập hàng** để nhập số lượng đang có trong kho.

### Làm việc hằng ngày

**Chủ cửa hàng:** dùng ô **🏪 chi nhánh** trên thanh menu.
- Chọn **một cửa hàng** để xem và thao tác riêng cửa hàng đó.
- Chọn **Tất cả chi nhánh** để xem tổng: Tổng quan có bảng **So sánh chi nhánh**, Báo cáo có tab **Theo chi nhánh**.
- **Bán hàng và nhập hàng** luôn phải chọn một cửa hàng cụ thể. Nếu đang ở "Tất cả", phần mềm sẽ hỏi trước khi cho làm tiếp.

**Nhân viên:** không cần chọn gì. Nhân viên chỉ thấy và chỉ bán được hàng của cửa hàng mình.

---

## 5. Dành cho chủ cửa hàng

### Thêm phụ tùng mới
Vào **Hàng hóa** và bấm **+ Thêm hàng hóa**, rồi điền:
- **Tên hàng**: nên ghi rõ, VD *Má phanh trước Vision*.
- **Mã phụ tùng / mã OEM**: mã in trên vỏ hộp của hãng, VD *06455-KVB-951*. Giúp tìm nhanh và tránh nhầm hàng.
- **Hãng**: Honda, Yamaha, NGK, Castrol...
- **Dòng xe lắp được**: các dòng xe, cách nhau bằng dấu phẩy, VD *Wave Alpha, Wave RSX, Future*. Khi khách hỏi "có má phanh cho Vision không", chỉ cần gõ *má phanh vision*.
- **Vị trí kệ**: VD *A1*, *Kệ 3 - Tầng 2*. Hiện khi tìm hàng để lấy hàng nhanh.
- **Đơn vị cơ bản**: đơn vị nhỏ nhất, VD *Cái*, *Bộ*, *Chai*. Tồn kho luôn tính theo đơn vị này.
- **Đơn vị quy đổi** (nếu có): VD *Hộp = 10 cái* (bugi), *Thùng = 24 chai* (nhớt), mỗi đơn vị có giá bán riêng.
- **Tồn tối thiểu**: tồn kho xuống dưới số này thì hàng hiện trong danh sách "Sắp hết hàng".

Hàng mới thêm có tồn kho bằng 0. Phải **nhập hàng** thì mới bán được.

### Thêm dịch vụ / tiền công
Vào **Hàng hóa → + Thêm hàng hóa**, đánh dấu ô **"Đây là dịch vụ / tiền công"**, điền tên (VD *Công thay nhớt*), đơn vị (*Lần*) và giá. Dịch vụ không cần nhập hàng, bán được ngay.

### Nhập hàng
Vào **Nhập hàng** và bấm **+ Nhập hàng**.
1. Tìm và thêm từng phụ tùng. Với mỗi dòng, chọn đơn vị, nhập số lượng và giá nhập.
2. Chọn **nhà cung cấp**, nhập **tiền đã trả**. Phần chưa trả được tính vào **công nợ**.
3. Bấm **Hoàn thành nhập hàng**. Hàng vào kho ngay.

**Sửa hoặc hủy phiếu nhập:** mở phiếu, rồi bấm **✎ Sửa phiếu** hoặc **Hủy phiếu**.
- Hàng của phiếu **chưa bán**: sửa được toàn bộ, hoặc hủy được (hàng sẽ rút khỏi kho).
- Hàng **đã bán**: chỉ sửa được nhà cung cấp, tiền đã trả và ghi chú; không hủy được. Cách này giữ đúng tồn kho và giá vốn.

### Hủy hóa đơn bán
Vào **Hóa đơn**, mở hóa đơn và bấm **Hủy hóa đơn**. Hàng được trả lại kho.

### Nhân viên
- **Nhân viên → + Thêm tài khoản**: chọn vai trò và **chi nhánh làm việc**.
- Khi nhân viên nghỉ việc: mở tài khoản đó, bấm **Sửa**, rồi bỏ chọn **Cho phép đăng nhập**.

### Xóa dữ liệu
- **Khách hàng / Nhà cung cấp:** bấm **Xóa** ở cuối dòng. Hóa đơn, phiếu nhập cũ vẫn được giữ (khách cũ ghi là *Khách lẻ*). Nhà cung cấp còn nợ thì phải trả hết nợ mới xóa được.
- **Hàng hóa:** mở hàng hóa và bấm **Xóa**.
- **Hóa đơn / Phiếu nhập:** phải **Hủy** trước (để hàng được trả lại / rút khỏi kho), sau đó mới có nút **🗑 Xóa hẳn**.
- **Tài khoản nhân viên:** bấm **Xóa** nếu tài khoản chưa bán / nhập hàng lần nào. Đã có hóa đơn thì chỉ khóa được (bỏ chọn *Cho phép đăng nhập*), để hóa đơn cũ vẫn biết ai bán.
- **Xóa toàn bộ dữ liệu** (Thiết lập, cuối trang): xóa hết hàng hóa, tồn kho, hóa đơn, phiếu nhập, khách hàng, nhà cung cấp – dùng để **xóa dữ liệu mẫu trước khi bán thật**. Giữ lại tài khoản và chi nhánh. Phải gõ chữ **XOA** để xác nhận; phần mềm tự sao lưu trước khi xóa.

### Sao lưu
- Phần mềm **tự sao lưu mỗi 24 giờ**. Muốn sao lưu ngay, vào **Thiết lập → Sao lưu dữ liệu** và bấm **Sao lưu ngay**.
- Nên đặt thư mục sao lưu trong **Google Drive** để có bản sao trên mạng. Xem *HUONG-DAN-CAI-DAT.md*, Bước 6.

---

## 6. Câu hỏi thường gặp

**Không tìm thấy hàng khi bán?**
Hàng chưa được thêm, hoặc đã hết hàng (màn bán hàng chỉ hiện hàng còn tồn và dịch vụ). Kiểm tra ở **Hàng hóa**.

**Một phụ tùng lắp được nhiều dòng xe thì sao?**
Ghi tất cả vào ô **Dòng xe lắp được**, cách nhau bằng dấu phẩy. Tìm theo dòng xe nào cũng ra.

**Bán nhầm?**
Báo chủ cửa hàng **hủy hóa đơn**, rồi bán lại cho đúng.

**Nhân viên không thấy menu Tổng quan, Báo cáo, Nhập hàng?**
Đúng như thiết kế: các mục này chỉ dành cho chủ cửa hàng.

**Báo "Tài khoản đang tạm khóa"?**
Do nhập sai mật khẩu nhiều lần. Chờ 15 phút, hoặc nhờ chủ cửa hàng mở khóa ở mục **Nhân viên**.

**Trang không vào được từ bên ngoài (báo lỗi 502 / 1033)?**
Máy chạy phần mềm đang tắt, mất mạng, hoặc MotoPOS chưa chạy. Kiểm tra lại máy đó.


---

## 7. Nhập kho bằng giọng nói (AI) *(chủ cửa hàng)*

Đọc cả danh sách hàng nhập một lần, AI tự tách tên hàng, mã, số lượng, đơn vị, giá. Bạn kiểm tra, sửa rồi mới lưu.

1. Vào **Nhập hàng → 🎤 Nhập bằng giọng nói**.
2. Chọn cách nhận dạng (phần mềm nhớ lựa chọn cho lần sau):
   - **⚡ Nhanh** (mặc định trên Chrome, Edge, Safari): **chữ hiện ngay trong lúc nói**, nói xong chỉ chờ khoảng 1 giây để phân tích. Nếu mã phụ tùng, tên riêng bị nghe sai, bấm **🎯 Nhận dạng lại bằng AI** (trên máy tính) để AI nghe lại chính đoạn vừa nói.
   - **🎯 Chính xác**: AI nghe sau khi bạn nói xong – chậm hơn vài giây nhưng nhận mã phụ tùng, tên riêng tốt hơn.
3. Bấm nút **🎤**, cho phép trình duyệt dùng micro, rồi đọc. Ví dụ:
   “Nhập 10 bộ má phanh trước Vision giá 62 nghìn, 2 thùng nhớt Honda 0.8 lít giá 1 triệu 7 một thùng, mã 06455-KVB-951 thêm 5 bộ. Nhà cung cấp Minh Phát.”
   Nói xong **ngừng khoảng 2 giây** là phần mềm tự dừng và **tự phân tích ngay** (hoặc bấm **■**). Mỗi lần nói tối đa 2 phút. Có thể bấm 🎤 nói tiếp, nội dung được nối thêm.
4. Nội dung nghe được hiện trong ô chữ. Nếu sai, **sửa trực tiếp** rồi nhấn **Enter** để phân tích lại. Cũng có thể **gõ hoặc dán** nội dung thay vì nói.
5. Bảng **Kiểm tra trước khi nhập kho** hiện từng dòng:
   - 🟢 **Khớp mã / Khớp tên**: đã tìm đúng hàng có sẵn.
   - 🟡 **Gợi ý – kiểm tra lại**: tên chưa chắc chắn. Chọn đúng hàng trong danh sách gợi ý, hoặc bấm **🔍 Tìm hàng khác**.
   - 🔵 **Hàng mới**: chưa có trong danh mục. Bấm **➕ Tạo hàng mới**, nhập tên, đơn vị, **giá bán**. Hàng mới được tạo cùng lúc với phiếu nhập.
   - Dòng **tô đỏ** là còn thiếu thông tin, phải sửa mới xác nhận được.
   - Sửa được đơn vị, số lượng, giá nhập; bỏ dòng (✕) hoặc **+ Thêm dòng**.
6. Kiểm tra **nhà cung cấp** (tự chọn nếu nghe được tên), **tiền trả NCC**, rồi bấm **✔ Xác nhận nhập kho**.

**Kho chỉ thay đổi khi bạn bấm Xác nhận.** Trước đó, mọi thứ chỉ là bản nháp. Nếu có lỗi ở bất kỳ dòng nào, không dòng nào được lưu.

Mẹo:
- Nói rõ, chậm, mỗi mặt hàng một câu: *tên hàng – số lượng – đơn vị – giá*.
- Giá nói kiểu nào cũng được: *90 nghìn*, *90k*, *1 triệu 2*, *1tr2*.
- Nói kèm **dòng xe** (VD: *má phanh trước Vision*) hoặc đọc **mã phụ tùng** để phần mềm tìm đúng hàng.
- Dịch vụ (tiền công) không nhập kho nên không xuất hiện ở đây.
- Micro chỉ dùng được khi mở trang bằng **https://** (tên miền) hoặc **http://localhost** trên máy quầy.
- Nếu trang báo chưa bật tính năng: chủ cửa hàng cần thêm khóa AI miễn phí (Google Gemini, Cloudflare hoặc Groq) (xem *HUONG-DAN-CAI-DAT.md*, mục "Bật nhập kho bằng giọng nói").
