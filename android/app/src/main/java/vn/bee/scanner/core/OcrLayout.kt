package vn.bee.scanner.core

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Một chữ (từ) máy đọc được, toạ độ tính bằng điểm ảnh của trang. */
class OcrWord(val text: String, val l: Float, val t: Float, val r: Float, val b: Float)
/** Một dòng chữ. */
class OcrLine(val text: String, val l: Float, val t: Float, val r: Float, val b: Float, val words: List<OcrWord> = emptyList())
/** Một khối chữ (thường là một đoạn). */
class OcrBlock(val lines: List<OcrLine>)

/**
 * Dựng bố cục Word / Excel từ chữ mà máy đọc được trong máy (không cần mạng, không cần khoá).
 * Không đoán được chữ đậm, khung bảng hay chữ ký chính xác như Claude, nhưng giữ đúng chữ, thứ tự, căn lề và cột.
 */
object OcrLayout {
    private const val PAGE_PT = 595.0 // bề ngang trang A4 tính bằng pt
    private const val TEXT_CM = 16.5

    private fun median(v: List<Double>, d: Double) = if (v.isEmpty()) d else v.sorted()[v.size / 2]

    private fun letters(s: String) = s.filter { it.isLetter() }
    private fun isCaps(s: String) = letters(s).let { it.length >= 3 && it == it.uppercase() && it != it.lowercase() }

    // ------------------------------------------------------------ Word

    fun word(blocks0: List<OcrBlock>, w: Int, h: Int): JSONObject {
        val pw = max(1, w).toDouble()
        val blocks = blocks0.filter { it.lines.isNotEmpty() }
        val out = JSONObject().put("orientation", if (w > h * 1.1) "landscape" else "portrait").put("font", "Times New Roman").put("line", 1.15)
        if (blocks.isEmpty()) return out.put("blocks", JSONArray())

        val lineH = blocks.flatMap { b -> b.lines.map { (it.b - it.t) / pw } }
        val body = sizeOf(median(lineH, .02))
        out.put("size", body)

        class B(val blk: OcrBlock) {
            val l = blk.lines.minOf { it.l } / pw
            val r = blk.lines.maxOf { it.r } / pw
            val t = blk.lines.minOf { it.t } / pw
            val b = blk.lines.maxOf { it.b } / pw
        }
        val bs = blocks.map { B(it) }.sortedBy { it.t }
        val minL = bs.minOf { it.l }
        val maxR = bs.maxOf { it.r }
        val tw = max(.2, maxR - minL)
        out.put("margins", JSONArray(listOf(2.0, cm(1 - maxR), 2.0, cm(minL))))

        // Gom các khối nằm cạnh nhau trên cùng một hàng (vd. phần đầu công văn hai cột, khối chữ ký).
        val bands = ArrayList<MutableList<B>>()
        for (b in bs) {
            val band = bands.lastOrNull()
            val fits = band != null && band.none { o -> b.l < o.r && o.l < b.r } && band.any { o ->
                val ov = min(b.b, o.b) - max(b.t, o.t)
                ov > .4 * min(b.b - b.t, o.b - o.t) || abs(b.t - o.t) < .012
            }
            if (fits) band!!.add(b) else bands.add(mutableListOf(b))
        }

        val res = JSONArray()
        var prevB = bs.first().t
        for (band in bands) {
            val top = band.minOf { it.t }
            val before = ((top - prevB) * PAGE_PT - 4).let { if (it > 3) min(36.0, it).roundToInt() else 0 }
            prevB = band.maxOf { it.b }
            if (band.size == 1) {
                val p = para(band[0].blk, pw, minL, tw, body, band[0].l, band[0].r, false)
                if (before > 0) p.put("before", before)
                res.put(p)
            } else {
                val cols = band.sortedBy { it.l }
                val edges = cols.mapIndexed { i, c -> if (i == 0) minL else (cols[i - 1].r + c.l) / 2 } + maxR
                val widths = JSONArray(cols.indices.map { i -> max(5.0, (edges[i + 1] - edges[i]) / tw * 100).roundToInt() })
                val row = JSONArray(cols.mapIndexed { i, c ->
                    val p = para(c.blk, pw, edges[i], edges[i + 1] - edges[i], body, c.l, c.r, true)
                    JSONObject().put("paras", JSONArray().put(p))
                })
                val t = JSONObject().put("t", "table").put("border", false).put("widths", widths).put("rows", JSONArray().put(row))
                if (before > 0) res.put(JSONObject().put("t", "p").put("before", before).put("runs", JSONArray()))
                res.put(t)
            }
        }
        return out.put("blocks", res)
    }

