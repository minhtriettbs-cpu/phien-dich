package vn.bee.scanner.core

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.errors.AnthropicIoException
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.errors.PaymentRequiredException
import com.anthropic.errors.PermissionDeniedException
import com.anthropic.errors.RateLimitException
import com.anthropic.errors.UnauthorizedException
import com.anthropic.models.beta.AnthropicBeta
import com.anthropic.models.beta.messages.BetaBase64ImageSource
import com.anthropic.models.beta.messages.BetaContentBlockParam
import com.anthropic.models.beta.messages.BetaImageBlockParam
import com.anthropic.models.beta.messages.BetaOutputConfig
import com.anthropic.models.beta.messages.BetaStopReason
import com.anthropic.models.beta.messages.BetaTextBlockParam
import com.anthropic.models.beta.messages.MessageCreateParams
import org.json.JSONObject
import java.util.Base64

/** Lỗi có lời giải thích tiếng Việt để hiện thẳng cho người dùng. */
class LayoutException(message: String) : Exception(message)

/**
 * Nhờ Claude đọc ảnh một trang và trả về bố cục (chữ, định dạng, bảng, vị trí hình) dạng JSON,
 * cùng kiểu JSON mà Docx / Xlsx dựng thành file. Dùng khoá API của chính người dùng.
 */
class ClaudeLayout(apiKey: String, baseUrl: String? = null) : AutoCloseable {
    private val client: AnthropicClient = AnthropicOkHttpClient.builder()
        .apiKey(apiKey)
        .apply { if (baseUrl != null) baseUrl(baseUrl) }
        .build()

