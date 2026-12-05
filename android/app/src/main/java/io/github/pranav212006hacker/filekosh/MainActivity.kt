package io.github.pranav212006hacker.filekosh

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.OutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * FileKosh as an Android app: the web app is bundled in assets/www and served to a WebView
 * from https://appassets.androidplatform.net/, so nothing is ever loaded from the internet.
 */
class MainActivity : Activity() {

    private lateinit var root: FrameLayout
    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private class Save(val uri: Uri, val out: OutputStream, val name: String)
    private val saves = ConcurrentHashMap<String, Save>()
    private val saveIds = AtomicInteger()

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val PICK_FILES = 41
        val MIME = mapOf(
            "html" to "text/html", "js" to "text/javascript", "mjs" to "text/javascript",
            "css" to "text/css", "json" to "application/json", "webmanifest" to "application/manifest+json",
            "wasm" to "application/wasm", "png" to "image/png", "jpg" to "image/jpeg", "svg" to "image/svg+xml",
            "woff2" to "font/woff2", "gz" to "application/gzip", "txt" to "text/plain",
            "bcmap" to "application/octet-stream", "pfb" to "application/octet-stream", "ttf" to "font/ttf",
            "icc" to "application/vnd.iccprofile",
        )
        val EXT_MIME = mapOf(
            ".pdf" to "application/pdf", ".heic" to "image/heic", ".heif" to "image/heif",
            ".zip" to "application/zip",
            ".docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#F6F7FB"))
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        setContentView(root)

        // Keep content clear of the status bar, navigation bar and keyboard.
        root.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(b.left, b.top, b.right, b.bottom)
            } else {
                @Suppress("DEPRECATION")
                v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        setDarkBars(false)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = true
        }
        web.addJavascriptInterface(Bridge(), "FileKoshAndroid")
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                if (url.host != HOST) return blocked()
                return serveAsset(url.path ?: "/")
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (url.host == HOST) return false
                // Links to other sites (source code, maps) open in the phone's browser.
                try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: ActivityNotFoundException) {}
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val types = params.acceptTypes.flatMap { it.split(",") }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
                    .map { if (it.startsWith(".")) EXT_MIME[it] ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.substring(1)) ?: "" else it }
                    .filter { it.contains("/") }.distinct()
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (types.size == 1) types[0] else "*/*"
                    if (types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
                    if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                return try {
                    startActivityForResult(intent, PICK_FILES); true
                } catch (_: ActivityNotFoundException) {
                    fileCallback = null; false
                }
            }
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("https://$HOST/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    private fun blocked() = WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private fun serveAsset(rawPath: String): WebResourceResponse {
        var path = Uri.decode(rawPath).trimStart('/')
        if (path.isEmpty() || path.endsWith("/")) path += "index.html"
        if (path.contains("..")) return blocked()
        val ext = path.substringAfterLast('.', "").lowercase()
        val mime = MIME[ext] ?: "application/octet-stream"
        return try {
            val stream = assets.open("www/$path")
            val text = mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript")
            WebResourceResponse(mime, if (text) "utf-8" else null, 200, "OK",
                mapOf("Cache-Control" to "no-cache", "Access-Control-Allow-Origin" to "*"), stream)
        } catch (_: IOException) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != PICK_FILES) { super.onActivityResult(requestCode, resultCode, data); return }
        val cb = fileCallback ?: return
        fileCallback = null
        if (resultCode != RESULT_OK || data == null) { cb.onReceiveValue(null); return }
        val uris = mutableListOf<Uri>()
        data.clipData?.let { c -> for (i in 0 until c.itemCount) uris.add(c.getItemAt(i).uri) }
        if (uris.isEmpty()) data.data?.let { uris.add(it) }
        cb.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    private fun setDarkBars(dark: Boolean) {
        root.setBackgroundColor(Color.parseColor(if (dark) "#0D1017" else "#F6F7FB"))
        if (Build.VERSION.SDK_INT >= 30) {
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (dark) 0 else light, light)
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                (if (dark) 0 else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
        }
    }

    /** Called from JavaScript (window.FileKoshAndroid). Runs on a background thread. */
    inner class Bridge {
        @JavascriptInterface
        fun begin(name: String, mime: String): String {
            return try {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, mime.ifBlank { "application/octet-stream" })
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FileKosh")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return ""
                val out = contentResolver.openOutputStream(uri) ?: return ""
                val id = saveIds.incrementAndGet().toString()
                saves[id] = Save(uri, out, name)
                id
            } catch (e: Exception) { "" }
        }

        @JavascriptInterface
        fun write(id: String, base64: String): Boolean {
            val s = saves[id] ?: return false
            return try { s.out.write(Base64.decode(base64, Base64.DEFAULT)); true } catch (e: Exception) { false }
        }

        @JavascriptInterface
        fun finish(id: String): Boolean {
            val s = saves.remove(id) ?: return false
            return try {
                s.out.close()
                contentResolver.update(s.uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
                runOnUiThread { Toast.makeText(this@MainActivity, "Saved to Downloads/FileKosh:\n${s.name}", Toast.LENGTH_LONG).show() }
                true
            } catch (e: Exception) {
                try { contentResolver.delete(s.uri, null, null) } catch (_: Exception) {}
                false
            }
        }

        @JavascriptInterface
        fun setDark(dark: Boolean) { runOnUiThread { setDarkBars(dark) } }

        @JavascriptInterface
        fun version(): String = try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (_: Exception) { "" }
    }
}
