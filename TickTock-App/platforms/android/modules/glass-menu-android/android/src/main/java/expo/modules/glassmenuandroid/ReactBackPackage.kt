package expo.modules.glassmenuandroid

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import com.facebook.react.ReactActivity
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

class ReactBackPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> {
    return if (Build.VERSION.SDK_INT >= 33) listOf(ReactBackListener()) else emptyList()
  }

  @RequiresApi(33)
  private class ReactBackListener : ReactActivityLifecycleListener {
    private var callback: OnBackInvokedCallback? = null

    @Suppress("DEPRECATION")
    override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
      if (activity !is ReactActivity) return
      // RN 0.83 installs its own predictive-back bridge when both SDKs are 36+.
      if (Build.VERSION.SDK_INT >= 36 && activity.applicationInfo.targetSdkVersion >= 36) return
      // Register before any screen mounts. More recent screen callbacks and the IME have precedence.
      // Using the window dispatcher leaves RN free to invoke its AndroidX default without re-entry.
      val fallback = OnBackInvokedCallback { activity.onBackPressed() }
      activity.onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, fallback)
      callback = fallback
    }

    override fun onDestroy(activity: Activity) {
      callback?.let { activity.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
      callback = null
    }
  }
}
