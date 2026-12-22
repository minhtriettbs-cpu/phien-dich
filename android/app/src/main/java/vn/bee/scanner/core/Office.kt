package vn.bee.scanner.core

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Lỗi có lời giải thích tiếng Việt để hiện thẳng cho người dùng. */
class LayoutException(message: String) : Exception(message)

/** Một hình cắt ra từ ảnh trang (chữ ký, con dấu, logo). fw = bề rộng so với cả trang (0..1). */
class Crop(val jpeg: ByteArray, val w: Int, val h: Int, val fw: Double)

/** Ảnh một trang đã quét. Phần Android đọc ảnh thật; phần dựng file chỉ cần thế này. */
interface PageImage {
    val width: Int
    val height: Int
    /** Cắt vùng (tính theo phần nghìn của trang, 0..1000). Trả null nếu vùng quá nhỏ. */
    fun crop(x0: Double, y0: Double, x1: Double, y1: Double): Crop?
    fun jpeg(): ByteArray
}

// ---------------------------------------------------------------- tiện ích đọc JSON do Claude hoặc máy đọc chữ trả về

internal fun xe(s: String): String {
    val sb = StringBuilder(s.length + 16)
    for (ch in s) {
        val c = ch.code
        if ((c < 0x20 && c != 0x09 && c != 0x0A && c != 0x0D) || c == 0xFFFE || c == 0xFFFF) continue
        when (ch) {
            '&' -> sb.append("&amp;"); '<' -> sb.append("&lt;"); '>' -> sb.append("&gt;"); '"' -> sb.append("&quot;")
            else -> sb.append(ch)
        }
    }
    return sb.toString()
}

internal fun hex(v: Any?): String? {
    val s = (v as? String)?.trim() ?: return null
    return if (Regex("^#?[0-9a-fA-F]{6}$").matches(s)) s.removePrefix("#").uppercase() else null
}

internal fun num(v: Any?, lo: Double, hi: Double, d: Double): Double {
    val x = when (v) {
        is Number -> v.toDouble()
        is String -> v.trim().toDoubleOrNull()
        is Boolean -> if (v) 1.0 else 0.0
        else -> null
    } ?: return d
    if (x.isNaN() || x.isInfinite()) return d
    return min(hi, max(lo, x))
}

internal fun truthy(v: Any?): Boolean = when (v) {
    is Boolean -> v
    is Number -> v.toDouble() != 0.0
    is String -> v == "1" || v.equals("true", true)
    else -> false
}

internal fun JSONObject.o(k: String): Any? = if (has(k) && !isNull(k)) get(k) else null
internal fun JSONObject.arr(k: String): JSONArray = optJSONArray(k) ?: JSONArray()
internal fun JSONObject.str(k: String): String? = (o(k))?.let { if (it is String) it else it.toString() }
internal fun JSONArray.objs(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }

internal fun fontOf(f: Any?, d: String): String {
    val s = (f as? String ?: "").replace(Regex("[^\\p{L}\\p{N} \\-]"), "").trim().take(40)
    return s.ifEmpty { d }
}

internal fun zip(files: List<Pair<String, ByteArray>>): ByteArray {
    val bos = ByteArrayOutputStream()
    ZipOutputStream(bos).use { z ->
        for ((name, data) in files) {
            z.putNextEntry(ZipEntry(name))
            z.write(data)
            z.closeEntry()
        }
    }
    return bos.toByteArray()
}

private fun String.utf8() = toByteArray(Charsets.UTF_8)

// ---------------------------------------------------------------- .docx

object Docx {
    private data class Ctx(val pw: Int, val tw: Int, val size: Double, val line: Double, val sect: String = "", val fit: Boolean = false, val page: PageImage?)
    private data class Sect(val pw: Int, val ph: Int, val m: List<Int>, val tw: Int, val xml: String)

    private val JC = mapOf("center" to "center", "right" to "right", "justify" to "both", "left" to "left")

    fun build(pages: List<PageImage>, data: List<JSONObject?>, withOrig: Boolean): ByteArray = Builder(pages, data, withOrig).run()

