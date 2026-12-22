import SwiftUI

extension Color {
    /// Đỏ cam của app (#FF4A1C).
    static let brand = Color(red: 1.0, green: 74.0 / 255.0, blue: 28.0 / 255.0)
}

/// Nút tròn lớn trên dải màu đầu trang.
struct RoundAction: View {
    let title: String
    let systemImage: String
    let dark: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 12) {
                ZStack {
                    Circle().strokeBorder(Color.black, lineWidth: 5).frame(width: 132, height: 132)
                    Circle().fill(dark ? Color.black : Color.white).frame(width: 108, height: 108)
                    Image(systemName: systemImage)
                        .font(.system(size: 42, weight: .medium))
                        .foregroundStyle(dark ? Color.white : Color.black)
                }
                Text(title)
                    .font(.system(size: 18, weight: .heavy))
                    .foregroundStyle(Color.black)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}

struct PillLabel: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(Color.white)
            .lineLimit(1)
            .minimumScaleFactor(0.75)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(Color.black, in: Capsule())
    }
}

/// Nút quay lại màn hình trước (mũi tên trái), dùng ở mọi màn hình mở thêm.
struct BackButton: View {
    var title = "Quay lại"
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: "chevron.left").font(.system(size: 17, weight: .semibold))
                Text(title)
            }
        }
        .accessibilityLabel(title)
    }
}

struct RecentRow: View {
    let item: RecentItem
    let thumb: UIImage?
    var onShare: (() -> Void)? = nil

    var body: some View {
        HStack(spacing: 12) {
            Group {
                if let thumb {
                    Image(uiImage: thumb).resizable().scaledToFill()
                } else {
                    Image(systemName: icon)
                        .font(.system(size: 22))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(Color(.secondarySystemBackground))
                }
            }
            .frame(width: 58, height: 58)
            .clipShape(RoundedRectangle(cornerRadius: 10))

            VStack(alignment: .leading, spacing: 3) {
                Text(item.name).font(.system(size: 15, weight: .semibold)).lineLimit(2)
                Text(item.place).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                if let error = item.error {
                    Label(error, systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote).foregroundStyle(.red).lineLimit(3)
                } else {
                    Label("Đã lưu lúc " + Fmt.time.string(from: item.date), systemImage: "checkmark.circle.fill")
                        .font(.footnote).foregroundStyle(.green)
                }
            }
            Spacer(minLength: 0)
            if let onShare {
                Button(action: onShare) {
                    Image(systemName: "square.and.arrow.up")
                        .font(.system(size: 18, weight: .semibold))
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.borderless)
                .tint(Color.primary)
                .accessibilityLabel("Chia sẻ \(item.name)")
            }
        }
        .padding(.vertical, 6)
        .contextMenu {
            if let onShare {
                Button(action: onShare) { Label("Chia sẻ", systemImage: "square.and.arrow.up") }
            }
        }
    }

    private var icon: String {
        switch item.kind {
        case "pdf": return "doc.richtext"
        case "txt": return "text.alignleft"
        default: return "photo"
        }
    }
}

struct Toast: Identifiable, Equatable {
    let id = UUID()
    let text: String
    let isError: Bool
}

struct ToastView: View {
    let toast: Toast

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: toast.isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundStyle(toast.isError ? Color.yellow : Color.green)
            Text(toast.text)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.white)
                .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(14)
        .background(Color.black.opacity(0.88), in: RoundedRectangle(cornerRadius: 14))
        .shadow(color: Color.black.opacity(0.25), radius: 8, y: 4)
    }
}

/// Lớp phủ khi đang xử lý (tạo PDF, đọc chữ…).
struct BusyOverlay: View {
    let text: String

    var body: some View {
        ZStack {
            Color.black.opacity(0.35).ignoresSafeArea()
            VStack(spacing: 14) {
                ProgressView().controlSize(.large)
                Text(text).font(.headline)
            }
            .padding(28)
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 18))
        }
    }
}

struct HelpLine: View {
    let number: Int
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(number)")
                .font(.system(size: 15, weight: .heavy))
                .foregroundStyle(Color.white)
                .frame(width: 28, height: 28)
                .background(Color.black, in: Circle())
            Text(text)
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
