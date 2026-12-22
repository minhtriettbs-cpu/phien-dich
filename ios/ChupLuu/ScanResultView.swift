import SwiftUI
import PhotosUI
import VisionKit

enum PageFilter: String, CaseIterable, Identifiable {
    case original, gray, bw

    var id: String { rawValue }

    var label: String {
        switch self {
        case .original: return "Gốc"
        case .gray: return "Xám"
        case .bw: return "Đen trắng"
        }
    }
}

/// Một trang đã quét. Ảnh gốc được giữ dạng JPEG nét cao (không giữ ảnh đã giải nén),
/// nên quét vài chục trang vẫn không làm đầy bộ nhớ. Chỉ ảnh xem trước là ảnh nhỏ.
struct ScanPage: Identifiable {
    /// Ảnh nhỏ cho lưới trang; màn hình sửa trang dùng largePreview() tạo khi cần.
    static let previewSide: CGFloat = 420

    let id = UUID()
    private(set) var data: Data
    private(set) var filter: PageFilter = .original
    private(set) var preview: UIImage

    init?(data: Data) {
        guard let small = ImageTools.downsample(data, maxSide: ScanPage.previewSide) else { return nil }
        self.data = data
        preview = small
    }

    mutating func apply(_ newFilter: PageFilter) {
        filter = newFilter
        refreshPreview()
    }

    mutating func rotate() {
        autoreleasepool {
            guard let image = UIImage(data: data),
                  let out = ImageTools.rotatedRight(image).jpegData(compressionQuality: Pipeline.pageQuality) else { return }
            data = out
        }
        refreshPreview()
    }

    /// Ảnh xem trước lớn hơn cho màn hình sửa trang.
    func largePreview() -> UIImage? {
        ImageTools.downsample(data, maxSide: 1600).map { ImageTools.filtered($0, filter) }
    }

    /// Ảnh đủ độ phân giải, đã đổi màu theo lựa chọn. Chỉ gọi khi cần (lưu, đọc chữ).
    func fullImage() -> UIImage? {
        guard let image = UIImage(data: data) else { return nil }
        return ImageTools.filtered(image, filter)
    }

    /// JPEG để ghi ra tệp: trang giữ màu gốc thì dùng thẳng bản đã nén, không nén lại lần nữa.
    func outputJPEG() -> Data? {
        if filter == .original { return data }
        return fullImage()?.jpegData(compressionQuality: Pipeline.pageQuality)
    }

    private mutating func refreshPreview() {
        if let small = ImageTools.downsample(data, maxSide: ScanPage.previewSide) {
            preview = ImageTools.filtered(small, filter)
        }
    }
}

final class ScanSession: ObservableObject, Identifiable {
    let id = UUID()
    @Published var pages: [ScanPage]
    @Published var name: String

    init(pages datas: [Data]) {
        pages = datas.compactMap { ScanPage(data: $0) }
        name = "Tài liệu " + Fmt.docName.string(from: Date())
    }

    func add(_ datas: [Data]) {
        pages.append(contentsOf: datas.compactMap { ScanPage(data: $0) })
    }

    func move(_ index: Int, by offset: Int) {
        let other = index + offset
        guard pages.indices.contains(index), pages.indices.contains(other) else { return }
        pages.swapAt(index, other)
    }
}

struct EditTarget: Identifiable { let id: UUID }
struct ShareItem: Identifiable { let id = UUID(); let urls: [URL] }
struct OCRResult: Identifiable { let id = UUID(); let text: String }

/// Màn hình sau khi quét: xem các trang, sắp xếp, thêm trang, lấy chữ và lưu PDF/JPG.
struct ScanResultView: View {
    @ObservedObject var session: ScanSession
    var onSaved: (String) -> Void

    @EnvironmentObject private var settings: AppSettings
    @EnvironmentObject private var recent: RecentStore
    @Environment(\.dismiss) private var dismiss

    @State private var format: ScanFormat = .pdf
    @State private var showScanner = false
    @State private var scanned: [Data] = []
    @State private var libraryItems: [PhotosPickerItem] = []
    @State private var editing: EditTarget?
    @State private var busyText: String?
    @State private var ocr: OCRResult?
    @State private var share: ShareItem?
    @State private var confirmDiscard = false
    @State private var errorText: String?

