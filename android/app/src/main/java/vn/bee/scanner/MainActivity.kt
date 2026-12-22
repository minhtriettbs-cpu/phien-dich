package vn.bee.scanner

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.provider.DocumentsContract
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

/**
 * BeeScanner cho Android: quét giấy tờ bằng máy quét của Google (tự tìm mép, tự chụp, nhiều trang),
 * giữ nguyên độ nét, rồi lưu vào Google Drive, chia sẻ, hoặc lưu vào một thư mục trong máy.
 * Không cần Claude, không cần đăng nhập.
 */
class MainActivity : ComponentActivity() {

    private val brand = Color.parseColor("#FF5A1F")
    private val ink = Color.parseColor("#1A1A1A")
    private val muted = Color.parseColor("#6B6B6B")
    private val soft = Color.parseColor("#F3EFEC")

    private val io = Executors.newSingleThreadExecutor()
    private val docsDir by lazy { File(filesDir, "docs").apply { mkdirs() } }

    // Tài liệu vừa quét
    private var pages: List<Uri> = emptyList()
    private var pdfUri: Uri? = null
    private var fmt = "pdf" // pdf, jpg, docx, xlsx
    private var withOrig = false
    private var made: Pair<String, List<File>>? = null
    private var officeCache: Pair<String, ByteArray>? = null
    private val prefs by lazy { getSharedPreferences("bee", MODE_PRIVATE) }
    private var apiKey: String?
        get() = if (apiKeyOff) null else prefs.getString("claude_key", null)?.takeIf { it.isNotBlank() }
        set(v) { prefs.edit().putString("claude_key", v).apply() }
    private var pendingFolderSave: List<File> = emptyList()

    private lateinit var docPanel: LinearLayout
    private lateinit var nameField: EditText
    private lateinit var pageInfo: TextView
    private lateinit var thumbs: LinearLayout
    private lateinit var recentList: LinearLayout
    private lateinit var officeBox: LinearLayout
    private lateinit var officeNote: TextView
    private lateinit var origBox: CheckBox

    private val scanLauncher = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { res ->
        if (res.resultCode != RESULT_OK) return@registerForActivityResult
        val result = GmsDocumentScanningResult.fromActivityResultIntent(res.data) ?: return@registerForActivityResult
        pages = result.pages?.map { it.imageUri } ?: emptyList()
        pdfUri = result.pdf?.uri
        made = null
        officeCache = null
        nameField.setText("Tài liệu " + SimpleDateFormat("yyyy-MM-dd HH.mm", Locale.US).format(Date()))
        showDoc()
    }

    private val folderLauncher = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { tree ->
        val files = pendingFolderSave
        pendingFolderSave = emptyList()
        if (tree != null && files.isNotEmpty()) writeToFolder(tree, files)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = brand
        setContentView(buildUi())
        refreshRecent()
    }

