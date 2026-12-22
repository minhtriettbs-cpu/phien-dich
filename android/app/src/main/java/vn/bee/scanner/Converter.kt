package vn.bee.scanner

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONObject
import vn.bee.scanner.core.ClaudeLayout
import vn.bee.scanner.core.Crop
import vn.bee.scanner.core.Docx
import vn.bee.scanner.core.LayoutException
import vn.bee.scanner.core.OcrBlock
import vn.bee.scanner.core.OcrLayout
import vn.bee.scanner.core.OcrLine
import vn.bee.scanner.core.OcrWord
import vn.bee.scanner.core.PageImage
import vn.bee.scanner.core.Xlsx
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Ảnh một trang trong máy. Chỉ giữ ảnh của một trang trong bộ nhớ mỗi lúc. */
class AndroidPage(private val ctx: Context, private val uri: Uri) : PageImage {
    override val width: Int
    override val height: Int

    init {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        ctx.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, o) }
        width = max(1, o.outWidth)
        height = max(1, o.outHeight)
    }

    private var bmp: Bitmap? = null

    /** Ảnh trang, thu nhỏ nếu cạnh dài hơn 3200 điểm ảnh (vẫn đủ nét để cắt chữ ký, con dấu). */
    fun bitmap(): Bitmap {
        bmp?.let { return it }
        live?.takeIf { it !== this }?.release()
        var sample = 1
        while (max(width, height) / (sample * 2) >= 3200) sample *= 2
        val b = ctx.contentResolver.openInputStream(uri)!!.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
            ?: throw LayoutException("Không đọc được ảnh trang.")
        bmp = b
        live = this
        return b
    }

    fun release() {
        bmp?.recycle()
        bmp = null
        if (live === this) live = null
    }

    override fun crop(x0: Double, y0: Double, x1: Double, y1: Double): Crop? {
        val fx0 = x0 / 1000; val fy0 = y0 / 1000; val fx1 = x1 / 1000; val fy1 = y1 / 1000
        if (!(fx1 - fx0 > .005 && fy1 - fy0 > .005)) return null
        val b = bitmap()
        val pad = .003
        val sx = max(0.0, (fx0 - pad) * b.width).toInt()
        val sy = max(0.0, (fy0 - pad) * b.height).toInt()
        val ex = min(b.width.toDouble(), (fx1 + pad) * b.width).toInt()
        val ey = min(b.height.toDouble(), (fy1 + pad) * b.height).toInt()
        val w = ex - sx
        val h = ey - sy
        if (w < 4 || h < 4) return null
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        Canvas(out).apply { drawColor(Color.WHITE); drawBitmap(b, Rect(sx, sy, ex, ey), Rect(0, 0, w, h), null) }
        val bytes = jpeg(out, 90)
        out.recycle()
        return Crop(bytes, w, h, fx1 - fx0)
    }

    override fun jpeg(): ByteArray = ctx.contentResolver.openInputStream(uri)!!.use { it.readBytes() }

    /** Ảnh gửi cho Claude: cả trang, rồi nửa trên và nửa dưới phóng to để đọc chữ nhỏ. */
    fun forClaude(): List<ByteArray> {
        val b = bitmap()
        val res = arrayListOf(scaled(b, Rect(0, 0, b.width, b.height), 1568))
        if (b.height >= 1000) {
            val half = (b.height * .55).roundToInt()
            for (y0 in listOf(0, b.height - half)) res.add(scaled(b, Rect(0, y0, b.width, y0 + half), 1568))
        }
        return res
    }

    private fun scaled(b: Bitmap, src: Rect, maxSide: Int): ByteArray {
        val k = min(1.0, maxSide.toDouble() / max(src.width(), src.height()))
        val w = max(1, (src.width() * k).roundToInt())
        val h = max(1, (src.height() * k).roundToInt())
        val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        Canvas(out).drawBitmap(b, src, Rect(0, 0, w, h), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        val bytes = jpeg(out, 88)
        out.recycle()
        return bytes
    }

    companion object {
        private var live: AndroidPage? = null
        fun jpeg(b: Bitmap, q: Int): ByteArray = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, q, it) }.toByteArray()
    }
}

/** Chuyển các trang đã quét thành file Word hoặc Excel. Chạy trên luồng nền. */
class Converter(private val ctx: Context) {
    @Volatile var cancelled = false

    fun convert(uris: List<Uri>, word: Boolean, apiKey: String?, withOrig: Boolean, progress: (String) -> Unit): ByteArray {
        val pages = uris.map { AndroidPage(ctx, it) }
        val data = ArrayList<JSONObject?>()
        val claude = apiKey?.takeIf { it.isNotBlank() }?.let { ClaudeLayout(it.trim()) }
        val recognizer = if (claude == null) TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) else null
        try {
            for ((i, p) in pages.withIndex()) {
                if (cancelled) throw LayoutException("Đã dừng.")
                val label = "Trang ${i + 1}/${pages.size}"
                data.add(
                    if (claude != null) {
                        progress("$label: Claude đang đọc… (khoảng 30 giây đến 2 phút mỗi trang)")
                        claude.page(p.forClaude(), word)
                    } else {
                        progress("$label: đang đọc chữ trong máy…")
                        val blocks = ocr(recognizer!!, p)
                        if (word) OcrLayout.word(blocks, p.bitmap().width, p.bitmap().height)
                        else OcrLayout.sheet(blocks, p.bitmap().width, p.bitmap().height, "Trang ${i + 1}")
                    }
                )
            }
            if (cancelled) throw LayoutException("Đã dừng.")
            progress("Đang dựng file ${if (word) "Word" else "Excel"}…")
            // Toạ độ trong bố cục máy đọc là điểm ảnh của ảnh đã giải mã; Docx cắt hình theo phần nghìn nên không phụ thuộc cỡ ảnh.
            return if (word) Docx.build(pages, data, withOrig) else Xlsx.build(data)
        } finally {
            claude?.close()
            recognizer?.close()
            pages.forEach { it.release() }
        }
    }

    private fun ocr(rec: com.google.mlkit.vision.text.TextRecognizer, p: AndroidPage): List<OcrBlock> {
        val text = try {
            Tasks.await(rec.process(InputImage.fromBitmap(p.bitmap(), 0)))
        } catch (e: Exception) {
            throw LayoutException("Bộ đọc chữ của Google chưa sẵn sàng (lần đầu cần mạng để tải). Thử lại sau ít phút. (${e.message})")
        }
        return text.textBlocks.map { b ->
            OcrBlock(b.lines.mapNotNull { l ->
                val r = l.boundingBox ?: return@mapNotNull null
                OcrLine(l.text, r.left.toFloat(), r.top.toFloat(), r.right.toFloat(), r.bottom.toFloat(),
                    l.elements.mapNotNull { e -> e.boundingBox?.let { OcrWord(e.text, it.left.toFloat(), it.top.toFloat(), it.right.toFloat(), it.bottom.toFloat()) } })
            })
        }.filter { it.lines.isNotEmpty() }
    }
}