    private let columns = [GridItem(.adaptive(minimum: 100), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    TextField("Tên tài liệu", text: $session.name)
                        .font(.headline)
                        .padding(12)
                        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))

                    Picker("Lưu dạng", selection: $format) {
                        ForEach(ScanFormat.allCases) { f in
                            Text(f.label).tag(f)
                        }
                    }
                    .pickerStyle(.segmented)

                    LazyVGrid(columns: columns, spacing: 12) {
                        ForEach(Array(session.pages.enumerated()), id: \.element.id) { index, page in
                            pageCell(page, index: index)
                        }
                    }

                    HStack(spacing: 10) {
                        Button { addByScanner() } label: {
                            Label("Quét thêm", systemImage: "doc.viewfinder")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)

                        PhotosPicker(selection: $libraryItems, maxSelectionCount: 20, matching: .images) {
                            Label("Từ thư viện", systemImage: "photo.on.rectangle")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                    }
                    .tint(Color.primary)

                    Button { runOCR() } label: {
                        Label("Lấy chữ trong tài liệu", systemImage: "text.viewfinder")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .tint(Color.primary)
                    .disabled(session.pages.isEmpty)

                    Text("Bấm vào một trang để xoay, đổi màu hoặc xoá. Giữ lâu để đổi thứ tự.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .padding(16)
            }
            .background(Color(.systemGroupedBackground).ignoresSafeArea())
            .safeAreaInset(edge: .bottom) { saveBar }
            .navigationTitle("\(session.pages.count) trang")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    BackButton {
                        if session.pages.isEmpty { dismiss() } else { confirmDiscard = true }
                    }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { shareNow() } label: {
                        Image(systemName: "square.and.arrow.up")
                    }
                    .disabled(session.pages.isEmpty || busyText != nil)
                    .accessibilityLabel("Chia sẻ")
                }
            }
        }
        .overlay {
            if let busyText { BusyOverlay(text: busyText) }
        }
        .onAppear { format = settings.scanFormat }
        .confirmationDialog("Bỏ tài liệu này?", isPresented: $confirmDiscard, titleVisibility: .visible) {
            Button("Bỏ, không lưu", role: .destructive) { dismiss() }
            Button("Tiếp tục sửa", role: .cancel) {}
        } message: {
            Text("Các trang vừa quét sẽ không được lưu.")
        }
        .alert("Chưa xong", isPresented: errorBinding) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorText ?? "")
        }
        .sheet(item: $editing) { target in
            PageEditor(session: session, pageID: target.id)
        }
        .sheet(item: $ocr) { result in
            TextResultView(text: result.text, onSave: { text in await saveText(text) })
        }
        .sheet(item: $share) { item in
            ActivityView(items: item.urls)
                .presentationDetents([.medium, .large])
        }
        .fullScreenCover(isPresented: $showScanner, onDismiss: { scannerDismissed() }) {
            DocScanner(onFinish: { pages in
                scanned = pages
                showScanner = false
            }, onCancel: {
                showScanner = false
            }, onError: { error in
                showScanner = false
                errorText = "Máy quét gặp lỗi: " + error.localizedDescription
            })
            .ignoresSafeArea()
        }
        .onChange(of: libraryItems) { items in
            guard !items.isEmpty else { return }
            libraryItems = []
            Task { await addFromLibrary(items) }
        }
    }

    // MARK: - Giao diện

    private var saveBar: some View {
        VStack(spacing: 6) {
            HStack(spacing: 10) {
                Button { shareNow() } label: {
                    Label("Chia sẻ", systemImage: "square.and.arrow.up")
                        .font(.headline)
                        .padding(.vertical, 6)
                        .padding(.horizontal, 4)
                }
                .buttonStyle(.bordered)
                .tint(Color.primary)
                .disabled(session.pages.isEmpty || busyText != nil)

                Button { save() } label: {
                    Text(format == .pdf ? "Lưu PDF" : "Lưu ảnh JPG")
                        .font(.headline)
                        .foregroundStyle(Color.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.brand)
                .disabled(session.pages.isEmpty || busyText != nil)
            }

            Text("Lưu vào: " + settings.placeText)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 6)
        .background(.bar)
    }

    private func pageCell(_ page: ScanPage, index: Int) -> some View {
        Button { editing = EditTarget(id: page.id) } label: {
            ZStack(alignment: .bottomLeading) {
                Image(uiImage: page.preview)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: .infinity)
                    .frame(height: 140)
                    .background(Color(.secondarySystemGroupedBackground))
                Text("\(index + 1)")
                    .font(.caption.bold())
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(Color.black.opacity(0.75), in: Capsule())
                    .padding(6)
            }
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(.separator)))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Trang \(index + 1)")
        .contextMenu {
            Button { session.move(index, by: -1) } label: {
                Label("Chuyển lên trước", systemImage: "arrow.left")
            }
            .disabled(index == 0)
            Button { session.move(index, by: 1) } label: {
                Label("Chuyển ra sau", systemImage: "arrow.right")
            }
            .disabled(index == session.pages.count - 1)
            Button { rotatePage(page.id) } label: {
                Label("Xoay", systemImage: "rotate.right")
            }
            Button(role: .destructive) { deletePage(page.id) } label: {
                Label("Xoá trang", systemImage: "trash")
            }
        }
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorText != nil }, set: { if !$0 { errorText = nil } })
    }

    private var docBase: String {
        let cleaned = FileNames.clean(session.name)
        return cleaned.isEmpty ? "Tài liệu " + Fmt.docName.string(from: Date()) : cleaned
    }

    // MARK: - Thao tác

    private func rotatePage(_ id: UUID) {
        if let i = session.pages.firstIndex(where: { $0.id == id }) { session.pages[i].rotate() }
    }

    private func deletePage(_ id: UUID) {
        session.pages.removeAll { $0.id == id }
    }

    private func addByScanner() {
        guard VNDocumentCameraViewController.isSupported else {
            errorText = "Máy này không hỗ trợ quét giấy tờ."
            return
        }
        showScanner = true
    }

    private func scannerDismissed() {
        let pages = scanned
        scanned = []
        guard !pages.isEmpty else { return }
        session.add(pages)
    }

    @MainActor
    private func addFromLibrary(_ items: [PhotosPickerItem]) async {
        busyText = "Đang tìm mép giấy…"
        var datas: [Data] = []
        for item in items {
            if let data = try? await item.loadTransferable(type: Data.self) { datas.append(data) }
        }
        let pages = await Pipeline.pagesFromLibrary(datas)
        session.add(pages)
        busyText = nil
        if pages.isEmpty { errorText = "Không đọc được ảnh đã chọn." }
    }

    private func save() {
        let prefs = settings
        let store = recent
        let pages = session.pages
        guard !pages.isEmpty else { return }
        let base = docBase
        let fmt = format
        let target = prefs.target
        busyText = fmt == .pdf ? "Đang tạo PDF…" : "Đang lưu ảnh…"
        Task { @MainActor in
            let outs = await Pipeline.saveDocument(pages, base: base, format: fmt, target: target)
            busyText = nil
            var firstError: String?
            for out in outs {
                if let error = Library.record(out, kind: fmt.rawValue, settings: prefs, recent: store) {
                    firstError = firstError ?? error
                }
            }
            if let firstError {
                errorText = firstError
                return
            }
            prefs.scanFormat = fmt
            onSaved(fmt == .pdf
                    ? "Đã lưu PDF \(pages.count) trang vào " + prefs.placeText
                    : "Đã lưu \(outs.count) ảnh vào " + prefs.placeText)
            dismiss()
        }
    }

    private func shareNow() {
        let pages = session.pages
        let base = docBase
        let fmt = format
        busyText = "Đang chuẩn bị tệp…"
        Task { @MainActor in
            let urls = await Pipeline.shareFiles(pages, base: base, format: fmt)
            busyText = nil
            if urls.isEmpty {
                errorText = "Không tạo được tệp để gửi."
            } else {
                share = ShareItem(urls: urls)
            }
        }
    }

    private func runOCR() {
        let pages = session.pages
        busyText = "Đang đọc chữ…"
        Task { @MainActor in
            let text = await Pipeline.recognize(pages)
            busyText = nil
            ocr = OCRResult(text: text)
        }
    }

    @MainActor
    private func saveText(_ text: String) async -> String {
        let prefs = settings
        let store = recent
        let out = await Pipeline.saveText(text, name: docBase + ".txt", target: prefs.target)
        if let error = Library.record(out, kind: "txt", settings: prefs, recent: store) { return error }
        return "Đã lưu tệp chữ vào " + prefs.placeText
    }
}