    private class Builder(val pages: List<PageImage>, val data: List<JSONObject?>, val withOrig: Boolean) {
        val media = ArrayList<ByteArray>()
        var did = 0
        val first = data.firstOrNull { it != null } ?: JSONObject()
        val font = fontOf(first.o("font"), "Times New Roman")
        val base = num(first.o("size"), 7.0, 24.0, 13.0)

        fun addMedia(b: ByteArray): String { media.add(b); return "rIdM" + media.size }

        fun drawing(rid: String, cx: Long, cy: Long): String {
            did++
            return "<w:r><w:drawing><wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\"><wp:extent cx=\"$cx\" cy=\"$cy\"/><wp:effectExtent l=\"0\" t=\"0\" r=\"0\" b=\"0\"/><wp:docPr id=\"$did\" name=\"Hinh $did\"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect=\"1\"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><pic:pic><pic:nvPicPr><pic:cNvPr id=\"$did\" name=\"hinh$did.jpeg\"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed=\"$rid\"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"$cx\" cy=\"$cy\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
        }

        /** r: chữ của một đoạn con, kèm định dạng; b/i/u lấy từ đoạn nếu đoạn con không ghi. */
        fun runXml(r: JSONObject, p: JSONObject?, sz: Double, sizeScale: Double = 1.0): String {
            val t = r.str("text") ?: return ""
            if (t.isEmpty()) return ""
            fun flag(k: String) = if (r.has(k)) truthy(r.o(k)) else p != null && truthy(p.o(k))
            val s = (num(r.o("size"), 5.0, 72.0, sz / sizeScale) * sizeScale * 2).roundToInt()
            val c = hex(r.o("color"))
            val pr = (if (flag("b")) "<w:b/><w:bCs/>" else "") + (if (flag("i")) "<w:i/><w:iCs/>" else "") +
                (if (c != null && c != "000000") "<w:color w:val=\"$c\"/>" else "") +
                "<w:sz w:val=\"$s\"/><w:szCs w:val=\"$s\"/>" + (if (flag("u")) "<w:u w:val=\"single\"/>" else "")
            val body = t.split("\n").joinToString("<w:br/>") { l ->
                l.split("\t").joinToString("<w:tab/>") { x -> if (x.isNotEmpty()) "<w:t xml:space=\"preserve\">${xe(x)}</w:t>" else "" }
            }
            return "<w:r><w:rPr>$pr</w:rPr>$body</w:r>"
        }

        fun pPr(align: String?, before: Any?, indent: Any?, left: Any?, right: Any?, ctx: Ctx, sz: Double, extra: String = ""): String {
            val bf = (num(before, 0.0, 72.0, 0.0) * 20).roundToInt()
            val line = (240 * ctx.line).roundToInt()
            val fl = num(indent, -6.0, 10.0, 0.0)
            val lf = num(left, 0.0, 15.0, 0.0)
            val rt = num(right, 0.0, 15.0, 0.0)
            val ind = ArrayList<String>()
            if (lf != 0.0) ind.add("w:left=\"${(lf * 567).roundToInt()}\"")
            if (rt != 0.0) ind.add("w:right=\"${(rt * 567).roundToInt()}\"")
            if (fl > 0) ind.add("w:firstLine=\"${(fl * 567).roundToInt()}\"") else if (fl < 0) ind.add("w:hanging=\"${(-fl * 567).roundToInt()}\"")
            return "<w:pPr>$extra<w:spacing w:before=\"$bf\" w:after=\"0\" w:line=\"$line\" w:lineRule=\"auto\"/>" +
                (if (ind.isNotEmpty()) "<w:ind ${ind.joinToString(" ")}/>" else "") +
                "<w:jc w:val=\"${JC[align] ?: "left"}\"/><w:rPr><w:sz w:val=\"${(sz * 2).roundToInt()}\"/></w:rPr>${ctx.sect}</w:pPr>"
        }

