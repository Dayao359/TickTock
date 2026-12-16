package expo.modules.glassmenuandroid

import android.view.HapticFeedbackConstants
import expo.modules.glassmenuandroid.records.GlassMenuConfigRecord
import expo.modules.glassmenuandroid.records.GlassMenuItemRecord
import expo.modules.glassmenuandroid.records.GlassTriggerConfigRecord
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassMenuAndroidModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GlassMenuAndroid")
    Constant("supportsWindowRefreshRate") { true }
    Constant("supportsListBackGesture") { android.os.Build.VERSION.SDK_INT >= 33 }

    Function("tabFeedback") {
      val view = appContext.currentActivity?.window?.decorView
      view?.post { view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
      Unit
    }

    View(GlassMenuAndroidView::class) {
      Events("onItemSelect", "onMenuOpenChange")

      Prop("items") { view: GlassMenuAndroidView, items: List<GlassMenuItemRecord>? ->
        view.items = items ?: emptyList()
      }
      Prop("glass") { view: GlassMenuAndroidView, glass: Boolean? ->
        view.glass = glass ?: true
      }
      Prop("cornerRadius") { view: GlassMenuAndroidView, radius: Float? ->
        view.cornerRadius = radius
      }
      Prop("colorScheme") { view: GlassMenuAndroidView, scheme: String? ->
        view.colorScheme = scheme ?: "auto"
      }
      Prop("menuWidth") { view: GlassMenuAndroidView, width: Float? ->
        view.menuWidth = width
      }
      Prop("fontFamily") { view: GlassMenuAndroidView, family: String? ->
        view.fontFamily = family
      }
      Prop("config") { view: GlassMenuAndroidView, config: GlassMenuConfigRecord? ->
        view.config = config ?: GlassMenuConfigRecord()
      }
      Prop("triggerConfig") { view: GlassMenuAndroidView, config: GlassTriggerConfigRecord? ->
        view.triggerConfig = config ?: GlassTriggerConfigRecord()
      }
      Prop("alignment") { view: GlassMenuAndroidView, alignment: String? ->
        view.alignment = alignment ?: "auto"
      }

      AsyncFunction("open") { view: GlassMenuAndroidView, x: Double?, y: Double?, width: Double?, height: Double? ->
        view.post { view.open(x, y, width, height) }
      }
      AsyncFunction("close") { view: GlassMenuAndroidView ->
        view.post { view.close() }
      }
    }
    View(WindowRefreshRateView::class) { Name("WindowRefreshRateView") }
    View(ListBackGestureView::class) {
      Name("ListBackGestureView")
      Events("onBackProgress", "onBackCancel", "onBackCommit")
      Prop("listActive") { view: ListBackGestureView, active: Boolean ->
        view.listActive = active
      }
    }
  }
}
