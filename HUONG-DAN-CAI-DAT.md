# Hướng dẫn cài MotoPOS lên máy quầy (Windows) và đưa lên tên miền

Mô hình: **máy tính ở quầy** chạy MotoPOS và giữ dữ liệu → **Cloudflare Tunnel** (miễn phí) đưa trang web ra tên miền của bạn có HTTPS → **Google Drive** giữ bản sao lưu hằng ngày.

```
Điện thoại / máy ở nhà ──► https://tenmien.vn ──► Cloudflare ──(tunnel)──► Máy quầy: MotoPOS :4001
                                                                             └─► Sao lưu ──► Google Drive
```

> Trong hướng dẫn, thay `tenmien.vn` bằng tên miền thật của bạn.

> **Đã có MedPOS chạy trên máy này?** Làm theo mục [Chạy chung máy với MedPOS](#chạy-chung-máy-với-medpos-dùng-tên-miền-con) ở cuối: MotoPOS chạy cổng 4001, dùng chung tunnel Cloudflare, ra tên miền con như `phutung.medposmc.io.vn`. Không tốn thêm chi phí.

---

## Bước 1. Cài phần mềm cần thiết

Mở **PowerShell** (bấm phím Windows, gõ `PowerShell`, Enter) rồi chạy lần lượt:

```powershell
winget install --id OpenJS.NodeJS.LTS
winget install --id Git.Git
winget install --id Cloudflare.cloudflared
```

Cài xong, **đóng và mở lại PowerShell**.

## Bước 2. Tải MotoPOS về máy

```powershell
cd C:\
git clone https://github.com/NickHammer96/MotoPOS.git
cd C:\MotoPOS
npm install
npm run build
```

Repo đang ở chế độ Private nên Git sẽ mở cửa sổ đăng nhập GitHub. Bạn đăng nhập tài khoản của mình.

## Bước 3. Cấu hình

```powershell
copy config.env.example config.env
notepad config.env
```

Các dòng quan trọng:

| Dòng | Ý nghĩa |
|---|---|
| `BACKUP_DIR=G:\My Drive\MotoPOS-SaoLuu` | Nơi lưu bản sao lưu. Xem Bước 6 |
| `PORT=4001` | Cổng chạy MotoPOS (khác cổng 4000 của MedPOS) |
| `SEED_DEMO=0` | Cửa hàng thật: **không** tạo dữ liệu mẫu |

## Bước 4. Cho MotoPOS tự chạy khi bật máy

Mở thư mục `C:\MotoPOS\scripts\windows`, **chuột phải** vào `install-autostart.ps1` rồi chọn **Run with PowerShell**.

Khi thấy dòng `MotoPOS dang chay tai http://localhost:4001` là xong. Từ giờ, mỗi lần đăng nhập Windows, MotoPOS sẽ tự chạy ẩn và tự khởi động lại nếu bị lỗi.

| Việc cần làm | Cách làm |
|---|---|
| Dừng MotoPOS | Chạy `stop-motopos.ps1` |
| Gỡ chế độ tự chạy | Chạy `uninstall-autostart.ps1` |
| Xem nhật ký lỗi | Mở file `C:\MotoPOS\logs\motopos.log` |

## Bước 5. Tạo tài khoản

1. Trên **máy quầy**, mở trình duyệt vào **http://localhost:4001**.
2. Màn hình **Thiết lập lần đầu** hiện ra. Bạn tạo tài khoản **chủ cửa hàng**.
   Vì lý do bảo mật, bước này chỉ làm được trên chính máy quầy, không làm được qua tên miền.
3. Vào **Thiết lập → Chi nhánh**: sửa "Chi nhánh 1" thành tên cửa hàng thật (kèm địa chỉ, điện thoại để in trên hóa đơn). Có nhiều cửa hàng thì **+ Thêm chi nhánh**.
4. Vào **Thiết lập → Tài khoản nhân viên** để tạo tài khoản cho từng nhân viên và **chọn chi nhánh làm việc** của họ.

> **Nhiều cửa hàng dùng chung:** chỉ cài MotoPOS trên **một máy**. Nhân viên các cửa hàng khác vào qua tên miền. Máy này phải luôn bật – nếu tắt, các cửa hàng ở nơi khác không nhập liệu được.

Mật khẩu phải **đủ mạnh**: ít nhất 8 ký tự, có chữ và số, có chữ in hoa hoặc ký tự đặc biệt, không chứa tên đăng nhập, và không phải mật khẩu phổ biến như `Abc123456`. Khi gõ, các điều kiện sẽ hiện ✓ khi đạt. Lúc tạo tài khoản cho nhân viên, có thể bấm **🎲 Tạo mật khẩu ngẫu nhiên**.

| Vai trò | Quyền |
|---|---|
| Chủ cửa hàng | Toàn quyền |
| Nhân viên | Bán hàng, xem hàng hóa và hóa đơn, quản lý khách hàng. Không xem được tổng quan, báo cáo, lợi nhuận, nhập hàng; không hủy được hóa đơn |

## Bước 6. Sao lưu lên Google Drive

1. Cài **Google Drive for desktop**: https://www.google.com/drive/download/ rồi đăng nhập tài khoản Google.
2. Mở File Explorer. Google Drive sẽ hiện thành một ổ đĩa, thường là `G:`. Trong `G:\My Drive`, tạo thư mục `MotoPOS-SaoLuu`.
3. Trong `config.env`, đặt `BACKUP_DIR=G:\My Drive\MotoPOS-SaoLuu`.
   Nếu Drive dùng tên tiếng Việt thì có thể là `G:\Drive của tôi\MotoPOS-SaoLuu`. Hãy kiểm tra đúng đường dẫn trong File Explorer.
4. Khởi động lại MotoPOS: chạy `stop-motopos.ps1` rồi chạy lại `install-autostart.ps1`.
5. Vào **Thiết lập → Sao lưu dữ liệu** và bấm **Sao lưu ngay** để thử. Sau đó kiểm tra file `motopos-....db` đã xuất hiện trên drive.google.com.

MotoPOS tự sao lưu mỗi 24 giờ và giữ lại 30 bản gần nhất.

### Khôi phục từ bản sao lưu

1. Chạy `stop-motopos.ps1`.
2. Vào `C:\MotoPOS\server\data`. Đổi tên `motopos.db` thành `motopos-cu.db`, xóa `motopos.db-wal` và `motopos.db-shm` nếu có.
3. Chép bản sao lưu muốn dùng vào đây và đổi tên thành `motopos.db`.
4. Chạy `install-autostart.ps1` để khởi động lại.

## Bước 7. Đưa lên tên miền bằng Cloudflare Tunnel (miễn phí)

### 7.1. Chuyển tên miền về Cloudflare
1. Đăng ký tài khoản tại https://dash.cloudflare.com (gói **Free**).
2. Bấm **Add a domain** và nhập `tenmien.vn`.
3. Cloudflare sẽ đưa cho bạn 2 **nameserver** (dạng `xxx.ns.cloudflare.com`). Vào trang quản lý tên miền ở nơi bạn đã mua, thay nameserver cũ bằng 2 nameserver này.
4. Chờ Cloudflare báo tên miền **Active**. Thường mất từ vài phút đến vài giờ.

### 7.2. Tạo tunnel
1. Trong Cloudflare, vào **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel**.
2. Chọn **Cloudflared**, đặt tên (VD: `may-quay`), rồi bấm **Save**.
3. Chọn hệ điều hành **Windows**. Cloudflare hiện một lệnh dạng `cloudflared.exe service install eyJ...`.
   Mở **PowerShell bằng quyền Administrator** (chuột phải PowerShell → Run as administrator), dán và chạy lệnh đó.
   Tunnel sẽ được cài thành dịch vụ Windows và tự chạy khi bật máy.
4. Bấm **Next**. Ở mục **Public Hostname**:
   - **Subdomain:** để trống để dùng `tenmien.vn`, hoặc nhập `app` để dùng `app.tenmien.vn`.
   - **Domain:** chọn `tenmien.vn`.
   - **Service:** Type `HTTP`, URL `localhost:4001`.
5. Bấm **Save tunnel**.

Bây giờ mở `https://tenmien.vn` trên điện thoại (tắt Wi-Fi, dùng 4G để thử) là thấy trang đăng nhập MotoPOS.

### 7.3. Lớp bảo vệ thứ hai: Cloudflare Access (khuyên dùng)
Lớp này chặn người lạ ngay từ ngoài cửa. Chỉ những email bạn cho phép mới vào được tới trang đăng nhập.

1. Vào **Zero Trust** → **Access** → **Applications** → **Add an application** → **Self-hosted**.
2. Đặt tên `MotoPOS`, Domain là `tenmien.vn` (hoặc `app.tenmien.vn`), Session duration là `1 month`.
3. Ở phần **Policy**: Action **Allow**, Include → **Emails**, rồi nhập email của bạn và của nhân viên.
4. Bấm **Save**.

Khi vào trang, người dùng nhập email và nhận mã 6 số qua email, sau đó mới tới màn hình đăng nhập MotoPOS. Gói miễn phí cho tối đa 50 người dùng.

## Bước 8. Giữ máy quầy luôn bật

- **Settings → System → Power** → *When plugged in, put my device to sleep after*: chọn **Never**.
- Nên dùng **UPS** (bộ lưu điện) để tránh mất điện đột ngột làm hỏng dữ liệu.
- MotoPOS chỉ chạy khi đã đăng nhập Windows. Nếu máy khởi động lại, hãy đăng nhập Windows. Có thể bật tự đăng nhập bằng công cụ `netplwiz`.

Khi máy quầy tắt hoặc mất mạng, các máy ở nơi khác không truy cập được. Riêng máy quầy vẫn bán được qua http://localhost:4001 khi mất mạng.

## Cập nhật phiên bản mới

Chuột phải `scripts\windows\update-motopos.ps1` rồi chọn **Run with PowerShell**. Script sẽ:
1. Dừng MotoPOS và sao lưu dữ liệu vào `server\data\pre-update-...`
2. Tải code mới từ GitHub, cài đặt và build
3. Khởi động lại MotoPOS

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `https://tenmien.vn` báo lỗi 502 / 1033 | MotoPOS hoặc tunnel chưa chạy. Mở http://localhost:4001 trên máy quầy để kiểm tra. Xem `logs\motopos.log`. Kiểm tra dịch vụ `cloudflared` trong `services.msc` |
| Trang báo "MotoPOS chưa được thiết lập" | Chưa tạo tài khoản chủ. Làm Bước 5 trên máy quầy |
| Báo "Tài khoản đang tạm khóa" | Do nhập sai mật khẩu 5 lần liên tiếp. Chờ 15 phút, hoặc chủ cửa hàng vào **Thiết lập** → bấm **Mở khóa**. Đăng nhập trên chính máy quầy (http://localhost:4001) không bị khóa |
| Quên mật khẩu nhân viên | Chủ cửa hàng vào **Thiết lập** → Sửa → đặt lại mật khẩu |
| Quên mật khẩu chủ cửa hàng | Trên máy quầy, mở PowerShell tại `C:\MotoPOS` và chạy `npm run reset-password -- <tên_đăng_nhập> <mật_khẩu_mới>` |
| Sao lưu báo lỗi | Kiểm tra đường dẫn `BACKUP_DIR` có đúng không và Google Drive đã đăng nhập chưa |

## Chạy chung máy với MedPOS (dùng tên miền con)

Một máy tính chạy được cả MedPOS (nhà thuốc) và MotoPOS (phụ tùng). Hai phần mềm hoàn toàn tách biệt: thư mục, dữ liệu, tài khoản và sao lưu riêng.

| | MedPOS | MotoPOS |
|---|---|---|
| Cổng | 4000 | 4001 |
| Địa chỉ | `https://medposmc.io.vn` | `https://phutung.medposmc.io.vn` |
| Dữ liệu | `...\server\data\pharmacy.db` | `...\server\data\motopos.db` |
| Thư mục sao lưu nên đặt | `G:\My Drive\MedPOS-SaoLuu` | `G:\My Drive\MotoPOS-SaoLuu` |

**Thêm tên miền con vào tunnel đang có** (không cần tạo tunnel mới, không cần cài lại cloudflared):
1. Vào https://dash.cloudflare.com → **Zero Trust** → **Networks** → **Tunnels**.
2. Bấm vào tunnel đang dùng cho MedPOS (VD: `medpos`) → tab **Published application routes** (hoặc **Public Hostname**) → **Add a published application route**.
3. Điền:
   - **Subdomain:** `phutung`
   - **Domain:** `medposmc.io.vn`
   - **Service:** Type `HTTP`, URL `localhost:4001`
4. Bấm **Save**. Cloudflare tự tạo bản ghi DNS và chứng chỉ HTTPS.
5. Chờ khoảng 1 phút rồi mở `https://phutung.medposmc.io.vn`.

Muốn tên miền riêng cho cửa hàng phụ tùng (VD: `phutungabc.vn`): mua tên miền, thêm vào cùng tài khoản Cloudflare như Bước 7.1, rồi ở bước 3 ở trên chọn tên miền mới đó. Tunnel vẫn dùng chung.

Script dừng (`stop-motopos.ps1`) chỉ dừng đúng MotoPOS, không ảnh hưởng MedPOS và ngược lại.



## Bật nhập kho bằng giọng nói (AI miễn phí)

Có 3 dịch vụ AI **miễn phí** (không cần thẻ thanh toán). Chỉ cần **một** cái là chạy được; khai báo nhiều cái thì khi cái đầu bị lỗi hoặc hết lượt miễn phí, phần mềm **tự chuyển** sang cái tiếp theo.

| Dịch vụ | Cần gì | Ghi chú |
|---|---|---|
| **Google Gemini** (khuyên dùng) | Tài khoản Google | Một model vừa nghe vừa phân tích. Gói miễn phí có giới hạn lượt mỗi phút/ngày |
| **Cloudflare Workers AI** | Tài khoản Cloudflare (đang dùng cho tên miền) | Whisper + Llama 3.3. Miễn phí 10.000 "neuron" mỗi ngày (ước tính khoảng 8 phút ghi âm/ngày) |
| **Groq** | Tài khoản Groq | Whisper + gpt-oss. Dùng khi trang Groq hoạt động bình thường |

> OpenAI GPT-4o Transcribe **không có gói miễn phí** nên bị chặn. Phần mềm chỉ dùng dịch vụ trả phí nếu bạn tự đặt `AI_ALLOW_PAID=1`.

### Cách 1: Google Gemini (khuyên dùng)
1. Mở https://aistudio.google.com/apikey, đăng nhập bằng tài khoản Google.
2. Bấm **Create API key** (Tạo khóa API). Nếu được hỏi chọn dự án, chọn dự án có sẵn hoặc tạo mới.
3. Sao chép khóa (dạng `AIza...`).
4. Mở `config.env` của MotoPOS bằng Notepad, thêm dòng:
   ```
   GEMINI_API_KEY=AIza...khóa của bạn...
   ```
5. **Không bật thanh toán (Billing)** cho dự án đó, để luôn ở gói miễn phí.

> Lưu ý quyền riêng tư: ở gói miễn phí, Google có thể dùng nội dung gửi lên (đoạn ghi âm, tên hàng) để cải thiện sản phẩm của họ. Phần mềm **không** gửi thông tin khách hàng, doanh thu hay mật khẩu. Nếu không muốn, dùng Cloudflare.

### Cách 2: Cloudflare Workers AI (dùng tài khoản Cloudflare sẵn có)
1. Vào https://dash.cloudflare.com, mở trang tài khoản. Sao chép **Account ID** (ở cột bên phải trang Overview của tên miền, hoặc trên thanh địa chỉ: `dash.cloudflare.com/<Account ID>/...`).
2. Bấm biểu tượng người ở góc phải → **My Profile** → **API Tokens** → **Create Token**.
3. Chọn mẫu **Workers AI** → **Use template** → **Continue to summary** → **Create Token**. Sao chép token.
   **Đây là token mới, khác token của Cloudflare Tunnel.** Không dùng lại token tunnel.
4. Thêm vào `config.env`:
   ```
   CLOUDFLARE_ACCOUNT_ID=...Account ID...
   CLOUDFLARE_API_TOKEN=...token vừa tạo...
   ```

### Cách 3: Groq
Lấy khóa tại https://console.groq.com/keys rồi thêm `GROQ_API_KEY=gsk_...` vào `config.env`.

### Sau khi thêm khóa
1. Khởi động lại MotoPOS (chạy file dừng rồi file bật).
2. Vào **Nhập hàng → 🎤 Nhập bằng giọng nói**. Dòng chữ nhỏ dưới nút 🎤 cho biết đang dùng dịch vụ nào và dịch vụ dự phòng.

Thứ tự mặc định: Gemini → Cloudflare → Groq (cái nào có khóa thì dùng). Muốn đổi thứ tự, thêm dòng `AI_PROVIDER=cloudflare,gemini`.

**Bảo mật:** khóa chỉ nằm trong `config.env` trên máy chủ, không gửi ra trình duyệt, không có trong mã nguồn trên GitHub. **Không gửi khóa cho ai.** Nếu lộ, xóa khóa đó trên trang của dịch vụ và tạo khóa mới.

**Đổi model:** xem `config.env.example` (`AI_GEMINI_LLM_MODEL`, `AI_CLOUDFLARE_LLM_MODEL`...). Thêm dịch vụ khác: sửa `server/src/ai/providers.js`.
