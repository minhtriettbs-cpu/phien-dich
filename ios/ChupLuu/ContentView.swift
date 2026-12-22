import SwiftUI
import PhotosUI
import VisionKit

struct ContentView: View {
    @EnvironmentObject private var settings: AppSettings
    @EnvironmentObject private var recent: RecentStore

    @State private var showCamera = false
    @State private var reopenCamera = false
    @State private var showScanner = false
    @State private var scannedPages: [UIImage] = []
    @State private var session: ScanSession?
    @State private var showSettings = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var scanItems: [PhotosPickerItem] = []
    @State private var busyText: String?
    @State private var toast: Toast?
    @State private var shareItem: ShareItem?

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                band
                VStack(alignment: .leading, spacing: 24) {
                    if !settings.hasFolder { folderHint }
                    recentSection
                    helpSection
                    Text("Người tạo app: bé Bee và cộng sự Triết Ngô")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .center)
                        .padding(.top, 8)
                }
                .padding(.horizontal, 16)
                .padding(.top, 20)
                .padding(.bottom, 40)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.systemGroupedBackground))
            }
        }
        .background(alignment: .top) {
            Color.brand.frame(height: 360).ignoresSafeArea(edges: .top)
        }
        .background(Color(.systemGroupedBackground).ignoresSafeArea())
        .overlay {
            if let busyText { BusyOverlay(text: busyText) }
        }
        .overlay(alignment: .bottom) {
            if let toast {
                ToastView(toast: toast)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.2), value: toast)
        .fullScreenCover(isPresented: $showCamera, onDismiss: { cameraDismissed() }) {
            CameraPicker(onImage: { image in
                reopenCamera = settings.burst
                showCamera = false
                savePhoto(image)
            }, onCancel: {
                reopenCamera = false
                showCamera = false
            })
            .ignoresSafeArea()
        }
        .fullScreenCover(isPresented: $showScanner, onDismiss: { scannerDismissed() }) {
            DocScanner(onFinish: { pages in
                scannedPages = pages
                showScanner = false
            }, onCancel: {
                showScanner = false
            }, onError: { error in
                showScanner = false
                show("Máy quét gặp lỗi: " + error.localizedDescription, error: true)
            })
            .ignoresSafeArea()
        }
        .fullScreenCover(item: $session) { current in
            ScanResultView(session: current, onSaved: { message in show(message) })
                .environmentObject(settings)
                .environmentObject(recent)
        }
        .sheet(item: $shareItem) { item in
            ActivityView(items: item.urls)
                .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $showSettings) {
            SettingsView()
                .environmentObject(settings)
                .environmentObject(recent)
        }
        .onChange(of: photoItems) { items in
            guard !items.isEmpty else { return }
            photoItems = []
            Task { await importPhotos(items) }
        }
        .onChange(of: scanItems) { items in
            guard !items.isEmpty else { return }
            scanItems = []
            Task { await scanFromLibrary(items) }
        }
    }

    // MARK: - Phần đầu màu đỏ cam

    private var band: some View {
        VStack(spacing: 20) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("BeeScanner")
                        .font(.system(size: 32, weight: .black))
                    Text("Lưu vào: " + settings.placeText)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                }
                Spacer()
                Button { showSettings = true } label: {
                    Image(systemName: "gearshape.fill")
                        .font(.system(size: 20, weight: .semibold))
                        .frame(width: 44, height: 44)
                        .background(Color.black.opacity(0.12), in: Circle())
                }
                .accessibilityLabel("Cài đặt")
            }
            .foregroundStyle(Color.black)

            HStack(spacing: 28) {
                RoundAction(title: "Chụp ảnh", systemImage: "camera.fill", dark: true) { openCamera() }
                RoundAction(title: "Quét giấy tờ", systemImage: "doc.viewfinder", dark: false) { openScanner() }
            }
            .padding(.top, 4)

            HStack(spacing: 10) {
                PhotosPicker(selection: $photoItems, maxSelectionCount: 50, matching: .images) {
                    PillLabel(text: "Chọn ảnh có sẵn")
                }
                PhotosPicker(selection: $scanItems, maxSelectionCount: 20, matching: .images) {
                    PillLabel(text: "Quét từ ảnh có sẵn")
                }
            }

            Text(recent.todayCount == 0 ? "Hôm nay chưa lưu gì" : "Hôm nay đã lưu \(recent.todayCount) tệp")
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Color.black.opacity(0.7))
        }
        .padding(.horizontal, 20)
        .padding(.top, 8)
        .padding(.bottom, 26)
        .frame(maxWidth: .infinity)
        .background(Color.brand)
    }

    // MARK: - Các phần bên dưới

    private var folderHint: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Chưa chọn thư mục lưu", systemImage: "folder.badge.questionmark")
                .font(.headline)
            Text("Ảnh đang được lưu trong máy (ứng dụng Tệp › Trên iPhone › BeeScanner). Chọn một thư mục Google Drive hoặc iCloud Drive để ảnh tự về máy tính.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button { showSettings = true } label: {
                Text("Chọn thư mục").fontWeight(.semibold)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color.black)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
    }

    private var recentSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Vừa lưu").font(.title3.weight(.bold))
            let items = Array(recent.items.prefix(30))
            if items.isEmpty {
                Text("Chưa có gì. Bấm Chụp ảnh hoặc Quét giấy tờ để bắt đầu.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } else {
                VStack(spacing: 0) {
                    ForEach(items) { item in
                        RecentRow(item: item, thumb: recent.thumbImage(item.thumb),
                                  onShare: item.canShare ? { share(item) } : nil)
                        if item.id != items.last?.id { Divider() }
                    }
                }
                .padding(.horizontal, 12)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))
            }
        }
    }

    private var helpSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Dùng thế nào").font(.title3.weight(.bold))
            HelpLine(number: 1, text: "Bấm bánh răng › Chọn thư mục. Chọn một thư mục trong Google Drive, iCloud Drive hoặc thư mục chia sẻ của máy tính.")
            HelpLine(number: 2, text: "Bấm Chụp ảnh: chụp xong là ảnh được ghi ngay vào thư mục đó, tên theo ngày giờ chụp.")
            HelpLine(number: 3, text: "Bấm Quét giấy tờ: đưa camera vào tờ giấy, máy tự tìm mép, tự chụp và nắn thẳng. Quét xong lưu thành một tệp PDF.")
            HelpLine(number: 4, text: "Bấm nút Chia sẻ (hình ô vuông có mũi tên) ở tài liệu vừa quét hoặc ở từng mục Vừa lưu để gửi qua Zalo, Mail, Messenger, AirDrop…")
            HelpLine(number: 5, text: "Trên máy tính, cài Google Drive cho máy tính hoặc iCloud cho Windows: thư mục sẽ tự đồng bộ về.")
        }
    }

    // MARK: - Thao tác

    private func openCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            show("Máy này không có camera.", error: true)
            return
        }
        showCamera = true
    }

    private func openScanner() {
        guard VNDocumentCameraViewController.isSupported else {
            show("Máy này không hỗ trợ quét giấy tờ.", error: true)
            return
        }
        showScanner = true
    }

    private func cameraDismissed() {
        guard reopenCamera else { return }
        reopenCamera = false
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 300_000_000)
            showCamera = true
        }
    }

    private func scannerDismissed() {
        let pages = scannedPages
        scannedPages = []
        guard !pages.isEmpty else { return }
        busyText = "Đang chuẩn bị \(pages.count) trang…"
        Task { @MainActor in
            let ready = await Pipeline.prepare(pages)
            busyText = nil
            session = ScanSession(images: ready)
        }
    }

    private func savePhoto(_ image: UIImage) {
        let prefs = settings
        let store = recent
        let base = prefs.nextPhotoBase()
        let quality = prefs.quality
        let target = prefs.target
        let alsoPhotos = prefs.alsoPhotos
        Task { @MainActor in
            let out = await Pipeline.cameraPhoto(image, base: base, quality: quality, target: target, alsoPhotos: alsoPhotos)
            if let error = Library.record(out, kind: "photo", settings: prefs, recent: store) {
                show(error, error: true)
            } else {
                show("Đã lưu vào " + prefs.placeText)
            }
        }
    }

    @MainActor
    private func importPhotos(_ items: [PhotosPickerItem]) async {
        let prefs = settings
        let store = recent
        var saved = 0
        var firstError: String?
        for (i, item) in items.enumerated() {
            busyText = "Đang lưu ảnh \(i + 1)/\(items.count)…"
            guard let data = try? await item.loadTransferable(type: Data.self) else {
                firstError = firstError ?? "Không đọc được một ảnh trong thư viện."
                continue
            }
            let out = await Pipeline.importedPhoto(data, base: prefs.nextPhotoBase(), quality: prefs.quality, target: prefs.target)
            if let error = Library.record(out, kind: "photo", settings: prefs, recent: store) {
                firstError = firstError ?? error
            } else {
                saved += 1
            }
        }
        busyText = nil
        if let firstError {
            show(saved > 0 ? "Đã lưu \(saved)/\(items.count) ảnh. " + firstError : firstError, error: true)
        } else {
            show("Đã lưu \(saved) ảnh vào " + prefs.placeText)
        }
    }

    @MainActor
    private func scanFromLibrary(_ items: [PhotosPickerItem]) async {
        busyText = "Đang tìm mép giấy…"
        var datas: [Data] = []
        for item in items {
            if let data = try? await item.loadTransferable(type: Data.self) { datas.append(data) }
        }
        let pages = await Pipeline.pagesFromLibrary(datas)
        busyText = nil
        if pages.isEmpty {
            show("Không đọc được ảnh đã chọn.", error: true)
        } else {
            session = ScanSession(images: pages)
        }
    }

    /// Gửi lại một tệp đã lưu qua bảng chia sẻ của iOS.
    private func share(_ item: RecentItem) {
        guard let rel = item.relPath else { return }
        let root = item.rootBookmark
        busyText = "Đang chuẩn bị tệp…"
        Task { @MainActor in
            let result: Result<URL, Error> = await Task.detached {
                Result(catching: { try Saver.shareCopy(rootBookmark: root, relPath: rel) })
            }.value
            busyText = nil
            switch result {
            case .success(let url):
                shareItem = ShareItem(urls: [url])
            case .failure(let error):
                show((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, error: true)
            }
        }
    }

    private func show(_ text: String, error: Bool = false) {
        let next = Toast(text: text, isError: error)
        toast = next
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: error ? 5_000_000_000 : 2_500_000_000)
            if toast?.id == next.id { toast = nil }
        }
    }
}
