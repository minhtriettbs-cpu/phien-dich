import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @EnvironmentObject private var settings: AppSettings
    @EnvironmentObject private var recent: RecentStore
    @Environment(\.dismiss) private var dismiss

    @State private var picking = false
    @State private var errorText: String?
    @State private var confirmClear = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Thư mục", value: settings.placeText)
                    Button(settings.hasFolder ? "Đổi thư mục…" : "Chọn thư mục…") { picking = true }
                    if settings.hasFolder {
                        Button("Thôi, lưu trong máy", role: .destructive) { settings.clearFolder() }
                    }
                    Toggle("Mỗi ngày một thư mục con", isOn: $settings.daily)
                } header: {
                    Text("Nơi lưu")
                } footer: {
                    Text("Google Drive: cài app Google Drive và đăng nhập, rồi chọn thư mục trong mục Drive. Máy Mac: chọn một thư mục trong iCloud Drive. Máy Windows: chọn thư mục Google Drive, hoặc thư mục chia sẻ của máy tính (ứng dụng Tệp › Kết nối máy chủ).")
                }

                Section("Ảnh chụp") {
                    Picker("Chất lượng", selection: $settings.quality) {
                        ForEach(PhotoQuality.allCases) { q in
                            Text(q.label).tag(q)
                        }
                    }
                    Toggle("Chụp liên tục", isOn: $settings.burst)
                    Toggle("Thêm vào ứng dụng Ảnh", isOn: $settings.alsoPhotos)
                    VStack(alignment: .leading, spacing: 6) {
                        TextField("Tiền tố tên tệp, vd: CanHo-B12", text: $settings.prefix)
                            .autocorrectionDisabled()
                        Text("Ví dụ: " + settings.exampleBase() + ".jpg")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Giấy tờ quét") {
                    Picker("Lưu dạng", selection: $settings.scanFormat) {
                        ForEach(ScanFormat.allCases) { f in
                            Text(f.label).tag(f)
                        }
                    }
                }

                Section {
                    Button("Xoá danh sách Vừa lưu", role: .destructive) { confirmClear = true }
                        .disabled(recent.items.isEmpty)
                } footer: {
                    Text("Chỉ xoá danh sách trong app. Tệp đã lưu trong thư mục vẫn còn nguyên.")
                }
            }
            .navigationTitle("Cài đặt")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    BackButton { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Xong") { dismiss() }
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.folder]) { result in
                switch result {
                case .success(let url):
                    do {
                        try settings.setFolder(url)
                    } catch {
                        errorText = "Không giữ được quyền vào thư mục này (\(error.localizedDescription)). Hãy thử thư mục khác."
                    }
                case .failure(let error):
                    errorText = error.localizedDescription
                }
            }
            .alert("Không chọn được thư mục", isPresented: errorBinding) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorText ?? "")
            }
            .confirmationDialog("Xoá danh sách Vừa lưu?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Xoá danh sách", role: .destructive) { recent.clear() }
            }
        }
    }

    private var errorBinding: Binding<Bool> {
        Binding(get: { errorText != nil }, set: { if !$0 { errorText = nil } })
    }
}