/// Sửa một trang: đổi màu, xoay, xoá.
struct PageEditor: View {
    @ObservedObject var session: ScanSession
    let pageID: UUID
    @Environment(\.dismiss) private var dismiss

    private var index: Int? { session.pages.firstIndex { $0.id == pageID } }

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                if let i = index {
                    Image(uiImage: session.pages[i].largePreview() ?? session.pages[i].preview)
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)

                    Picker("Màu", selection: filterBinding) {
                        ForEach(PageFilter.allCases) { f in
                            Text(f.label).tag(f)
                        }
                    }
                    .pickerStyle(.segmented)

                    HStack {
                        Button { rotate() } label: {
                            Label("Xoay", systemImage: "rotate.right")
                        }
                        .buttonStyle(.bordered)
                        Spacer()
                        Button(role: .destructive) { remove() } label: {
                            Label("Xoá trang", systemImage: "trash")
                        }
                        .buttonStyle(.bordered)
                    }
                } else {
                    Spacer()
                }
            }
            .padding()
            .navigationTitle(index.map { "Trang \($0 + 1)" } ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    BackButton { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xong") { dismiss() }
                }
            }
        }
    }

    private var filterBinding: Binding<PageFilter> {
        Binding(
            get: { index.map { session.pages[$0].filter } ?? .original },
            set: { newValue in
                if let i = index { session.pages[i].apply(newValue) }
            }
        )
    }

    private func rotate() {
        if let i = index { session.pages[i].rotate() }
    }

    private func remove() {
        session.pages.removeAll { $0.id == pageID }
        dismiss()
    }
}

