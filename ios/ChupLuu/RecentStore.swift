import SwiftUI
import UIKit

struct RecentItem: Codable, Identifiable {
    var id = UUID()
    var name: String
    var kind: String          // photo, pdf, jpg, txt
    var date: Date
    var place: String
    var thumb: String?
    var error: String?
    var relPath: String? = nil
    var rootBookmark: Data? = nil

    var ok: Bool { error == nil }
    var canShare: Bool { ok && relPath != nil }
}

final class RecentStore: ObservableObject {
    @Published private(set) var items: [RecentItem] = []

    private let key = "recent.v1"
    private let thumbDir: URL

    init() {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        thumbDir = caches.appendingPathComponent("thumbs", isDirectory: true)
        try? FileManager.default.createDirectory(at: thumbDir, withIntermediateDirectories: true)
        if let data = UserDefaults.standard.data(forKey: key),
           let list = try? JSONDecoder().decode([RecentItem].self, from: data) {
            items = list
        }
    }

    var todayCount: Int {
        items.filter { $0.ok && Calendar.current.isDateInToday($0.date) }.count
    }

    func add(_ item: RecentItem) {
        items.insert(item, at: 0)
        while items.count > 60 {
            let dropped = items.removeLast()
            if let t = dropped.thumb, !items.contains(where: { $0.thumb == t }) {
                try? FileManager.default.removeItem(at: thumbDir.appendingPathComponent(t))
            }
        }
        persist()
    }

    func clear() {
        for item in items { if let t = item.thumb { try? FileManager.default.removeItem(at: thumbDir.appendingPathComponent(t)) } }
        items = []
        persist()
    }

    /// Lưu ảnh nhỏ để hiện trong danh sách. Gọi được từ luồng nền.
    func storeThumb(_ image: UIImage) -> String? {
        let name = UUID().uuidString + ".jpg"
        guard let data = ImageTools.thumbnail(image).jpegData(compressionQuality: 0.7) else { return nil }
        do {
            try data.write(to: thumbDir.appendingPathComponent(name))
            return name
        } catch {
            return nil
        }
    }

    func thumbImage(_ name: String?) -> UIImage? {
        guard let name else { return nil }
        return UIImage(contentsOfFile: thumbDir.appendingPathComponent(name).path)
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(items) {
            UserDefaults.standard.set(data, forKey: key)
        }
    }
}