        fun runsOf(p: JSONObject): List<JSONObject> {
            val a = p.optJSONArray("runs")
            if (a != null) return (0 until a.length()).map { i -> a.optJSONObject(i) ?: JSONObject().put("text", a.opt(i)?.toString() ?: "") }
            val t = p.str("text") ?: return emptyList()
            return listOf(JSONObject().put("text", t))
        }

        fun paraXml(p: JSONObject, ctx: Ctx, defAlign: String? = null): String {
            if (p.str("t") == "hr") return hrXml(p, ctx)
            var sz = num(p.o("size"), 5.0, 72.0, ctx.size)
            val runs = runsOf(p)
            var scale = 1.0
            if (ctx.fit) {
                // Trong ô bảng: dòng chỉ hơi dài hơn ô (vd. Quốc hiệu) thì thu nhỏ chữ một chút để không xuống dòng sai.
                val avail = (ctx.tw - 160 - max(0.0, num(p.o("left"), 0.0, 15.0, 0.0) * 567)) / 20.0
                val lines = arrayListOf(0.0)
                for (r in runs) {
                    val bold = if (r.has("b")) truthy(r.o("b")) else truthy(p.o("b"))
                    val k = num(r.o("size"), 5.0, 72.0, sz) * (if (bold) 1.06 else 1.0)
                    for (ch in r.str("text") ?: "") {
                        if (ch == '\n') { lines.add(0.0); continue }
                        lines[lines.size - 1] += k * (if (Character.isUpperCase(ch)) .68 else if (ch == ' ') .25 else .47)
                    }
                }
                val over = (lines.maxOrNull() ?: 0.0) / avail
                if (over > 1 && over < 1.3) { val f = 1 / over * .98; scale = max(8.0 / sz, f); sz = max(8.0, sz * f) }
            }
            val align = p.str("align") ?: defAlign
            val inner = runs.joinToString("") { runXml(it, p, sz, if (scale < 1.0 && it.has("size")) scale else 1.0) }
            return "<w:p>${pPr(align, p.o("before"), p.o("indent"), p.o("left"), p.o("right"), ctx, sz)}$inner</w:p>"
        }