/// Chữ đọc được từ tài liệu: sửa, chép, gửi hoặc lưu thành tệp .txt.
struct TextResultView: View {
    @State var text: String
    var onSave: (String) async -> String

    @Environment(\.dismiss) private var dismiss
    @State private var status: String?
    @State private var saving = false

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 0) {
                if text.isEmpty {
                    Text("Không tìm thấy chữ nào. Hãy quét lại cho rõ và đủ sáng.")
                        .foregroundStyle(.secondary)
                        .padding()
                }
                TextEditor(text: $text)
                    .font(.body)
                    .padding(.horizontal, 12)
                if let status {
                    Text(status)
                        .font(.footnote.weight(.semibold))
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                }
            }
            .navigationTitle("Chữ trong tài liệu")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    BackButton { dismiss() }
                }
                ToolbarItemGroup(placement: .bottomBar) {
                    Button {
                        UIPasteboard.general.string = text
                        status = "Đã chép. Có thể dán vào Zalo, Word, Ghi chú…"
                    } label: {
                        Label("Chép", systemImage: "doc.on.doc").labelStyle(.titleAndIcon)
                    }
                    .disabled(text.isEmpty)
                    Spacer()
                    ShareLink(item: text) {
                        Label("Gửi", systemImage: "square.and.arrow.up").labelStyle(.titleAndIcon)
                    }
                    .disabled(text.isEmpty)
                    Spacer()
                    Button {
                        saving = true
                        Task { @MainActor in
                            status = await onSave(text)
                            saving = false
                        }
                    } label: {
                        Label("Lưu .txt", systemImage: "square.and.arrow.down").labelStyle(.titleAndIcon)
                    }
                    .disabled(saving || text.isEmpty)
                }
            }
        }
    }
}

/// Bảng chia sẻ của iOS (Zalo, Mail, AirDrop, Lưu vào Tệp…).
struct ActivityView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
