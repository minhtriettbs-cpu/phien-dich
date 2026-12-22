import Foundation
import SwiftUI

enum PhotoQuality: String, CaseIterable, Identifiable {
    case high, low, original

    var id: String { rawValue }

    var label: String {
        switch self {
        case .high: return "Cao (2560 px)"
        case .low: return "Nhẹ (1600 px)"
        case .original: return "Giữ nguyên"
        }
    }

    var maxSide: CGFloat? {
        switch self {
        case .high: return 2560
        case .low: return 1600
        case .original: return nil
        }
    }
}

enum ScanFormat: String, CaseIterable, Identifiable {
    case pdf, jpg

    var id: String { rawValue }
    var label: String { self == .pdf ? "Một tệp PDF" : "Ảnh JPG" }
}

/// Những gì cần để ghi một tệp, chụp lại trên luồng chính rồi đưa sang luồng nền.
struct SaveTarget {
    let bookmark: Data?
    let daily: Bool
    let folderName: String
}

enum Fmt {
    static let stamp = make("yyyyMMdd_HHmmss")
    static let day = make("yyyy-MM-dd")
    static let docName = make("yyyy-MM-dd HH.mm")
    static let time = make("HH:mm")

    private static func make(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = format
        return f
    }
}

enum FileNames {
    /// Bỏ các ký tự không dùng được trong tên tệp.
    static func clean(_ s: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.controlCharacters)
        var scalars = String.UnicodeScalarView()
        scalars.append(contentsOf: s.unicodeScalars.filter { !bad.contains($0) })
        let kept = String(scalars)
        return String(kept.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
    }
}

final class AppSettings: ObservableObject {
    private enum Keys {
        static let daily = "daily"
        static let prefix = "prefix"
        static let quality = "quality"
        static let alsoPhotos = "alsoPhotos"
        static let burst = "burst"
        static let scanFormat = "scanFormat"
        static let bookmark = "folderBookmark"
        static let folderName = "folderName"
    }

    @Published var daily: Bool { didSet { UserDefaults.standard.set(daily, forKey: Keys.daily) } }
    @Published var prefix: String { didSet { UserDefaults.standard.set(prefix, forKey: Keys.prefix) } }
    @Published var quality: PhotoQuality { didSet { UserDefaults.standard.set(quality.rawValue, forKey: Keys.quality) } }
    @Published var alsoPhotos: Bool { didSet { UserDefaults.standard.set(alsoPhotos, forKey: Keys.alsoPhotos) } }
    @Published var burst: Bool { didSet { UserDefaults.standard.set(burst, forKey: Keys.burst) } }
    @Published var scanFormat: ScanFormat { didSet { UserDefaults.standard.set(scanFormat.rawValue, forKey: Keys.scanFormat) } }
    @Published private(set) var folderName: String
    @Published private(set) var bookmark: Data?

    private var lastStamp = ""
    private var sequence = 0

    init() {
        let d = UserDefaults.standard
        d.register(defaults: [Keys.daily: true, Keys.alsoPhotos: false, Keys.burst: false])
        daily = d.bool(forKey: Keys.daily)
        prefix = d.string(forKey: Keys.prefix) ?? ""
        quality = PhotoQuality(rawValue: d.string(forKey: Keys.quality) ?? "") ?? .high
        alsoPhotos = d.bool(forKey: Keys.alsoPhotos)
        burst = d.bool(forKey: Keys.burst)
        scanFormat = ScanFormat(rawValue: d.string(forKey: Keys.scanFormat) ?? "") ?? .pdf
        folderName = d.string(forKey: Keys.folderName) ?? ""
        bookmark = d.data(forKey: Keys.bookmark)
    }

    var hasFolder: Bool { bookmark != nil }
    var placeText: String { hasFolder ? folderName : "Trong máy › BeeScanner" }
    var target: SaveTarget { SaveTarget(bookmark: bookmark, daily: daily, folderName: folderName) }

    func setFolder(_ url: URL) throws {
        let data = try FolderAccess.makeBookmark(for: url)
        bookmark = data
        folderName = url.lastPathComponent
        UserDefaults.standard.set(data, forKey: Keys.bookmark)
        UserDefaults.standard.set(folderName, forKey: Keys.folderName)
    }

    func refreshBookmark(_ data: Data) {
        bookmark = data
        UserDefaults.standard.set(data, forKey: Keys.bookmark)
    }

    func clearFolder() {
        bookmark = nil
        folderName = ""
        UserDefaults.standard.removeObject(forKey: Keys.bookmark)
        UserDefaults.standard.removeObject(forKey: Keys.folderName)
    }

    /// Tên ảnh kế tiếp, ví dụ "CanHo-B12_IMG_20261216_093012", thêm _1, _2 nếu chụp trong cùng một giây.
    func nextPhotoBase(date: Date = Date()) -> String {
        let s = Fmt.stamp.string(from: date)
        if s == lastStamp { sequence += 1 } else { lastStamp = s; sequence = 0 }
        return exampleBase(date: date) + (sequence > 0 ? "_\(sequence)" : "")
    }

    func exampleBase(date: Date = Date()) -> String {
        let p = FileNames.clean(prefix)
        return (p.isEmpty ? "" : p + "_") + "IMG_" + Fmt.stamp.string(from: date)
    }
}