    private fun sizeOf(lineFrac: Double): Double {
        val s = lineFrac * PAGE_PT / 1.3
        return (min(28.0, max(8.0, s)) * 2).roundToInt() / 2.0
    }

    private fun cm(frac: Double) = ((min(5.0, max(.5, frac * 21.0))) * 10).roundToInt() / 10.0

    private fun para(blk: OcrBlock, pw: Double, areaL: Double, areaW: Double, body: Double, l: Double, r: Double, inCell: Boolean): JSONObject {
        val lines = blk.lines
        val sz = sizeOf(median(lines.map { (it.b - it.t) / pw }, .02))
        val sb = StringBuilder()
        for ((i, ln) in lines.withIndex()) {
            sb.append(ln.text)
            if (i < lines.size - 1) {
                // Dòng ngắn hẳn so với khối là xuống dòng thật; còn lại chỉ là chữ tràn sang dòng sau.
                val nx = lines[i + 1]
                val brk = ln.r / pw < r - .12 * (r - l) || nx.l / pw > l + .08 * (r - l) + .01 || isCaps(ln.text) != isCaps(nx.text)
                sb.append(if (brk) "\n" else " ")
            }
        }
        val text = sb.toString()
        val center = (l + r) / 2
        val areaC = areaL + areaW / 2
        val wide = (r - l) / areaW
        // Các dòng dài ngắn khác nhau nhưng thẳng tâm với nhau: chữ căn giữa (vd. Quốc hiệu, tên cơ quan).
        val centers = lines.map { (it.l + it.r) / 2.0 / pw }
        val lw = lines.map { (it.r - it.l) / pw }
        val stacked = lines.size >= 2 && centers.max() - centers.min() < .015 && lw.max() - lw.min() > .03
        val align = when {
            stacked -> "center"
            abs(center - areaC) < .05 * areaW + .01 && (wide < .9 || lines.size == 1) && l - areaL > .03 -> "center"
            areaL + areaW - r < .03 && l - areaL > .35 * areaW -> "right"
            lines.size > 2 && wide > .85 -> "justify"
            else -> "left"
        }
        val p = JSONObject().put("t", "p").put("align", align)
        if (align == "left" || align == "justify") {
            val left = (l - areaL) / areaW * TEXT_CM * (if (inCell) areaW else 1.0)
            if (left > .4) p.put("left", (left * 10).roundToInt() / 10.0)
            if (lines.size > 1) {
                val ind = (lines[0].l / pw - l) / areaW * TEXT_CM
                if (ind > .4) p.put("indent", (min(3.0, ind) * 10).roundToInt() / 10.0)
            }
        }
        if (abs(sz - body) / body > .15) p.put("size", sz)
        val run = JSONObject().put("text", text)
        if (isCaps(text) && text.length < 120) run.put("b", 1)
        return p.put("runs", JSONArray().put(run))
    }

    // ------------------------------------------------------------ Excel

    private class Seg(val text: String, val l: Double, val r: Double, val cy: Double)