    // ---------------------------------------------------------------- giao diện

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun rounded(color: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(2), stroke)
    }

    private fun text(s: String, size: Float, color: Int = ink, bold: Boolean = false) = TextView(this).apply {
        text = s
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun button(label: String, primary: Boolean, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 16f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(if (primary) Color.WHITE else ink)
        background = if (primary) rounded(ink, 28) else rounded(Color.WHITE, 28, Color.parseColor("#DDDDDD"))
        minHeight = dp(52)
        setPadding(dp(18), 0, dp(18), 0)
        setOnClickListener { onClick() }
    }

    private fun full(v: View, top: Int = 0) = v.also {
        it.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(top) }
    }

    private fun buildUi(): View {
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }

        // Phần đầu màu cam
        val band = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(brand)
            setPadding(dp(20), dp(24), dp(20), dp(26))
        }
        band.addView(text("BeeScanner", 34f, ink, true))
        band.addView(full(text("Quét giấy tờ nét, nhiều trang, lưu thẳng vào Google Drive.", 16f, ink), 4))
        band.addView(full(Button(this).apply {
            text = "Quét giấy tờ"
            isAllCaps = false
            textSize = 20f
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(Color.WHITE)
            background = rounded(ink, 34)
            minHeight = dp(68)
            setOnClickListener { startScan() }
        }, 20))
        band.addView(full(text("Máy tự tìm mép giấy và tự chụp. Lật trang liên tục, xong bấm Lưu. Có thể chọn ảnh có sẵn trong máy quét.", 14f, ink), 10))
        root.addView(band)

        // Tài liệu vừa quét
        docPanel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(16))
            background = rounded(Color.WHITE, 18)
            visibility = View.GONE
        }
        docPanel.addView(text("Tài liệu vừa quét", 20f, ink, true))
        pageInfo = text("", 14f, muted)
        docPanel.addView(full(pageInfo, 2))
        nameField = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT
            textSize = 16f
            hint = "Tên tài liệu"
            setSingleLine()
            setOnFocusChangeListener { _, _ -> made = null }
        }
        docPanel.addView(full(nameField, 8))
        val formats = RadioGroup(this).apply { orientation = RadioGroup.VERTICAL }
        val choices = listOf("pdf" to "Một tệp PDF", "jpg" to "Mỗi trang một ảnh JPG", "docx" to "Word (sửa được chữ)", "xlsx" to "Excel (bảng tính)")
        val ids = HashMap<Int, String>()
        for ((k, label) in choices) {
            val rb = RadioButton(this).apply { text = label; id = View.generateViewId(); textSize = 15f; isChecked = k == "pdf" }
            ids[rb.id] = k
            formats.addView(rb)
        }
        formats.setOnCheckedChangeListener { _, checked -> fmt = ids[checked] ?: "pdf"; made = null; showOffice() }
        docPanel.addView(full(formats, 4))
        officeBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(12))
            background = rounded(soft, 12)
            visibility = View.GONE
        }
        officeNote = text("", 14f, ink)
        officeBox.addView(full(officeNote))
        origBox = CheckBox(this).apply {
            text = "Thêm ảnh gốc ở cuối file Word để đối chiếu"
            textSize = 14f
            setOnCheckedChangeListener { _, c -> withOrig = c; made = null }
        }
        officeBox.addView(full(origBox, 4))
        officeBox.addView(full(small("Khoá Claude…") { keyDialog() }.apply { layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(38)) }, 6))
        docPanel.addView(full(officeBox, 8))
        thumbs = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        docPanel.addView(full(HorizontalScrollView(this).apply { addView(thumbs); isHorizontalScrollBarEnabled = false }, 8))
        docPanel.addView(full(button("Lưu vào Google Drive", true) { withFiles { toDrive(it) } }, 14))
        docPanel.addView(full(button("Chia sẻ (Zalo, Mail, Messenger…)", false) { withFiles { share(it) } }, 10))
        docPanel.addView(full(button("Lưu vào thư mục trong máy", false) { withFiles { pendingFolderSave = it; folderLauncher.launch(null) } }, 10))
        docPanel.addView(full(button("Quét thêm tài liệu khác", false) { startScan() }, 10))

        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(soft)
            setPadding(dp(16), dp(16), dp(16), dp(32))
        }
        body.addView(full(docPanel))
        body.addView(full(text("Đã lưu gần đây", 20f, ink, true), 22))
        recentList = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(6), dp(14), dp(6))
            background = rounded(Color.WHITE, 18)
        }
        body.addView(full(recentList, 8))
        body.addView(full(text("Cách dùng", 20f, ink, true), 22))
        body.addView(full(text(
            "1. Bấm Quét giấy tờ, đưa máy vào tờ giấy: máy tự chụp, tự cắt và làm phẳng. Lật trang tiếp, xong bấm Lưu.\n" +
            "2. Bấm Lưu vào Google Drive, chọn thư mục rồi bấm Lưu (cần cài app Google Drive).\n" +
            "3. Hoặc Chia sẻ qua Zalo, Mail…, hoặc lưu vào một thư mục trong máy.\n" +
            "4. Ảnh giữ nguyên độ nét của máy quét, không bị nén thêm.\n" +
            "5. Chọn Word hoặc Excel để chuyển giấy tờ thành file sửa được. App đọc chữ ngay trong máy, miễn phí. Nếu nhập khoá Claude, Claude sẽ dựng lại giống bản gốc hơn: chữ đậm, bảng có khung, ô gộp, chữ ký và con dấu.", 15f, ink), 6))
        body.addView(full(text("Người tạo app: bé Bee và cộng sự Triết Ngô", 14f, muted, true).apply { gravity = Gravity.CENTER }, 28))
        root.addView(full(body))

        return ScrollView(this).apply {
            setBackgroundColor(soft)
            isFillViewport = true
            addView(root)
        }
    }

    // ---------------------------------------------------------------- quét

    private fun startScan() {
        val options = GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(true)
            .setPageLimit(100)
            .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG, GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
            .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build()
        GmsDocumentScanning.getClient(options).getStartScanIntent(this)
            .addOnSuccessListener { sender -> scanLauncher.launch(IntentSenderRequest.Builder(sender).build()) }
            .addOnFailureListener { e ->
                toast("Không mở được máy quét. Máy cần có Dịch vụ Google Play và kết nối mạng lần đầu để tải máy quét. (${e.message})")
            }
    }

    private fun showDoc() {
        docPanel.visibility = if (pages.isEmpty()) View.GONE else View.VISIBLE
        pageInfo.text = "${pages.size} trang"
        showOffice()
        thumbs.removeAllViews()
        val size = dp(96)
        for (uri in pages) {
            val iv = ImageView(this).apply {
                layoutParams = LinearLayout.LayoutParams(size, (size * 1.35).toInt()).apply { rightMargin = dp(8) }
                scaleType = ImageView.ScaleType.CENTER_CROP
                background = rounded(soft, 8)
                clipToOutline = true
            }
            thumbs.addView(iv)
            io.execute {
                val bmp = thumbnail(uri, 300)
                runOnUiThread { if (bmp != null) iv.setImageBitmap(bmp) }
            }
        }
    }

    private fun thumbnail(uri: Uri, side: Int): Bitmap? = try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= side) sample *= 2
        contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
    } catch (e: Exception) {
        null
    }

    // ---------------------------------------------------------------- tệp

    private fun cleanName(s: String): String {
        val c = s.replace(Regex("[\\\\/:*?\"<>|\\n\\r\\t]"), " ").trim().take(80)
        return c.ifEmpty { "Tài liệu " + SimpleDateFormat("yyyy-MM-dd HH.mm", Locale.US).format(Date()) }
    }

    private fun uniqueFile(name: String): File {
        var f = File(docsDir, name)
        var n = 1
        val stem = name.substringBeforeLast('.')
        val ext = name.substringAfterLast('.', "")
        while (f.exists()) {
            f = File(docsDir, "$stem ($n).$ext")
            n++
        }
        return f
    }

    private fun copyIn(uri: Uri, target: File): File {
        contentResolver.openInputStream(uri)!!.use { input -> target.outputStream().use { input.copyTo(it) } }
        return target
    }

    /** Ghi tài liệu vừa quét thành tệp trong app (một lần cho mỗi tên và định dạng), rồi chạy tiếp. */
    private fun withFiles(next: (List<File>) -> Unit) {
        if (pages.isEmpty()) return
        val base = cleanName(nameField.text.toString())
        val key = "$base|$fmt|$withOrig"
        made?.let { if (it.first == key && it.second.all { f -> f.exists() }) { next(it.second); return } }
        if (fmt == "docx" || fmt == "xlsx") { withOffice(base, key, next); return }
        val jpg = fmt == "jpg" || pdfUri == null
        val src = pages
        val pdf = pdfUri
        io.execute {
            val files = try {
                if (!jpg && pdf != null) listOf(copyIn(pdf, uniqueFile("$base.pdf")))
                else src.mapIndexed { i, u -> copyIn(u, uniqueFile(if (src.size == 1) "$base.jpg" else "${base}_${i + 1}.jpg")) }
            } catch (e: Exception) {
                runOnUiThread { toast("Không ghi được tệp: ${e.message}") }
                return@execute
            }
            runOnUiThread {
                made = key to files
                refreshRecent()
                next(files)
            }
        }
    }

    private fun mimeOf(f: File) = when (f.extension.lowercase()) {
        "pdf" -> "application/pdf"
        "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        "xlsx" -> "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        else -> "image/jpeg"
    }

    // ---------------------------------------------------------------- Word / Excel

    private fun showOffice() {
        if (!::officeBox.isInitialized) return
        val office = fmt == "docx" || fmt == "xlsx"
        officeBox.visibility = if (office) View.VISIBLE else View.GONE
        origBox.visibility = if (fmt == "docx") View.VISIBLE else View.GONE
        val label = if (fmt == "docx") "Word" else "Excel"
        officeNote.text = if (apiKey != null)
            "Claude sẽ đọc từng trang và dựng lại thành file $label giống bản gốc: giữ nguyên chữ, chữ đậm/nghiêng, căn lề, bảng và ô gộp" +
                (if (fmt == "docx") ", chữ ký và con dấu cắt từ ảnh" else "") + ". Mỗi trang mất khoảng 30 giây đến 2 phút, tính tiền vào tài khoản Claude API của bạn."
        else
            "App sẽ đọc chữ ngay trong máy (miễn phí) và dựng file $label: giữ đúng chữ, thứ tự, căn lề và cột. " +
                "Muốn giống bản gốc hơn (chữ đậm, khung bảng, ô gộp, chữ ký, con dấu), bấm “Khoá Claude…”."
    }

    private fun withOffice(base: String, key: String, next: (List<File>) -> Unit) {
        val ext = fmt
        val cacheKey = "$fmt|$withOrig|${apiKey != null}"
        val cached = officeCache?.takeIf { it.first == cacheKey }?.second
        val write = { bytes: ByteArray ->
            val f = uniqueFile("$base.$ext")
            f.writeBytes(bytes)
            made = key to listOf(f)
            refreshRecent()
            next(listOf(f))
        }
        if (cached != null) { write(cached); return }
        val conv = Converter(this)
        val msg = text("Đang chuẩn bị…", 15f, ink).apply { setPadding(dp(22), dp(18), dp(22), dp(8)) }
        val dlg = AlertDialog.Builder(this)
            .setTitle("Đang chuyển sang ${if (ext == "docx") "Word" else "Excel"}")
            .setView(msg)
            .setCancelable(false)
            .setNegativeButton("Dừng") { _, _ -> conv.cancelled = true }
            .show()
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val src = pages
        val word = ext == "docx"
        val orig = withOrig
        val k = apiKey
        Thread {
            val res = try {
                Result.success(conv.convert(src, word, k, orig) { s -> runOnUiThread { msg.text = s } })
            } catch (e: Throwable) {
                Result.failure(e)
            }
            runOnUiThread {
                window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                if (dlg.isShowing) dlg.dismiss()
                if (conv.cancelled) return@runOnUiThread
                res.onSuccess { bytes -> officeCache = cacheKey to bytes; write(bytes) }
                res.onFailure { e ->
                    val m = if (e is vn.bee.scanner.core.LayoutException) e.message else "Lỗi: ${e.javaClass.simpleName} ${e.message ?: ""}"
                    val b = AlertDialog.Builder(this).setTitle("Chưa chuyển được").setMessage(m).setPositiveButton("Đóng", null)
                    if (k != null) b.setNeutralButton("Đọc trong máy") { _, _ -> apiKeyOff = true; withOffice(base, key, next); apiKeyOff = false }
                    b.show()
                }
            }
        }.start()
    }

    private var apiKeyOff = false

    private fun keyDialog() {
        val field = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            hint = "sk-ant-…"
            setSingleLine()
            setText(apiKey ?: "")
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(8), dp(22), 0)
            addView(text(
                "Có khoá Claude API, app nhờ Claude dựng Word/Excel giống bản gốc nhất. Không có khoá, app vẫn đọc chữ trong máy, miễn phí.\n\n" +
                "Cách lấy khoá: vào platform.claude.com trên máy tính, đăng nhập, nạp tiền (tài khoản này tính riêng với gói Claude bạn đang dùng), vào API Keys, bấm Create Key rồi dán vào đây. " +
                "Mỗi trang tốn khoảng vài nghìn đồng. Ảnh trang được gửi tới Anthropic để đọc. Khoá chỉ lưu trong điện thoại này.", 14f, ink))
            addView(full(field, 10))
        }
        AlertDialog.Builder(this)
            .setTitle("Khoá Claude")
            .setView(box)
            .setPositiveButton("Lưu") { _, _ -> apiKey = field.text.toString().trim().ifEmpty { null }; officeCache = null; made = null; showOffice() }
            .setNeutralButton("Xoá khoá") { _, _ -> apiKey = null; officeCache = null; made = null; showOffice() }
            .setNegativeButton("Thôi", null)
            .show()
    }

    private fun sendIntent(files: List<File>): Intent {
        val uris = files.map { FileProvider.getUriForFile(this, "$packageName.files", it) }
        val mime = if (files.all { mimeOf(it) == mimeOf(files[0]) }) mimeOf(files[0]) else "*/*"
        return (if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
        else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))).apply {
            type = mime
            putExtra(Intent.EXTRA_TITLE, files[0].name)
            clipData = ClipData.newRawUri(files[0].name, uris[0]).also { c -> uris.drop(1).forEach { c.addItem(ClipData.Item(it)) } }
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    private fun toDrive(files: List<File>) {
        val intent = sendIntent(files).setPackage("com.google.android.apps.docs")
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            toast("Máy chưa cài Google Drive. Chọn nơi khác để gửi, hoặc cài Google Drive từ CH Play.")
            share(files)
        }
    }

    private fun share(files: List<File>) {
        startActivity(Intent.createChooser(sendIntent(files), "Gửi ${files.size} tệp"))
    }

    private fun writeToFolder(tree: Uri, files: List<File>) {
        io.execute {
            var ok = 0
            try {
                val parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
                for (f in files) {
                    val doc = DocumentsContract.createDocument(contentResolver, parent, mimeOf(f), f.name) ?: continue
                    contentResolver.openOutputStream(doc)?.use { out -> f.inputStream().use { it.copyTo(out) } }
                    ok++
                }
            } catch (e: Exception) {
                runOnUiThread { toast("Không lưu được vào thư mục này: ${e.message}") }
                return@execute
            }
            runOnUiThread { toast("Đã lưu $ok tệp vào thư mục đã chọn.") }
        }
    }

    // ---------------------------------------------------------------- đã lưu gần đây

    private fun refreshRecent() {
        recentList.removeAllViews()
        val files = (docsDir.listFiles() ?: emptyArray()).sortedByDescending { it.lastModified() }.take(30)
        if (files.isEmpty()) {
            recentList.addView(full(text("Chưa có gì. Bấm Quét giấy tờ để bắt đầu.", 15f, muted).apply { setPadding(0, dp(10), 0, dp(10)) }))
            return
        }
        val fmt = SimpleDateFormat("dd/MM HH:mm", Locale.US)
        files.forEachIndexed { i, f ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(0, dp(10), 0, dp(10))
                setOnLongClickListener { confirmDelete(f); true }
            }
            row.addView(text(f.name, 15f, ink, true))
            row.addView(text("${fmt.format(Date(f.lastModified()))} · ${"%.1f".format(f.length() / 1048576.0)} MB · giữ lâu để xoá", 13f, muted))
            val acts = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            acts.addView(small("Google Drive") { toDrive(listOf(f)) })
            acts.addView(small("Chia sẻ") { share(listOf(f)) })
            acts.addView(small("Lưu vào máy") { pendingFolderSave = listOf(f); folderLauncher.launch(null) })
            row.addView(full(acts, 6))
            recentList.addView(full(row))
            if (i < files.size - 1) recentList.addView(View(this).apply {
                setBackgroundColor(Color.parseColor("#EEEEEE"))
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1))
            })
        }
    }

    private fun small(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 13f
        setTextColor(ink)
        background = rounded(soft, 18)
        minHeight = dp(38)
        minimumHeight = dp(38)
        setPadding(dp(12), 0, dp(12), 0)
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(38)).apply { rightMargin = dp(8) }
        setOnClickListener { onClick() }
    }

    private fun confirmDelete(f: File) {
        AlertDialog.Builder(this)
            .setTitle("Xoá “${f.name}” khỏi app?")
            .setMessage("Bản đã lưu trên Google Drive hoặc trong thư mục khác vẫn còn.")
            .setPositiveButton("Xoá") { _, _ -> f.delete(); made = null; refreshRecent() }
            .setNegativeButton("Thôi", null)
            .show()
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()
}
