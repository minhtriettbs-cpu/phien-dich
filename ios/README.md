# Chụp & Lưu: app iPhone

Mỗi lần chụp, ảnh được ghi ngay vào một thư mục bạn chọn: Google Drive, iCloud Drive hoặc thư mục chia sẻ trên máy tính. App có thêm máy quét giấy tờ: tự tìm mép giấy, tự chụp, nắn thẳng, lưu nhiều trang thành một tệp PDF và lấy chữ ra khỏi tài liệu.

## App làm được gì

- **Chụp ảnh**: chụp xong là ảnh được lưu ngay, tên theo ngày giờ (`IMG_20261216_093012.jpg`, có thể thêm tiền tố như `CanHo-B12_`). Có chế độ chụp liên tục.
- **Quét giấy tờ**: dùng máy quét có sẵn của iOS. Máy tự tìm mép giấy khi đang ngắm, tự chụp, quét được nhiều trang liền nhau và chọn màu (màu, xám, đen trắng).
  - Sau khi quét, bạn có thể đổi thứ tự trang, xoay, xoá, quét thêm hoặc lấy thêm trang từ thư viện ảnh.
  - Tài liệu được lưu thành **một tệp PDF** hoặc thành các ảnh JPG.
- **Quét từ ảnh có sẵn**: chọn ảnh chụp giấy tờ trong thư viện, app tự cắt và nắn thẳng tờ giấy.
- **Lấy chữ**: đọc chữ ngay trên máy, không cần mạng. Chữ đọc được có thể chép, gửi qua Zalo hay Mail, hoặc lưu thành tệp `.txt`.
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

### Cách B: chỉ có máy Windows

1. Đưa thư mục dự án lên một kho GitHub. Mục **Actions** sẽ tự dựng app trên máy Mac của GitHub (miễn phí cho kho công khai và có hạn mức cho kho riêng).
2. Khi chạy xong, tải tệp `ChupLuu-ipa` trong mục Artifacts, giải nén để lấy `ChupLuu-unsigned.ipa`.
3. Cài **iTunes** (bản tải từ trang Apple, không lấy bản Microsoft Store) và **Sideloadly** trên Windows.
4. Cắm iPhone vào máy, mở Sideloadly, kéo tệp `.ipa` vào, nhập Apple ID rồi bấm **Start**.
5. Bật Chế độ nhà phát triển và bấm Tin cậy trên iPhone như bước 5 và 7 của Cách A.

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
