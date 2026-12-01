# MotoPOS – Phần mềm quản lý cửa hàng phụ tùng xe máy

Ứng dụng web quản lý bán hàng cho cửa hàng phụ tùng xe máy: bán hàng tại quầy (kèm tiền công thay lắp), tra cứu phụ tùng theo **mã phụ tùng, hãng, dòng xe**, quản lý kho, nhập hàng, khách hàng, nhà cung cấp và báo cáo doanh thu/lợi nhuận.

> Xây dựng từ cùng nền tảng với MedPOS (phần mềm nhà thuốc), bỏ phần lô/hạn dùng/kê đơn và thêm nghiệp vụ phụ tùng. Giao diện và luồng nghiệp vụ được thiết kế **tham khảo** các phần mềm quản lý bán hàng phổ biến tại Việt Nam; đây là sản phẩm độc lập, không sử dụng mã nguồn, thương hiệu hay tài nguyên của bên thứ ba.

## Tính năng

| Màn hình | Chức năng |
|---|---|
| **Tổng quan** | Doanh thu, số hóa đơn, lợi nhuận hôm nay (so với hôm qua), giá trị tồn kho, biểu đồ 7 ngày, top hàng bán chạy, danh sách sắp hết hàng (kèm vị trí kệ), hoạt động gần đây |
| **Bán hàng (POS)** | Tìm theo tên / mã phụ tùng / hãng / dòng xe / mã vạch, **gõ không dấu vẫn tìm được**, nhiều từ khóa cùng lúc (VD: *má phanh vision*); bán phụ tùng và **dịch vụ (tiền công)** trên cùng hóa đơn; nhiều đơn vị (Cái/Hộp/Thùng); khách hàng, giảm giá, tiền thừa, in hóa đơn kèm ghi chú (biển số, bảo hành). Phím tắt: `F3` tìm hàng, `F9` thanh toán |
| **Hàng hóa** | Mã phụ tùng/OEM, hãng, dòng xe lắp được, vị trí kệ, nhóm hàng, đơn vị quy đổi, tồn tối thiểu; lọc theo hãng, nhóm, còn hàng / sắp hết / hết hàng / dịch vụ; xem tồn kho theo từng đợt nhập |
| **Nhập hàng** | Tạo, sửa, hủy phiếu nhập; theo đơn vị bất kỳ; ghi nhận công nợ nhà cung cấp |
| **Nhập kho bằng giọng nói** | Đọc nhiều mặt hàng một lần → AI miễn phí (Google Gemini / Cloudflare Workers AI / Groq, tự chuyển dự phòng khi một dịch vụ lỗi) tách tên, mã, số lượng, đơn vị, giá → đối chiếu danh mục, gợi ý khi tên chưa chính xác, tạo hàng mới → người dùng kiểm tra, sửa rồi xác nhận. Kho chỉ thay đổi khi xác nhận. Khóa API chỉ ở máy chủ |
| **Hóa đơn** | Lọc theo ngày/trạng thái, xem chi tiết, hủy hóa đơn (tự hoàn kho) |
| **Khách hàng / Nhà cung cấp** | Danh sách, thêm/sửa, ghi chú xe của khách, lịch sử mua hàng, tổng mua và công nợ |
| **Báo cáo** | Doanh thu, giá vốn, lợi nhuận gộp theo ngày, theo hàng hóa, theo chi nhánh, theo phương thức thanh toán |
| **Thiết lập** | Chi nhánh, tài khoản nhân viên, sao lưu dữ liệu |

### Nghiệp vụ phụ tùng
- **Dịch vụ / tiền công** (công thay nhớt, vá săm...): bán cùng hóa đơn với phụ tùng, không quản lý tồn kho, không nhập kho.
- **Giá vốn nhập trước xuất trước**: mỗi phiếu nhập là một đợt tồn kho với giá nhập riêng; khi bán, hàng nhập trước được xuất trước nên lợi nhuận tính đúng giá thực tế.
- **Đơn vị quy đổi**: tồn kho lưu theo đơn vị nhỏ nhất (VD: Chai); bán/nhập theo Thùng, Hộp... tự quy đổi.

