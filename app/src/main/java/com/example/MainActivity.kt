package com.example

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.example.ui.theme.MyApplicationTheme
import java.io.IOException

class MainActivity : ComponentActivity() {
  private var gameWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    hideSystemBars()

    setContent {
      MyApplicationTheme(darkTheme = true, dynamicColor = false) {
        StrikeZoneHostScreen(
          onWebViewCreated = { webView -> gameWebView = webView },
          onExitRequested = { finish() }
        )
      }
    }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) hideSystemBars()
  }

  override fun onResume() {
    super.onResume()
    gameWebView?.onResume()
  }

  override fun onPause() {
    gameWebView?.onPause()
    super.onPause()
  }

  override fun onDestroy() {
    gameWebView?.destroy()
    gameWebView = null
    super.onDestroy()
  }

  private fun hideSystemBars() {
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun StrikeZoneHostScreen(
  onWebViewCreated: (WebView) -> Unit,
  onExitRequested: () -> Unit
) {
  var isLoading by remember { mutableStateOf(true) }
  var webViewRef by remember { mutableStateOf<WebView?>(null) }

  BackHandler {
    val wv = webViewRef
    if (wv != null) {
      wv.evaluateJavascript("window.strikeZoneHandleBack ? window.strikeZoneHandleBack() : false") { result ->
        if (result != "true") {
          onExitRequested()
        }
      }
    } else {
      onExitRequested()
    }
  }

  Box(
    modifier = Modifier
      .fillMaxSize()
      .background(ComposeColor(0xFF070B14))
  ) {
    AndroidView(
      modifier = Modifier
        .fillMaxSize()
        .testTag("arena_webview"),
      factory = { context ->
        WebView(context).apply {
          setBackgroundColor(Color.parseColor("#070B14"))
          setLayerType(View.LAYER_TYPE_HARDWARE, null)

          settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            allowFileAccess = false
            allowContentAccess = false
          }

          webChromeClient = WebChromeClient()
          webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
              view: WebView?,
              request: WebResourceRequest?
            ): WebResourceResponse? {
              val url = request?.url ?: return null
              if (url.host == "strikezone.local") {
                val rawPath = url.path?.trimStart('/') ?: ""
                val assetPath = if (rawPath.isEmpty()) "index.html" else rawPath
                return try {
                  val stream = context.assets.open(assetPath)
                  WebResourceResponse(mimeTypeFor(assetPath), "UTF-8", stream)
                } catch (_: IOException) {
                  null
                }
              }
              return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
              isLoading = false
            }
          }

          loadUrl("https://strikezone.local/index.html")
          webViewRef = this
          onWebViewCreated(this)
        }
      }
    )

    AnimatedVisibility(
      visible = isLoading,
      exit = fadeOut()
    ) {
      Column(
        modifier = Modifier
          .fillMaxSize()
          .background(ComposeColor(0xFF070B14))
          .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
      ) {
        Text(
          text = "STRIKEZONE",
          color = ComposeColor(0xFF00E5FF),
          fontSize = 28.sp,
          fontWeight = FontWeight.Black,
          letterSpacing = 3.sp
        )
        Text(
          text = "INITIALIZING 3D ARENA...",
          color = ComposeColor(0xFF8B9BB4),
          fontSize = 12.sp,
          fontWeight = FontWeight.Bold,
          modifier = Modifier.padding(top = 6.dp, bottom = 18.dp)
        )
        CircularProgressIndicator(
          color = ComposeColor(0xFF00E5FF),
          strokeWidth = 3.dp,
          modifier = Modifier.size(34.dp)
        )
      }
    }
  }
}

private fun mimeTypeFor(path: String): String = when {
  path.endsWith(".html") -> "text/html"
  path.endsWith(".js") -> "application/javascript"
  path.endsWith(".css") -> "text/css"
  path.endsWith(".json") -> "application/manifest+json"
  path.endsWith(".png") -> "image/png"
  path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
  path.endsWith(".svg") -> "image/svg+xml"
  else -> "application/octet-stream"
}
