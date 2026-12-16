package expo.modules.glassmenuandroid

import android.content.Context
import android.os.Build
import android.view.View
import android.window.BackEvent
import android.window.OnBackAnimationCallback
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class ListBackGestureView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onBackProgress by EventDispatcher<Map<String, Float>>()
  private val onBackCancel by EventDispatcher()
  private val onBackCommit by EventDispatcher()
  private var unregister: (() -> Unit)? = null
  private var tracking = false

  var listActive = false
    set(value) {
      field = value
      updateRegistration()
    }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    updateRegistration()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    updateRegistration()
  }

  override fun onVisibilityChanged(changedView: View, visibility: Int) {
    super.onVisibilityChanged(changedView, visibility)
    updateRegistration()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    updateRegistration()
  }

  override fun onDetachedFromWindow() {
    release()
    super.onDetachedFromWindow()
  }

  private fun updateRegistration() {
    if (!listActive || !isAttachedToWindow || !isShown || windowVisibility != VISIBLE || !hasWindowFocus()) {
      release()
    } else if (Build.VERSION.SDK_INT >= 33 && unregister == null) {
      val dispatcher = findOnBackInvokedDispatcher() ?: return
      val callback = if (Build.VERSION.SDK_INT >= 34) animationCallback() else OnBackInvokedCallback { commit() }
      dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
      unregister = { dispatcher.unregisterOnBackInvokedCallback(callback) }
    }
  }

  @RequiresApi(34)
  private fun animationCallback(): OnBackInvokedCallback = object : OnBackAnimationCallback {
    override fun onBackStarted(backEvent: BackEvent) {
      if (unregister == null) return
      tracking = true
      onBackProgress(mapOf("progress" to 0f))
    }

    override fun onBackProgressed(backEvent: BackEvent) {
      if (tracking) onBackProgress(mapOf("progress" to backEvent.progress.coerceIn(0f, 1f)))
    }

    override fun onBackCancelled() = cancel()
    override fun onBackInvoked() = commit()
  }

  private fun commit() {
    if (unregister == null) return
    tracking = false
    onBackCommit(emptyMap())
  }

  private fun cancel() {
    if (!tracking) return
    tracking = false
    onBackCancel(emptyMap())
  }

  private fun release() {
    unregister?.invoke()
    unregister = null
    cancel()
  }
}