### Nhiều cửa hàng (đa chi nhánh)
- Mỗi chi nhánh có **danh mục hàng hóa, tồn kho, hóa đơn, phiếu nhập riêng**; khách hàng, nhà cung cấp, nhóm hàng **dùng chung**.
- **Nhân viên** gắn với một chi nhánh, chỉ thấy và nhập liệu cho chi nhánh đó. **Chủ cửa hàng** xem từng chi nhánh hoặc tất cả.

### Bảo mật & vận hành
- **Đăng nhập & phân quyền** (chủ cửa hàng / nhân viên), **bắt buộc mật khẩu mạnh**, mật khẩu mã hóa scrypt, chặn dò mật khẩu theo IP và **tạm khóa từng tài khoản** sau 5 lần sai.
- **Tài khoản đầu tiên** chỉ tạo được trên chính máy chạy MotoPOS.
- **Sao lưu tự động** mỗi 24 giờ, giữ 30 bản; có thể lưu thẳng vào thư mục Google Drive.

## Công nghệ
- **Frontend**: React 18 + TypeScript + Vite, React Router
- **Backend**: Node.js + Express, SQLite (better-sqlite3)

## Cài đặt & chạy

Yêu cầu Node.js 18 trở lên.

```bash
npm install

# Chế độ phát triển (server :4001 + giao diện :5173, tự tải lại khi sửa code)
npm run dev
# → mở http://localhost:5173

# Chế độ chạy thật (1 cổng duy nhất)
npm run build
npm start
# → mở http://localhost:4001
```

Mặc định chạy ở cổng **4001** để chạy chung một máy với MedPOS (cổng 4000). Đổi cổng, thư mục dữ liệu, thư mục sao lưu... trong file `config.env` – sao chép từ [`config.env.example`](config.env.example).

- Dữ liệu mẫu để dùng thử (phụ tùng, dịch vụ, 2 chi nhánh, hóa đơn 14 ngày): `npm run seed` (**xóa toàn bộ dữ liệu hiện có**), hoặc đặt `SEED_DEMO=1` để tự tạo khi CSDL trống.
- Quên mật khẩu: `npm run reset-password -- <tên_đăng_nhập> <mật_khẩu_mới>`

**Cài đặt cho cửa hàng (Windows + tên miền + Google Drive): xem [HUONG-DAN-CAI-DAT.md](HUONG-DAN-CAI-DAT.md).**

**Hướng dẫn sử dụng cho người mới: xem [HUONG-DAN-SU-DUNG.md](HUONG-DAN-SU-DUNG.md).**

Cơ sở dữ liệu nằm ở `server/data/motopos.db` (đổi thư mục bằng `DATA_DIR`).

## Cấu trúc thư mục

```
client/            Giao diện React
  src/pages/       Các màn hình: Dashboard, POS, Products, Purchases, Invoices, ...
  src/components/  Thành phần dùng chung (Modal, Autocomplete, BarChart...)
server/
  src/db.js        Lược đồ CSDL SQLite, hàm tìm kiếm không dấu
  src/services.js  Nghiệp vụ bán hàng (nhập trước xuất trước, dịch vụ), hủy hóa đơn, nhập hàng
  src/api.js       REST API (/api/...)
  src/seed.js      Dữ liệu mẫu
  src/auth.js      Đăng nhập, phiên, phân quyền, tài khoản
  src/backup.js    Sao lưu tự động
scripts/windows/   Tự khởi động, dừng, cập nhật MotoPOS trên Windows
```

## Hướng phát triển tiếp
- Phiếu sửa chữa (nhận xe, báo giá, thợ phụ trách, trạng thái)
- Bảo hành phụ tùng theo hóa đơn
- Kiểm kho, trả hàng nhập, trả hàng bán, sổ quỹ
- Chuyển hàng giữa các chi nhánh
- Quét mã vạch bằng camera
