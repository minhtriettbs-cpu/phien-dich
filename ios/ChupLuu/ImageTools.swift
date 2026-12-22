import UIKit
import Vision
import CoreImage
import Photos
import ImageIO

extension CGImagePropertyOrientation {
    init(_ orientation: UIImage.Orientation) {
        switch orientation {
        case .up: self = .up
        case .upMirrored: self = .upMirrored
        case .down: self = .down
        case .downMirrored: self = .downMirrored
        case .left: self = .left
        case .leftMirrored: self = .leftMirrored
        case .right: self = .right
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

enum ImageTools {
    /// Thu nhỏ cho cạnh dài nhất không quá maxSide; ảnh trả về đã xoay đúng chiều.
    static func resized(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let w = image.size.width * image.scale
        let h = image.size.height * image.scale
        let longest = max(w, h)
        guard longest > maxSide, longest > 0 else { return image }
        let k = maxSide / longest
        let size = CGSize(width: (w * k).rounded(), height: (h * k).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    static func jpeg(_ image: UIImage, maxSide: CGFloat?, quality: CGFloat) -> Data? {
        let img = maxSide.map { resized(image, maxSide: $0) } ?? image
        return img.jpegData(compressionQuality: quality)
    }

    static func thumbnail(_ image: UIImage, side: CGFloat = 240) -> UIImage {
        resized(image, maxSide: side)
    }

    private static let ciContext = CIContext()

    /// Xoay 90° theo chiều kim đồng hồ.
    static func rotatedRight(_ image: UIImage) -> UIImage {
        let size = CGSize(width: image.size.height, height: image.size.width)
        let format = UIGraphicsImageRendererFormat()
        format.scale = image.scale
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { ctx in
            let c = ctx.cgContext
            c.translateBy(x: size.width / 2, y: size.height / 2)
            c.rotate(by: .pi / 2)
            image.draw(in: CGRect(x: -image.size.width / 2, y: -image.size.height / 2,
                                  width: image.size.width, height: image.size.height))
        }
    }

    /// Đổi màu trang: xám, hoặc đen trắng tương phản cao cho chữ rõ.
    static func filtered(_ image: UIImage, _ filter: PageFilter) -> UIImage {
        guard filter != .original, let cg = image.cgImage else { return image }
        var ci = CIImage(cgImage: cg)
        switch filter {
        case .original:
            break
        case .gray:
            ci = ci.applyingFilter("CIColorControls", parameters: [
                kCIInputSaturationKey: 0.0, kCIInputContrastKey: 1.15
            ])
        case .bw:
            ci = ci.applyingFilter("CIColorControls", parameters: [
                kCIInputSaturationKey: 0.0, kCIInputContrastKey: 2.2, kCIInputBrightnessKey: 0.12
            ])
        }
        guard let out = ciContext.createCGImage(ci, from: ci.extent) else { return image }
        return UIImage(cgImage: out, scale: image.scale, orientation: image.imageOrientation)
    }

    static func fileExtension(for data: Data) -> String {
        let b = [UInt8](data.prefix(12))
        if b.count >= 3, b[0] == 0xFF, b[1] == 0xD8 { return "jpg" }
        if b.count >= 4, b[0] == 0x89, b[1] == 0x50, b[2] == 0x4E, b[3] == 0x47 { return "png" }
        if b.count >= 12, String(bytes: b[4..<8], encoding: .ascii) == "ftyp" {
            let brand = String(bytes: b[8..<12], encoding: .ascii) ?? ""
            return ["heic", "heix", "mif1", "msf1", "hevc"].contains(brand) ? "heic" : "jpg"
        }
        return "jpg"
    }

    /// Mỗi trang một ảnh JPEG nét cao, khổ rộng A4, chiều cao theo tỉ lệ trang.
    /// Trang được giải nén lần lượt từng trang một để vài chục trang không làm đầy bộ nhớ.
    static func pdf(pageCount: Int, jpegOfPage: (Int) -> Data?) -> Data {
        let pageWidth: CGFloat = 595.2
        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: pageWidth, height: 842))
        return renderer.pdfData { ctx in
            for i in 0..<pageCount {
                autoreleasepool {
                    guard let data = jpegOfPage(i), let image = UIImage(data: data) else { return }
                    let ratio = image.size.height / max(image.size.width, 1)
                    let rect = CGRect(x: 0, y: 0, width: pageWidth, height: (pageWidth * ratio).rounded())
                    ctx.beginPage(withBounds: rect, pageInfo: [:])
                    image.draw(in: rect)
                }
            }
        }
    }

    /// Giải nén JPEG thành ảnh nhỏ (để hiện trên màn hình) mà không cần mở cả ảnh lớn.
    static func downsample(_ data: Data, maxSide: CGFloat) -> UIImage? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxSide
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        return UIImage(cgImage: cg)
    }

    /// Ảnh có sẵn trong thư viện: tự tìm tờ giấy và nắn thẳng. Không tìm thấy thì giữ nguyên ảnh.
    static func autoCrop(_ original: UIImage) -> UIImage {
        let image = resized(original, maxSide: 3000)
        guard let cg = image.cgImage else { return image }
        let ci = CIImage(cgImage: cg).oriented(CGImagePropertyOrientation(image.imageOrientation))
        let request = VNDetectDocumentSegmentationRequest()
        let handler = VNImageRequestHandler(ciImage: ci, options: [:])
        do { try handler.perform([request]) } catch { return image }
        guard let obs = request.results?.first, obs.confidence > 0.3 else { return image }
        let e = ci.extent
        func point(_ p: CGPoint) -> CIVector { CIVector(x: e.minX + p.x * e.width, y: e.minY + p.y * e.height) }
        let out = ci.applyingFilter("CIPerspectiveCorrection", parameters: [
            "inputTopLeft": point(obs.topLeft),
            "inputTopRight": point(obs.topRight),
            "inputBottomLeft": point(obs.bottomLeft),
            "inputBottomRight": point(obs.bottomRight)
        ])
        guard let result = CIContext().createCGImage(out, from: out.extent) else { return image }
        return UIImage(cgImage: result)
    }

    /// Đọc chữ ngay trên máy (không cần mạng), ưu tiên tiếng Việt nếu iOS hỗ trợ.
    static func recognizeText(_ image: UIImage) throws -> String {
        guard let cg = image.cgImage else { return "" }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        let supported = (try? request.supportedRecognitionLanguages()) ?? []
        let wanted = ["vi-VT", "vi-VN", "vi", "en-US"].filter { supported.contains($0) }
        if wanted.contains(where: { $0.hasPrefix("vi") }) {
            request.recognitionLanguages = wanted
        } else {
            request.automaticallyDetectsLanguage = true
        }
        let handler = VNImageRequestHandler(cgImage: cg, orientation: CGImagePropertyOrientation(image.imageOrientation), options: [:])
        try handler.perform([request])

        typealias Piece = (box: CGRect, text: String)
        let pieces: [Piece] = (request.results ?? []).compactMap { obs -> Piece? in
            guard let s = obs.topCandidates(1).first?.string else { return nil }
            return (obs.boundingBox, s)
        }.sorted { $0.box.midY > $1.box.midY }

        // Gom các mảnh cùng hàng rồi đọc từ trái sang phải.
        var rows: [[Piece]] = []
        for piece in pieces {
            if var last = rows.last, let ref = last.first,
               abs(ref.box.midY - piece.box.midY) < min(ref.box.height, piece.box.height) * 0.5 {
                last.append(piece)
                rows[rows.count - 1] = last
            } else {
                rows.append([piece])
            }
        }
        return rows.map { row in
            row.sorted { $0.box.minX < $1.box.minX }.map { $0.text }.joined(separator: "   ")
        }.joined(separator: "\n")
    }

    static func addToPhotos(_ data: Data) async -> Bool {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else { return false }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
            }
            return true
        } catch {
            return false
        }
    }
}
