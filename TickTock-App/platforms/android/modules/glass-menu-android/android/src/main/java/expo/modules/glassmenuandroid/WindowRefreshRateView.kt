package expo.modules.glassmenuandroid

import android.content.Context
import android.content.res.Configuration
import android.os.SystemClock
import android.view.View
import android.view.ViewTreeObserver
import android.view.WindowManager
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

// Tracks the window containing this view, including a React Native dialog's own window.
class WindowRefreshRateView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ViewTreeObserver.OnPreDrawListener {
  private var decor: View? = null
  private var peak = 0f
  private var lastDraw = 0L
  private var previousRate: Float? = null
  private val releaseWhenIdle = object : Runnable {
    override fun run() {
      val remaining = IDLE_MS - (SystemClock.uptimeMillis() - lastDraw)
      if (remaining > 0) postDelayed(this, remaining) else release()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    decor = rootView
    updateDisplay()
    if (hasWindowFocus()) requestPeak()
  }

  override fun onConfigurationChanged(config: Configuration) {
    super.onConfigurationChanged(config)
    updateDisplay()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus) {
      updateDisplay()
      requestPeak()
    } else release()
  }

  private fun updateDisplay() {
    val root = decor ?: return
    val display = root.display ?: return
    val mode = display.mode
    val rate = display.supportedModes.filter {
      it.physicalWidth == mode.physicalWidth && it.physicalHeight == mode.physicalHeight
    }.maxOfOrNull { it.refreshRate } ?: 0f
    if (rate == peak) return
    root.viewTreeObserver.removeOnPreDrawListener(this)
    release()
    peak = rate
    if (peak > 61f) root.viewTreeObserver.addOnPreDrawListener(this)
  }

  override fun onPreDraw(): Boolean {
    val root = decor ?: return true
    if (!root.hasWindowFocus()) return true
    val now = SystemClock.uptimeMillis()
    val drawingContinuously = lastDraw > 0 && now - lastDraw < BURST_GAP_MS
    lastDraw = now
    if (drawingContinuously) requestPeak()
    return true
  }

  private fun requestPeak() {
    val root = decor ?: return
    if (peak <= 61f || !root.isAttachedToWindow) return
    val attrs = root.layoutParams as? WindowManager.LayoutParams ?: return
    if (attrs.preferredRefreshRate != peak && attrs.preferredDisplayModeId == 0) {
      if (previousRate == null) {
        previousRate = attrs.preferredRefreshRate
        lastDraw = SystemClock.uptimeMillis()
        postDelayed(releaseWhenIdle, IDLE_MS)
      }
      applyRate(root, attrs, peak)
    }
  }

  private fun applyRate(root: View, attrs: WindowManager.LayoutParams, rate: Float) {
    attrs.preferredRefreshRate = rate
    val manager = root.context.getSystemService(WindowManager::class.java)
    manager.updateViewLayout(root, attrs)
  }

  private fun release() {
    removeCallbacks(releaseWhenIdle)
    lastDraw = 0
    val restore = previousRate ?: return
    previousRate = null
    val root = decor ?: return
    val attrs = root.layoutParams as? WindowManager.LayoutParams ?: return
    if (root.isAttachedToWindow && attrs.preferredRefreshRate == peak) {
      try {
        applyRate(root, attrs, restore)
      } catch (_: IllegalArgumentException) {
        // WindowManager can remove a closing dialog before its children detach.
      }
    }
  }

  override fun onDetachedFromWindow() {
    decor?.viewTreeObserver?.takeIf { it.isAlive }?.removeOnPreDrawListener(this)
    release()
    decor = null
    peak = 0f
    super.onDetachedFromWindow()
  }

  private companion object {
    const val BURST_GAP_MS = 80L
    const val IDLE_MS = 350L
  }
}