        fun hrXml(b: JSONObject, ctx: Ctx): String {
            val w = num(b.o("w"), 5.0, 100.0, 100.0)
            val side = ctx.tw * (100 - w) / 200.0 / 567.0
            return "<w:p>${pPr("center", null, null, side, side, ctx, 4.0, "<w:pBdr><w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"1\" w:color=\"000000\"/></w:pBdr>")}</w:p>"
        }

        fun imgPara(b: JSONObject, ctx: Ctx, maxW: Int, align: String?): String {
            val box = b.optJSONArray("box") ?: return ""
            if (box.length() != 4 || ctx.page == null) return ""
            val im = ctx.page.crop(num(box.opt(0), 0.0, 1000.0, 0.0), num(box.opt(1), 0.0, 1000.0, 0.0), num(box.opt(2), 0.0, 1000.0, 0.0), num(box.opt(3), 0.0, 1000.0, 0.0)) ?: return ""
            val wT = min(maxW.toDouble(), max(400.0, im.fw * ctx.pw))
            val cx = (wT * 635).toLong()
            val cy = (cx.toDouble() * im.h / im.w).toLong()
            return "<w:p>${pPr(align ?: b.str("align") ?: "center", null, null, null, null, ctx, ctx.size)}${drawing(addMedia(im.jpeg), cx, cy)}</w:p>"
        }

        fun tableXml(t: JSONObject, ctx: Ctx): String {
            val ra = t.arr("rows")
            val rows = (0 until ra.length()).mapNotNull { ra.optJSONArray(it) }
            if (rows.isEmpty()) return ""
            fun cellOf(v: Any?): JSONObject = (v as? JSONObject) ?: JSONObject().put("paras", JSONArray().put(JSONObject().put("text", if (v == null || v == JSONObject.NULL) "" else v.toString())))
            fun spanOf(c: JSONObject) = max(1, num(c.o("span"), 1.0, 60.0, 1.0).roundToInt())
            val n = max(1, rows.maxOf { r -> (0 until r.length()).sumOf { spanOf(cellOf(r.opt(it))) } })
            val wa = t.arr("widths")
            val ws = if (wa.length() == n) (0 until n).map { num(wa.opt(it), 1.0, 100.0, 1.0) } else List(n) { 1.0 }
            val tot = ws.sum()
            val tw = ctx.tw * num(t.o("width"), 10.0, 100.0, 100.0) / 100.0
            val gw = ws.map { max(150, (tw * it / tot).roundToInt()) }
            val bd = if (t.o("border") == false || t.str("border") == "false") "none" else "single"
            val sb = StringBuilder("<w:tbl><w:tblPr><w:tblW w:w=\"${gw.sum()}\" w:type=\"dxa\"/><w:jc w:val=\"center\"/><w:tblBorders>")
            for (s in listOf("top", "left", "bottom", "right", "insideH", "insideV")) sb.append("<w:$s w:val=\"$bd\" w:sz=\"4\" w:space=\"0\" w:color=\"000000\"/>")
            sb.append("</w:tblBorders><w:tblLayout w:type=\"fixed\"/><w:tblCellMar><w:left w:w=\"70\" w:type=\"dxa\"/><w:right w:w=\"70\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr><w:tblGrid>")
            gw.forEach { sb.append("<w:gridCol w:w=\"$it\"/>") }
            sb.append("</w:tblGrid>")
            val cctx = ctx.copy(sect = "")
            for (r in rows) {
                sb.append("<w:tr>")
                var col = 0
                for (i in 0 until r.length()) {
                    val c = cellOf(r.opt(i))
                    val sp = min(spanOf(c), n - col)
                    if (sp <= 0) break
                    val w = gw.subList(col, col + sp).sum()
                    col += sp
                    var pr = "<w:tcW w:w=\"$w\" w:type=\"dxa\"/>" + (if (sp > 1) "<w:gridSpan w:val=\"$sp\"/>" else "") +
                        (if (truthy(c.o("cont"))) "<w:vMerge/>" else if (num(c.o("rowspan"), 1.0, 99.0, 1.0) > 1) "<w:vMerge w:val=\"restart\"/>" else "")
                    val f = hex(c.o("fill"))
                    if (f != null && f != "FFFFFF") pr += "<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"$f\"/>"
                    pr += "<w:vAlign w:val=\"${when (c.str("valign")) { "center" -> "center"; "bottom" -> "bottom"; else -> "top" }}\"/>"
                    val inner = StringBuilder()
                    if (!truthy(c.o("cont"))) {
                        val pa = c.optJSONArray("paras")
                        val paras = if (pa != null) (0 until pa.length()).map { pa.optJSONObject(it) ?: JSONObject().put("text", pa.opt(it)?.toString() ?: "") }
                        else if (c.has("runs") || c.has("text")) listOf(JSONObject().apply { c.optJSONArray("runs")?.let { put("runs", it) }; c.str("text")?.let { put("text", it) } })
                        else emptyList()
                        for (p in paras) inner.append(paraXml(p, cctx.copy(tw = w, fit = true), c.str("align")))
                        c.optJSONObject("img")?.let { inner.append(imgPara(it, cctx, w - 140, it.str("align") ?: c.str("align"))) }
                    }
                    sb.append("<w:tc><w:tcPr>$pr</w:tcPr>${if (inner.isEmpty()) "<w:p/>" else inner}</w:tc>")
                }
                if (col < n) sb.append("<w:tc><w:tcPr><w:tcW w:w=\"${gw.subList(col, n).sum()}\" w:type=\"dxa\"/>${if (n - col > 1) "<w:gridSpan w:val=\"${n - col}\"/>" else ""}</w:tcPr><w:p/></w:tc>")
                sb.append("</w:tr>")
            }
            return sb.append("</w:tbl>").toString()
        }

        fun sectOf(d: JSONObject): Sect {
            val land = d.str("orientation") == "landscape"
            val pw = if (land) 16838 else 11906
            val ph = if (land) 11906 else 16838
            val ma = d.arr("margins")
            val m = if (ma.length() == 4) (0 until 4).map { (num(ma.opt(it), .5, 5.0, 2.0) * 567).roundToInt() } else listOf(1134, 1134, 1134, 1701)
            return Sect(pw, ph, m, pw - m[1] - m[3],
                "<w:sectPr><w:pgSz w:w=\"$pw\" w:h=\"$ph\"${if (land) " w:orient=\"landscape\"" else ""}/><w:pgMar w:top=\"${m[0]}\" w:right=\"${m[1]}\" w:bottom=\"${m[2]}\" w:left=\"${m[3]}\" w:header=\"567\" w:footer=\"567\" w:gutter=\"0\"/></w:sectPr>")
        }

        fun run(): ByteArray {
            val out = StringBuilder()
            var lastSect = sectOf(first).xml
            for (i in pages.indices) {
                val d = data.getOrNull(i) ?: JSONObject().put("blocks", JSONArray())
                val s = sectOf(d)
                val ctx = Ctx(s.pw, s.tw, num(d.o("size"), 7.0, 24.0, base), num(d.o("line"), 1.0, 2.5, 1.15), "", false, pages[i])
                for (b in d.arr("blocks").objs()) {
                    when (b.str("t")) {
                        "table" -> out.append(tableXml(b, ctx)).append("<w:p>${pPr(null, null, null, null, null, ctx, 4.0)}</w:p>")
                        "img" -> out.append(imgPara(b, ctx, ctx.tw, null))
                        "hr" -> out.append(hrXml(b, ctx))
                        else -> out.append(paraXml(b, ctx))
                    }
                }
                val last = i == pages.size - 1 && !withOrig
                if (!last) out.append("<w:p>${pPr(null, null, null, null, null, ctx.copy(sect = s.xml), 4.0)}</w:p>") else lastSect = s.xml
            }
            if (withOrig) {
                val s = sectOf(JSONObject())
                val ctx = Ctx(s.pw, s.tw, 10.0, 1.0, "", false, null)
                out.append("<w:p>${pPr("center", null, null, null, null, ctx, 11.0)}${runXml(JSONObject().put("text", "Ảnh gốc để đối chiếu").put("i", 1), null, 11.0)}</w:p>")
                for ((i, p) in pages.withIndex()) {
                    val maxH = (s.ph - s.m[0] - s.m[2] - 900).toLong() * 635
                    val cx0 = s.tw.toLong() * 635
                    var cx = cx0
                    var cy = cx0 * p.height / max(1, p.width)
                    if (cy > maxH) { cy = maxH; cx = maxH * p.width / max(1, p.height) }
                    out.append("<w:p>${pPr("center", null, null, null, null, ctx, 10.0, if (i > 0) "<w:pageBreakBefore/>" else "")}${drawing(addMedia(p.jpeg()), cx, cy)}</w:p>")
                }
                lastSect = s.xml
            }
            val W = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\""
            val doc = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><w:document $W xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:pic=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><w:body>$out$lastSect</w:body></w:document>"
            val f = xe(font)
            val bs = (base * 2).roundToInt()
            val styles = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><w:styles $W><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"$f\" w:hAnsi=\"$f\" w:eastAsia=\"$f\" w:cs=\"$f\"/><w:sz w:val=\"$bs\"/><w:szCs w:val=\"$bs\"/><w:lang w:val=\"vi-VN\"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after=\"0\" w:line=\"276\" w:lineRule=\"auto\"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/><w:qFormat/></w:style><w:style w:type=\"table\" w:default=\"1\" w:styleId=\"TableNormal\"><w:name w:val=\"Normal Table\"/><w:tblPr><w:tblInd w:w=\"0\" w:type=\"dxa\"/><w:tblCellMar><w:top w:w=\"0\" w:type=\"dxa\"/><w:left w:w=\"108\" w:type=\"dxa\"/><w:bottom w:w=\"0\" w:type=\"dxa\"/><w:right w:w=\"108\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr></w:style></w:styles>"
            val R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            val rels = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rIdS\" Type=\"$R/styles\" Target=\"styles.xml\"/>" +
                media.indices.joinToString("") { "<Relationship Id=\"rIdM${it + 1}\" Type=\"$R/image\" Target=\"media/image${it + 1}.jpeg\"/>" } + "</Relationships>"
            val files = arrayListOf(
                "[Content_Types].xml" to "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Default Extension=\"jpeg\" ContentType=\"image/jpeg\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/></Types>".utf8(),
                "_rels/.rels" to "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$R/officeDocument\" Target=\"word/document.xml\"/></Relationships>".utf8(),
                "word/document.xml" to doc.utf8(),
                "word/styles.xml" to styles.utf8(),
                "word/_rels/document.xml.rels" to rels.utf8()
            )
            media.forEachIndexed { i, m -> files.add("word/media/image${i + 1}.jpeg" to m) }
            return zip(files)
        }
    }
}