    fun sheet(blocks: List<OcrBlock>, w: Int, h: Int, name: String): JSONObject {
        val pw = max(1, w).toDouble()
        val lines = blocks.flatMap { it.lines }
        val out = JSONObject().put("name", name).put("font", "Times New Roman").put("size", 12)
        if (lines.isEmpty()) return out.put("rows", JSONArray())
        val lh = median(lines.map { (it.b - it.t).toDouble() }, 20.0)

        // Tách một dòng thành nhiều ô ở chỗ có khoảng trống lớn giữa hai chữ.
        val segs = ArrayList<Seg>()
        for (ln in lines) {
            val cy = (ln.t + ln.b) / 2.0
            val ws = ln.words.sortedBy { it.l }
            if (ws.size < 2) { segs.add(Seg(ln.text, ln.l / pw, ln.r / pw, cy)); continue }
            var cur = mutableListOf(ws[0])
            for (i in 1 until ws.size) {
                if (ws[i].l - cur.last().r > 1.3 * lh) { segs.add(Seg(cur.joinToString(" ") { it.text }, cur.first().l / pw, cur.last().r / pw, cy)); cur = mutableListOf() }
                cur.add(ws[i])
            }
            segs.add(Seg(cur.joinToString(" ") { it.text }, cur.first().l / pw, cur.last().r / pw, cy))
        }

        // Hàng: các ô có tâm gần nhau theo chiều dọc.
        val rows = ArrayList<MutableList<Seg>>()
        for (s in segs.sortedBy { it.cy }) {
            val row = rows.lastOrNull()
            if (row != null && abs(row.map { it.cy }.average() - s.cy) < .55 * lh) row.add(s) else rows.add(mutableListOf(s))
        }
        rows.forEach { it.sortBy { s -> s.l } }

        // Cột: gom mép trái của các ô ở những hàng có từ hai ô trở lên.
        val lefts = rows.filter { it.size >= 2 }.flatMap { r -> r.map { it.l } }.sorted()
        val anchors = ArrayList<Double>()
        val counts = ArrayList<Int>()
        for (x in lefts) {
            if (anchors.isNotEmpty() && x - anchors.last() < .03) {
                val k = anchors.size - 1
                anchors[k] = (anchors[k] * counts[k] + x) / (counts[k] + 1); counts[k]++
            } else { anchors.add(x); counts.add(1) }
        }
        val keep = anchors.indices.filter { counts[it] >= 2 || anchors.size <= 3 }.map { anchors[it] }
        val cols = if (keep.isEmpty()) listOf(segs.minOf { it.l }) else keep
        val n = cols.size
        val right = segs.maxOf { it.r }

        val outRows = JSONArray()
        val merges = JSONArray()
        var tableRows = 0
        rows.forEachIndexed { ri, row ->
            val cells = Array(n) { JSONObject() }
            val mid = (cols[0] + right) / 2
            if (row.size == 1 && n > 1 && ((row[0].r - row[0].l) > (right - cols[0]) * .45 || abs((row[0].l + row[0].r) / 2 - mid) < .06)) {
                // Một dòng dài một mình (tiêu đề, ghi chú): gộp qua mọi cột.
                val s = row[0]
                val c = (s.l + s.r) / 2
                val al = if (abs(c - mid) < .06) "center" else if (s.l > mid) "right" else "left"
                cells[0] = cell(s.text).put("align", al).apply { if (isCaps(s.text)) put("b", 1) }
                merges.put(JSONArray(listOf(ri, 0, ri, n - 1)))
            } else {
                for (s in row) {
                    // Ô thuộc cột có khoảng chứa tâm của nó (số thường căn phải nên không dựa vào mép trái).
                    val c = (s.l + min(s.r, s.l + .25)) / 2
                    var k = 0
                    for (i in cols.indices) if (cols[i] - .02 <= c) k = i
                    val prev = cells[k].optString("v", "")
                    cells[k] = if (prev.isEmpty()) cell(s.text) else cell("$prev ${s.text}")
                }
                if (row.size >= 2) { tableRows++; cells.forEach { it.put("bd", "tlbr") } }
            }
            outRows.put(JSONObject().put("c", JSONArray(cells.toList())))
        }
        val widths = cols.indices.map { i ->
            val end = if (i + 1 < n) cols[i + 1] else right
            (max(4.0, min(80.0, (end - cols[i]) * 120)) * 10).roundToInt() / 10.0
        }
        out.put("cols", JSONArray(widths)).put("rows", outRows)
        if (merges.length() > 0) out.put("merges", merges)
        if (tableRows == 0) outRows.objs().forEach { r -> r.arr("c").objs().forEach { it.remove("bd") } }
        return out
    }

    /** Ô Excel: số kiểu Việt Nam (1.250.000 hay 12,5) thành số thật; mã, số điện thoại, ngày giữ nguyên chữ. */
    fun cell(text0: String): JSONObject {
        val text = text0.trim()
        val c = JSONObject().put("v", text)
        val t = text.replace(" ", "")
        if (t.length > 1 && t.startsWith("0") && !t.startsWith("0,")) return c
        if (Regex("^-?\\d{1,3}(\\.\\d{3})+$").matches(t)) return c.put("v", t.replace(".", "").toLong()).put("n", 1).put("f", "#,##0")
        if (Regex("^-?\\d{1,3}(\\.\\d{3})*,\\d+$").matches(t)) {
            val dec = t.substringAfter(',').length
            return c.put("v", t.replace(".", "").replace(',', '.').toDouble()).put("n", 1).put("f", if (t.contains('.')) "#,##0." + "0".repeat(dec) else "0." + "0".repeat(dec))
        }
        if (Regex("^-?\\d{1,9}$").matches(t)) return c.put("v", t.toLong()).put("n", 1)
        if (Regex("^-?\\d{1,3}(\\.\\d{3})*%$").matches(t) || Regex("^-?\\d+,\\d+%$").matches(t)) {
            val v = t.removeSuffix("%").replace(".", "").replace(',', '.').toDouble() / 100
            return c.put("v", v).put("n", 1).put("f", if (t.contains(',')) "0.00%" else "0%")
        }
        return c
    }
}
