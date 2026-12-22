import UIKit

/// Kết quả lưu một tệp, kèm ảnh nhỏ để hiện trong danh sách "Vừa lưu".
struct SaveOutcome {
    let result: Result<SaveResult, Error>
    let name: String
    let thumb: UIImage?
}

struct OutFile {
    let name: String
    let data: Data
    let preview: UIImage?
}

/// Các bước nặng (thu nhỏ, tạo PDF, ghi tệp, đọc chữ). Hàm async không gắn với luồng chính nên chạy ở nền.
enum Pipeline {
    /// Cạnh dài tối đa của một trang giấy tờ: 3508 px là khổ A4 ở 300 dpi, đủ nét cho chữ nhỏ.
    static let pageMax: CGFloat = 3508
    /// Chất lượng JPEG của trang giấy tờ: cao để chữ không bị nhoè.
    static let pageQuality: CGFloat = 0.92

    static func cameraPhoto(_ image: UIImage, base: String, quality: PhotoQuality,
                            target: SaveTarget, alsoPhotos: Bool) async -> SaveOutcome {
        let name = base + ".jpg"
        let thumb = ImageTools.thumbnail(image)
        let q: CGFloat = quality == .original ? 0.92 : 0.85
        guard let data = ImageTools.jpeg(image, maxSide: quality.maxSide, quality: q) else {
            return SaveOutcome(result: .failure(SaveError.cannotWrite("Không đọc được ảnh vừa chụp.")), name: name, thumb: thumb)
        }
        let result = Result(catching: { try Saver.save(data, name: name, target: target) })
        if alsoPhotos { _ = await ImageTools.addToPhotos(data) }
        return SaveOutcome(result: result, name: name, thumb: thumb)
    }

    static func importedPhoto(_ data: Data, base: String, quality: PhotoQuality, target: SaveTarget) async -> SaveOutcome {
        let image = UIImage(data: data)
        let thumb = image.map { ImageTools.thumbnail($0) }
        var payload = data
        var ext = ImageTools.fileExtension(for: data)
        if let image, let maxSide = quality.maxSide, let jpeg = ImageTools.jpeg(image, maxSide: maxSide, quality: 0.85) {
            payload = jpeg
            ext = "jpg"
        }
        let name = base + "." + ext
        let bytes = payload
        let result = Result(catching: { try Saver.save(bytes, name: name, target: target) })
        return SaveOutcome(result: result, name: name, thumb: thumb)
    }

    /// Ảnh chọn từ thư viện: tìm tờ giấy, nắn thẳng, rồi nén JPEG chất lượng cao.
    static func pagesFromLibrary(_ datas: [Data]) async -> [Data] {
        var pages: [Data] = []
        for data in datas {
            autoreleasepool {
                guard let image = UIImage(data: data),
                      let out = ImageTools.jpeg(ImageTools.autoCrop(image), maxSide: pageMax, quality: pageQuality) else { return }
                pages.append(out)
            }
        }
        return pages
    }

    static func documentFiles(_ pages: [ScanPage], base: String, format: ScanFormat) -> [OutFile] {
        switch format {
        case .pdf:
            let pdf = ImageTools.pdf(pageCount: pages.count) { pages[$0].outputJPEG() }
            return [OutFile(name: base + ".pdf", data: pdf, preview: pages.first?.preview)]
        case .jpg:
            var files: [OutFile] = []
            for (i, page) in pages.enumerated() {
                guard let data = autoreleasepool(invoking: { page.outputJPEG() }) else { continue }
                let name = pages.count == 1 ? base + ".jpg" : base + "_\(i + 1).jpg"
                files.append(OutFile(name: name, data: data, preview: page.preview))
            }
            return files
        }
    }

    static func saveDocument(_ pages: [ScanPage], base: String, format: ScanFormat, target: SaveTarget) async -> [SaveOutcome] {
        let date = Date()
        return documentFiles(pages, base: base, format: format).map { file in
            SaveOutcome(result: Result(catching: { try Saver.save(file.data, name: file.name, target: target, date: date) }),
                        name: file.name,
                        thumb: file.preview.map { ImageTools.thumbnail($0) })
        }
    }

    static func shareFiles(_ pages: [ScanPage], base: String, format: ScanFormat) async -> [URL] {
        documentFiles(pages, base: base, format: format).compactMap { Saver.tempCopy($0.data, name: $0.name) }
    }

    static func recognize(_ pages: [ScanPage]) async -> String {
        var parts: [String] = []
        var found = false
        for (i, page) in pages.enumerated() {
            let raw: String = autoreleasepool {
                guard let image = page.fullImage() else { return "" }
                return (try? ImageTools.recognizeText(image)) ?? ""
            }
            let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty { found = true }
            parts.append(pages.count > 1 ? "— Trang \(i + 1) —\n" + text : text)
        }
        return found ? parts.joined(separator: "\n\n") : ""
    }

    static func saveText(_ text: String, name: String, target: SaveTarget) async -> SaveOutcome {
        // Có BOM để Notepad và Excel trên Windows đọc đúng tiếng Việt.
        let data = Data([0xEF, 0xBB, 0xBF]) + Data(text.utf8)
        return SaveOutcome(result: Result(catching: { try Saver.save(data, name: name, target: target) }), name: name, thumb: nil)
    }
}

extension Library {
    /// Ghi vào danh sách "Vừa lưu". Trả về thông báo lỗi, hoặc nil nếu đã lưu xong.
    @MainActor
    @discardableResult
    static func record(_ out: SaveOutcome, kind: String, settings: AppSettings, recent: RecentStore) -> String? {
        let thumbName = out.thumb.flatMap { recent.storeThumb($0) }
        return record(out.result, fallbackName: out.name, kind: kind, thumb: thumbName, settings: settings, recent: recent)
    }
}