// ---------------------------------------------------------------- .xlsx

object Xlsx {
    private val BUILTIN_FMT = mapOf("0" to 1, "0.00" to 2, "#,##0" to 3, "#,##0.00" to 4, "0%" to 9, "0.00%" to 10)

    fun colName(i0: Int): String {
        var s = ""
        var i = i0 + 1
        while (i > 0) { val m = (i - 1) % 26; s = ('A' + m) + s; i = (i - 1) / 26 }
        return s
    }

    private class Shape(val rows: List<JSONObject>, val n: Int, val merges: List<IntArray>)

    private fun shape(d: JSONObject): Shape {
        val ra = d.arr("rows")
        val rows = (0 until ra.length()).map { i ->
            val v = ra.opt(i)
            when (v) { is JSONArray -> JSONObject().put("c", v); is JSONObject -> v; else -> JSONObject().put("c", JSONArray()) }
        }
        val n = max(1, max(d.arr("cols").length(), rows.maxOfOrNull { it.arr("c").length() } ?: 0))
        val ma = d.arr("merges")
        val merges = (0 until ma.length()).mapNotNull { i ->
            val m = ma.optJSONArray(i) ?: return@mapNotNull null
            if (m.length() != 4) return@mapNotNull null
            val v = IntArray(4) { k -> num(m.opt(k), -1.0, 1e6, -1.0).roundToInt() }
            if (v.all { it >= 0 } && v[2] >= v[0] && v[3] >= v[1] && (v[2] > v[0] || v[3] > v[1]) && v[2] < rows.size + 50 && v[3] < n) v else null
        }
        return Shape(rows, n, merges)
    }