    /**
     * images: ảnh cả trang trước, rồi (nếu có) nửa trên và nửa dưới phóng to, đều là JPEG.
     * word = true: bố cục cho Word; false: cho Excel.
     */
    fun page(images: List<ByteArray>, word: Boolean): JSONObject {
        val enc = Base64.getEncoder()
        val content = images.map { img ->
            BetaContentBlockParam.ofImage(
                BetaImageBlockParam.builder()
                    .source(BetaBase64ImageSource.builder().data(enc.encodeToString(img)).mediaType(BetaBase64ImageSource.MediaType.IMAGE_JPEG).build())
                    .build()
            )
        } + BetaContentBlockParam.ofText(BetaTextBlockParam.builder().text(if (word) wordPrompt(images.size) else xlsxPrompt(images.size)).build())

        val params = MessageCreateParams.builder()
            .model(MODEL)
            .maxTokens(16000L)
            .outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.MEDIUM).build())
            // Nếu bộ lọc an toàn từ chối nhầm, máy chủ tự thử lại bằng mẫu khác thay vì dừng hẳn.
            .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
            .fallbacksDefault()
            .addUserMessageOfContentBlockParams(content)
            .build()

        val msg = try {
            client.beta().messages().create(params)
        } catch (e: UnauthorizedException) {
            throw LayoutException("Khoá Claude không đúng hoặc đã bị thu hồi. Vào “Khoá Claude” để nhập lại.")
        } catch (e: PermissionDeniedException) {
            throw LayoutException("Khoá Claude này không được phép dùng mẫu $MODEL.")
        } catch (e: PaymentRequiredException) {
            throw LayoutException("Tài khoản Claude API hết tiền. Nạp thêm ở platform.claude.com rồi thử lại.")
        } catch (e: RateLimitException) {
            throw LayoutException("Claude đang bận vì gửi quá nhiều. Đợi một phút rồi thử lại.")
        } catch (e: AnthropicServiceException) {
            val m = e.apiMessage().orElse(e.message ?: "")
            if (e.statusCode() == 400 && m.contains("credit", true)) throw LayoutException("Tài khoản Claude API hết tiền. Nạp thêm ở platform.claude.com rồi thử lại.")
            throw LayoutException("Claude báo lỗi ${e.statusCode()}: $m")
        } catch (e: AnthropicIoException) {
            throw LayoutException("Không kết nối được tới Claude. Kiểm tra mạng rồi thử lại.")
        }

        when (msg.stopReason().orElse(null)) {
            BetaStopReason.REFUSAL -> throw LayoutException("Claude từ chối đọc trang này.")
            BetaStopReason.MAX_TOKENS -> throw LayoutException("Trang quá nhiều chữ, Claude chưa viết hết. Thử chia trang hoặc dùng cách đọc trong máy.")
            else -> {}
        }
        val text = msg.content().mapNotNull { it.text().orElse(null)?.text() }.joinToString("")
        return parseJson(text) ?: throw LayoutException("Claude trả lời không đúng dạng. Thử lại.")
    }

    override fun close() = client.close()

    companion object {
        const val MODEL = "claude-opus-5-6"

        fun parseJson(text: String): JSONObject? {
            val a = text.indexOf('{')
            val b = text.lastIndexOf('}')
            if (a < 0 || b <= a) return null
            return try { JSONObject(text.substring(a, b + 1)) } catch (e: Exception) { null }
        }

        private fun imgNote(n: Int) = if (n > 1)
            "Image 1 is the WHOLE page: use it for layout, sizes and the coordinates of every \"box\". Images 2 and 3 are the top and bottom halves of the same page at higher zoom (they overlap a little in the middle): use them to read small text exactly. Never write a line twice."
        else "The image is the whole page; every \"box\" refers to it."

        private const val TXT = "Copy every character exactly as printed, in the original language: Vietnamese diacritics, capital letters, numbers, punctuation, codes such as \"Số: 12/2024/QĐ-UBND\", dot leaders \"......\", in reading order. Do not correct, translate, summarize, reorder or invent anything. Mark an illegible word as [?]. Transcribe legible handwriting as text."

        fun wordPrompt(n: Int) = """Rebuild ONE photographed page as an editable Word document that looks as close as possible to the original paper: same text, same line breaks, same bold/italic/underline, same alignment and indents, same relative font sizes, same tables and merged cells, same places for signatures, stamps and logos.
${imgNote(n)}
$TXT
Reply with ONLY one JSON object, no other text:
{"orientation":"portrait"|"landscape","font":"closest font family of the body text, e.g. Times New Roman or Arial","size":body text size in pt,"line":line spacing as a multiple (1 to 2),"margins":[top,right,bottom,left] in cm as printed,"blocks":[...]}
Blocks, in reading order from top to bottom:
1. Paragraph: {"t":"p","align":"left"|"center"|"right"|"justify","indent":first-line indent in cm (negative = hanging),"left":left indent in cm,"before":space above in pt,"size":pt if different from the body size,"runs":[{"text":"...","b":1,"i":1,"u":1,"size":pt,"color":"#RRGGBB"}]}
   One block per printed paragraph. A line that only wraps stays inside its paragraph; a forced line break (for example a two-line heading) is "\n" inside the text. Split runs only where the formatting changes. Leave out fields that are 0, false or the default.
2. Table: {"t":"table","border":true|false,"width":% of the text width,"widths":[each column's width in %],"rows":[[cell,...],...]}
   cell = {"paras":[paragraphs as above, without "t"; a short printed line inside the cell is {"t":"hr","w":%}],"span":columns covered,"rowspan":rows covered,"fill":"#RRGGBB","valign":"top"|"center"|"bottom","img":{"box":[x0,y0,x1,y1]}}
   Every row must cover all columns: use "span" for merged columns; in each row below a "rowspan" cell put {"cont":1,"span":same span} at its position.
   Content set side by side WITHOUT printed lines is a table with "border":false: the two-column header of Vietnamese official documents (agency name on the left, "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM / Độc lập - Tự do - Hạnh phúc" on the right), signature blocks, "Nơi nhận" beside the signer.
3. Picture: {"t":"img","box":[x0,y0,x1,y1],"align":"left"|"center"|"right"} for logos, photos, stamps and seals, signatures, QR codes, barcodes and drawings. box = the tight bounding box in thousandths of image 1 (0,0 = top-left, 1000,1000 = bottom-right). Do not transcribe text inside a stamp or seal. A signature or stamp inside a signature block goes in that cell's "img".
4. Line: {"t":"hr","w":% of the text width} for a printed horizontal line.
If the page has no text at all, reply {"blocks":[]}."""

        fun xlsxPrompt(n: Int) = """Rebuild ONE photographed page (a table, list, form, invoice or report) as an Excel sheet that looks as close as possible to the original: same cells, same merged cells, same borders, same bold and alignment, same column proportions, same numbers.
${imgNote(n)}
$TXT
Reply with ONLY one JSON object, no other text:
{"name":"short sheet name","font":"closest font family","size":body text size in pt,"cols":[width of each column in Excel character units],"rows":[{"h":height in pt, only if clearly taller than one line,"c":[cell,...]}],"merges":[[firstRow,firstCol,lastRow,lastCol],...],"freeze":number of header rows to keep visible, 0 if none}
Rows and columns count from 0. Every row lists one entry per column, left to right; use {} for an empty cell and for the cells covered by a merge.
cell = {"v":text or number,"n":1 if v is a number,"f":"number format such as #,##0 or 0.00 or 0%","b":1,"i":1,"u":1,"size":pt,"color":"#RRGGBB","fill":"#RRGGBB","align":"left"|"center"|"right","valign":"top"|"center"|"bottom","wrap":1,"bd":"tlbr"}
- "bd" lists the sides that have a printed line: t top, l left, b bottom, r right. Give the borders of every bordered cell, including the edges of merged areas.
- Numbers: "n":1 and v a plain JSON number without thousand separators (Vietnamese "1.250.000" becomes 1250000 with "f":"#,##0"; "12,5" becomes 12.5 with "f":"0.0"). Keep as text (no "n") anything with leading zeros, phone numbers, ID or account numbers, dates, codes, and numbers mixed with words.
- Titles, notes, dates and signature lines above or below the table are rows too, merged across the columns they span, with their alignment.
Leave out fields that are 0, false or the default."""
    }
}
