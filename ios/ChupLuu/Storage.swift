import Foundation
import UIKit

enum SaveError: LocalizedError {
    case cannotWrite(String)

    var errorDescription: String? {
        switch self {
        case .cannotWrite(let message): return message
        }
    }
}

/// Giữ quyền vào thư mục người dùng chọn (Google Drive, iCloud Drive, máy chủ…) qua bookmark.
enum FolderAccess {
    static func makeBookmark(for url: URL) throws -> Data {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        return try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
    }

    static func resolve(_ data: Data) throws -> (url: URL, refreshed: Data?) {
        var stale = false
        let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
        var refreshed: Data?
        if stale { refreshed = try? makeBookmark(for: url) }
        return (url, refreshed)
    }

    /// Thư mục riêng của app, hiện trong ứng dụng Tệp › Trên iPhone › Chụp & Lưu.
    static var localRoot: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }

    static func isWritable(_ url: URL) -> Bool {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        return FileManager.default.isWritableFile(atPath: url.path)
    }
}

struct SaveResult {
    let url: URL
    let place: String
    let refreshedBookmark: Data?
}

enum Saver {
    /// Ghi tệp vào thư mục đã chọn (thêm thư mục con theo ngày nếu bật). Chạy được trên luồng nền.
    static func save(_ data: Data, name: String, target: SaveTarget, date: Date = Date()) throws -> SaveResult {
        var root = FolderAccess.localRoot
        var refreshed: Data?
        var place = "Trong máy"
        if let bookmark = target.bookmark {
            do {
                let resolved = try FolderAccess.resolve(bookmark)
                root = resolved.url
                refreshed = resolved.refreshed
                place = target.folderName
            } catch {
                throw SaveError.cannotWrite("Không mở được thư mục lưu. Hãy chọn lại thư mục trong Cài đặt.")
            }
        }
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }

        var dir = root
        if target.daily {
            let day = Fmt.day.string(from: date)
            dir = root.appendingPathComponent(day, isDirectory: true)
            place += " › " + day
        }
        try makeDirectory(dir)
        let url = uniqueURL(in: dir, name: name)
        try write(data, to: url)
        return SaveResult(url: url, place: place, refreshedBookmark: refreshed)
    }

    static func uniqueURL(in dir: URL, name: String) -> URL {
        let ext = (name as NSString).pathExtension
        let stem = (name as NSString).deletingPathExtension
        var url = dir.appendingPathComponent(name)
        var n = 1
        while FileManager.default.fileExists(atPath: url.path) && n < 1000 {
            url = dir.appendingPathComponent(ext.isEmpty ? "\(stem) (\(n))" : "\(stem) (\(n)).\(ext)")
            n += 1
        }
        return url
    }

    static func makeDirectory(_ dir: URL) throws {
        var isDir: ObjCBool = false
        if FileManager.default.fileExists(atPath: dir.path, isDirectory: &isDir), isDir.boolValue { return }
        var coordError: NSError?
        var writeError: Error?
        NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: dir, options: [], error: &coordError) { url in
            do { try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true) } catch { writeError = error }
        }
        if let e = (coordError as Error?) ?? writeError {
            throw SaveError.cannotWrite("Không tạo được thư mục con: \(e.localizedDescription)")
        }
    }

    static func write(_ data: Data, to url: URL) throws {
        var coordError: NSError?
        var writeError: Error?
        NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: .forReplacing, error: &coordError) { target in
            do { try data.write(to: target) } catch { writeError = error }
        }
        if let e = (coordError as Error?) ?? writeError {
            throw SaveError.cannotWrite("Không ghi được tệp (\(e.localizedDescription)). Hãy chọn lại thư mục lưu trong Cài đặt.")
        }
    }

    /// Bản sao tạm để gửi qua bảng chia sẻ (Zalo, Mail, AirDrop…).
    static func tempCopy(_ data: Data, name: String) -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: url)
        do { try data.write(to: url); return url } catch { return nil }
    }
}

/// Ghi kết quả lưu vào danh sách "Vừa lưu"; trả về thông báo lỗi nếu có.
enum Library {
    @MainActor
    static func record(_ result: Result<SaveResult, Error>, fallbackName: String, kind: String, thumb: String?,
                       settings: AppSettings, recent: RecentStore) -> String? {
        switch result {
        case .success(let saved):
            if let fresh = saved.refreshedBookmark { settings.refreshBookmark(fresh) }
            recent.add(RecentItem(name: saved.url.lastPathComponent, kind: kind, date: Date(), place: saved.place, thumb: thumb, error: nil))
            return nil
        case .failure(let error):
            let message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            recent.add(RecentItem(name: fallbackName, kind: kind, date: Date(), place: settings.placeText, thumb: thumb, error: message))
            return message
        }
    }
}
