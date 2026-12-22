# BeeScanner: app iPhone

Mỗi lần chụp, ảnh được ghi ngay vào một thư mục bạn chọn: Google Drive, iCloud Drive hoặc thư mục chia sẻ trên máy tính. App có thêm máy quét giấy tờ: tự tìm mép giấy, tự chụp, nắn thẳng, lưu nhiều trang thành một tệp PDF và lấy chữ ra khỏi tài liệu.

## App làm được gì

- **Chụp ảnh**: chụp xong là ảnh được lưu ngay, tên theo ngày giờ (`IMG_20261216_093012.jpg`, có thể thêm tiền tố như `CanHo-B12_`). Có chế độ chụp liên tục.
- **Quét giấy tờ**: dùng máy quét có sẵn của iOS. Máy tự tìm mép giấy khi đang ngắm, tự chụp, quét được nhiều trang liền nhau và chọn màu (màu, xám, đen trắng).
  - Sau khi quét, bạn có thể đổi thứ tự trang, xoay, xoá, quét thêm hoặc lấy thêm trang từ thư viện ảnh.
  - Tài liệu được lưu thành **một tệp PDF** hoặc thành các ảnh JPG.
- **Quét từ ảnh có sẵn**: chọn ảnh chụp giấy tờ trong thư viện, app tự cắt và nắn thẳng tờ giấy.
- **Lấy chữ**: đọc chữ ngay trên máy, không cần mạng. Chữ đọc được có thể chép, gửi qua Zalo hay Mail, hoặc lưu thành tệp `.txt`.
- **Chia sẻ**: nút Chia sẻ ở tài liệu vừa quét và ở từng mục "Vừa lưu" mở bảng chia sẻ của iPhone để gửi qua Zalo, Mail, Messenger, AirDrop hoặc lưu vào Tệp.
- **Mỗi ngày một thư mục con** (`2026-12-16`) để dễ tìm.
- Có thể thêm ảnh vào ứng dụng Ảnh (tuỳ chọn).

## Ảnh về máy tính bằng cách nào

Trong app, vào **bánh răng › Chọn thư mục**, rồi chọn một trong ba cách sau:

| Máy tính | Nên chọn thư mục ở đâu | Trên máy tính |
|---|---|---|
| Mac | iCloud Drive | Thư mục tự xuất hiện trong Finder › iCloud Drive |
| Windows | Google Drive (cần cài app Google Drive trên iPhone) | Cài "Google Drive for desktop", thư mục tự đồng bộ về |
| Windows (cùng mạng Wi‑Fi) | Ứng dụng Tệp › ⋯ › Kết nối máy chủ › `smb://<tên-máy>` | Ảnh ghi thẳng vào thư mục chia sẻ |

Nếu Google Drive không cho ghi vào thư mục đã chọn, app sẽ báo lỗi ngay trong mục "Vừa lưu". Khi đó hãy dùng iCloud Drive: trên Windows, cài "iCloud cho Windows" để thư mục tự đồng bộ về.

---

## Cài lên iPhone

Apple chỉ cho cài app tự dựng bằng một trong hai cách dưới đây. Với tài khoản Apple miễn phí, app chạy được **7 ngày**, hết hạn thì cài lại (dữ liệu vẫn còn). Gói Apple Developer (99 USD/năm) cho dùng 1 năm.

### Cách A: có máy Mac

1. Cài **Xcode** từ App Store (bản 15 trở lên).
2. Mở tệp `ios/ChupLuu.xcodeproj`.
3. Bấm vào dự án **ChupLuu** › tab **Signing & Capabilities**.
   - Ở mục **Team**, chọn Apple ID của bạn (bấm "Add Account…" nếu chưa có).
   - Nếu Xcode báo trùng **Bundle Identifier**, đổi `vn.chupluu.app.k7m2` thành tên khác, ví dụ `vn.chupluu.<tên bạn>`.
4. Cắm iPhone vào Mac, mở khoá, bấm **Tin cậy**.
5. Trên iPhone, bật **Cài đặt › Quyền riêng tư & Bảo mật › Chế độ nhà phát triển**. Máy sẽ khởi động lại.
6. Trong Xcode, chọn iPhone của bạn ở thanh trên cùng rồi bấm nút ▶ (Run).
7. Lần đầu mở app, iPhone báo "nhà phát triển không tin cậy". Vào **Cài đặt › Cài đặt chung › Quản lý VPN & Thiết bị**, chọn Apple ID của bạn và bấm **Tin cậy**.

### Cách B: máy Windows (dùng Sideloadly)

1. Cài **iTunes** bản tải từ apple.com (không dùng bản Microsoft Store). Nếu Sideloadly báo thiếu iCloud, cài thêm **iCloud cho Windows**, cũng lấy từ apple.com.
2. Tải và cài **Sideloadly** từ sideloadly.io.
3. Tải tệp `ChupLuu-unsigned.ipa` ở trang Releases: https://github.com/minhtriettbs-cpu/phien-dich/releases/tag/chup-luu-ios. Mỗi khi có mã mới trên nhánh `chup-luu-iphone`, GitHub tự dựng lại tệp này.
4. Cắm iPhone vào máy bằng cáp, mở khoá iPhone và bấm **Tin cậy**.
5. Mở Sideloadly, kéo tệp `.ipa` vào, nhập Apple ID rồi bấm **Start**. Khi được hỏi, nhập mật khẩu và mã xác minh. Nếu ngại nhập Apple ID chính vào phần mềm bên thứ ba, bạn có thể tạo một Apple ID phụ chỉ để làm việc này.
6. Trên iPhone, bật **Cài đặt › Quyền riêng tư & Bảo mật › Chế độ nhà phát triển** (máy sẽ khởi động lại). Sau đó vào **Cài đặt › Cài đặt chung › Quản lý VPN & Thiết bị**, chọn Apple ID của bạn và bấm **Tin cậy**.

Sau 7 ngày app hết hạn và không mở được nữa. Khi đó, mở Sideloadly và cài lại tệp `.ipa` như bước 5. Ảnh và cài đặt trong app vẫn còn nguyên.

---

## Cấu trúc mã

| Tệp | Nội dung |
|---|---|
| `ChupLuuApp.swift` | Điểm khởi động app |
| `ContentView.swift` | Màn hình chính: nút Chụp ảnh và Quét giấy tờ, danh sách Vừa lưu |
| `ScanResultView.swift` | Màn hình sau khi quét: các trang, sửa trang, lấy chữ, lưu PDF/JPG |
| `SettingsView.swift` | Chọn thư mục lưu, chất lượng ảnh, tiền tố tên tệp |
| `Pickers.swift` | Camera và máy quét giấy tờ của iOS |
| `Pipeline.swift` | Các bước nặng chạy ở nền: thu nhỏ, tạo PDF, ghi tệp, đọc chữ |
| `ImageTools.swift` | Xử lý ảnh: thu nhỏ, xoay, lọc màu, tự cắt giấy, PDF, nhận dạng chữ |
| `Storage.swift` | Giữ quyền vào thư mục đã chọn và ghi tệp |
| `AppSettings.swift`, `RecentStore.swift`, `Theme.swift` | Cài đặt, danh sách Vừa lưu, kiểu giao diện |

Yêu cầu iOS 16 trở lên. Mọi thứ chạy trên máy: app không gửi ảnh đi đâu ngoài thư mục bạn chọn.