    fun build(data: List<JSONObject?>): ByteArray {
        val fonts = ArrayList<String>()
        val fills = arrayListOf("<fill><patternFill patternType=\"none\"/></fill>", "<fill><patternFill patternType=\"gray125\"/></fill>")
        val borders = arrayListOf("<border><left/><right/><top/><bottom/><diagonal/></border>")
        val fmts = ArrayList<String>()
        val xfs = ArrayList<String>()
        fun idx(a: ArrayList<String>, s: String): Int { var i = a.indexOf(s); if (i < 0) { a.add(s); i = a.size - 1 }; return i }
        val first = data.firstOrNull { it != null } ?: JSONObject()
        val dfont = fontOf(first.o("font"), "Times New Roman")
        val dsize = num(first.o("size"), 6.0, 36.0, 12.0)
        fun fnum(v: Double) = if (v == v.roundToInt().toDouble()) v.roundToInt().toString() else v.toString()
        fonts.add("<font><sz val=\"${fnum(dsize)}\"/><name val=\"${xe(dfont)}\"/></font>")
        xfs.add("<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>")

        fun style(c: JSONObject, font: String, size: Double): Int {
            val col = hex(c.o("color"))
            val fo = idx(fonts, "<font>${if (truthy(c.o("b"))) "<b/>" else ""}${if (truthy(c.o("i"))) "<i/>" else ""}${if (truthy(c.o("u"))) "<u/>" else ""}<sz val=\"${fnum(num(c.o("size"), 6.0, 48.0, size))}\"/>${if (col != null && col != "000000") "<color rgb=\"FF$col\"/>" else ""}<name val=\"${xe(font)}\"/></font>")
            val fl = hex(c.o("fill"))
            val fi = if (fl != null && fl != "FFFFFF") idx(fills, "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF$fl\"/><bgColor indexed=\"64\"/></patternFill></fill>") else 0
            val bd = (c.str("bd") ?: "").lowercase()
            fun side(k: Char, n: String) = if (bd.contains(k)) "<$n style=\"thin\"><color auto=\"1\"/></$n>" else "<$n/>"
            val bi = if (bd.isNotEmpty()) idx(borders, "<border>${side('l', "left")}${side('r', "right")}${side('t', "top")}${side('b', "bottom")}<diagonal/></border>") else 0
            var nf = 0
            val f = c.str("f")
            if (truthy(c.o("n")) && !f.isNullOrEmpty()) { val ff = f.take(60); nf = BUILTIN_FMT[ff] ?: (164 + idx(fmts, ff)) }
            val h = when (c.str("align")) { "left", "center", "right", "justify" -> c.str("align"); else -> null }
            val v = when (c.str("valign")) { "top", "bottom" -> c.str("valign"); else -> "center" }
            val al = "<alignment${if (h != null) " horizontal=\"$h\"" else ""} vertical=\"$v\"${if (truthy(c.o("wrap"))) " wrapText=\"1\"" else ""}/>"
            return idx(xfs, "<xf numFmtId=\"$nf\" fontId=\"$fo\" fillId=\"$fi\" borderId=\"$bi\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyNumberFormat=\"1\" applyAlignment=\"1\">$al</xf>")
        }

        val used = HashSet<String>()
        val sheets = data.mapIndexed { si, d0 ->
            val d = d0 ?: JSONObject()
            val sh = shape(d)
            val font = fontOf(d.o("font"), dfont)
            val size = num(d.o("size"), 6.0, 36.0, dsize)
            val grid = sh.rows.map { r ->
                val ca = r.arr("c")
                (0 until ca.length()).map { i -> val v = ca.opt(i); (v as? JSONObject) ?: if (v == null || v == JSONObject.NULL) JSONObject() else JSONObject().put("v", v) }.toMutableList()
            }.toMutableList()
            val st = grid.map { r -> r.map { c -> if (c.length() > 0) style(c, font, size) else 0 }.toMutableList() }.toMutableList()
            for (m in sh.merges) {
                val s = st.getOrNull(m[0])?.getOrNull(m[1]) ?: 0
                if (s == 0) continue
                for (r in m[0]..m[2]) {
                    while (grid.size <= r) { grid.add(mutableListOf()); st.add(mutableListOf()) }
                    for (c in m[1]..m[3]) {
                        while (st[r].size <= c) { st[r].add(0); grid[r].add(JSONObject()) }
                        if (st[r][c] == 0) st[r][c] = s
                    }
                }
            }
            val sd = StringBuilder()
            for (ri in grid.indices) {
                val r = sh.rows.getOrNull(ri) ?: JSONObject()
                val ht = num(r.o("h"), 0.0, 400.0, 0.0)
                sd.append("<row r=\"${ri + 1}\"${if (ht > 0) " ht=\"${fnum(ht)}\" customHeight=\"1\"" else ""}>")
                for (ci in 0 until max(sh.n, st[ri].size)) {
                    val c = grid[ri].getOrNull(ci) ?: JSONObject()
                    val s = st[ri].getOrNull(ci) ?: 0
                    val ref = colName(ci) + (ri + 1)
                    val v = c.o("v")
                    val dv = num(v, -1e300, 1e300, Double.NaN)
                    if (truthy(c.o("n")) && v != null && v.toString().isNotBlank() && !dv.isNaN()) sd.append("<c r=\"$ref\" s=\"$s\"><v>${if (dv == Math.rint(dv) && kotlin.math.abs(dv) < 1e15) dv.toLong().toString() else dv.toString()}</v></c>")
                    else if (v == null || v.toString().isEmpty()) { if (s != 0) sd.append("<c r=\"$ref\" s=\"$s\"/>") }
                    else sd.append("<c r=\"$ref\" s=\"$s\" t=\"inlineStr\"><is><t xml:space=\"preserve\">${xe(v.toString())}</t></is></c>")
                }
                sd.append("</row>")
            }
            val cols = d.arr("cols")
            val colXml = if (cols.length() > 0) "<cols>" + (0 until cols.length()).joinToString("") { "<col min=\"${it + 1}\" max=\"${it + 1}\" width=\"${fnum(num(cols.opt(it), 1.0, 150.0, 10.0))}\" customWidth=\"1\"/>" } + "</cols>" else ""
            val fr = num(d.o("freeze"), 0.0, 20.0, 0.0).roundToInt()
            val pane = if (fr > 0) "<pane ySplit=\"$fr\" topLeftCell=\"A${fr + 1}\" activePane=\"bottomLeft\" state=\"frozen\"/>" else ""
            var name = (d.str("name") ?: "").replace(Regex("[\\[\\]:*?/\\\\]"), " ").trim().take(28).ifEmpty { "Trang ${si + 1}" }
            while (!used.add(name.lowercase())) name = name.take(25) + " " + (si + 1)
            val mergeXml = if (sh.merges.isNotEmpty()) "<mergeCells count=\"${sh.merges.size}\">" + sh.merges.joinToString("") { "<mergeCell ref=\"${colName(it[1])}${it[0] + 1}:${colName(it[3])}${it[2] + 1}\"/>" } + "</mergeCells>" else ""
            name to "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheetPr><pageSetUpPr fitToPage=\"1\"/></sheetPr><sheetViews><sheetView workbookViewId=\"0\">$pane</sheetView></sheetViews><sheetFormatPr defaultRowHeight=\"15\"/>$colXml<sheetData>$sd</sheetData>$mergeXml<pageMargins left=\"0.5\" right=\"0.5\" top=\"0.6\" bottom=\"0.6\" header=\"0.3\" footer=\"0.3\"/><pageSetup paperSize=\"9\" orientation=\"${if (sh.n > 8) "landscape" else "portrait"}\" fitToWidth=\"1\" fitToHeight=\"0\"/></worksheet>"
        }
        val R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        val styles = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">" +
            (if (fmts.isNotEmpty()) "<numFmts count=\"${fmts.size}\">" + fmts.withIndex().joinToString("") { "<numFmt numFmtId=\"${164 + it.index}\" formatCode=\"${xe(it.value)}\"/>" } + "</numFmts>" else "") +
            "<fonts count=\"${fonts.size}\">${fonts.joinToString("")}</fonts><fills count=\"${fills.size}\">${fills.joinToString("")}</fills><borders count=\"${borders.size}\">${borders.joinToString("")}</borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"${xfs.size}\">${xfs.joinToString("")}</cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>"
        val files = arrayListOf(
            "[Content_Types].xml" to ("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>" +
                sheets.indices.joinToString("") { "<Override PartName=\"/xl/worksheets/sheet${it + 1}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>" } + "</Types>").utf8(),
            "_rels/.rels" to "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"$R/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>".utf8(),
            "xl/workbook.xml" to ("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"$R\"><sheets>" +
                sheets.withIndex().joinToString("") { "<sheet name=\"${xe(it.value.first)}\" sheetId=\"${it.index + 1}\" r:id=\"rId${it.index + 1}\"/>" } + "</sheets></workbook>").utf8(),
            "xl/_rels/workbook.xml.rels" to ("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" +
                sheets.indices.joinToString("") { "<Relationship Id=\"rId${it + 1}\" Type=\"$R/worksheet\" Target=\"worksheets/sheet${it + 1}.xml\"/>" } + "<Relationship Id=\"rIdS\" Type=\"$R/styles\" Target=\"styles.xml\"/></Relationships>").utf8(),
            "xl/styles.xml" to styles.utf8()
        )
        sheets.forEachIndexed { i, s -> files.add("xl/worksheets/sheet${i + 1}.xml" to s.second.utf8()) }
        return zip(files)
    }
}
