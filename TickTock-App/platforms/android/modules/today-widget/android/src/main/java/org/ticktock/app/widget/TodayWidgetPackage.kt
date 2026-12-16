package org.ticktock.app.widget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

// Activity callbacks also run while the React runtime is still starting.
internal object WidgetNavigation {
  const val action = "org.ticktock.app.widget.OPEN"
  private var pending: Map<String, String>? = null
  @Volatile var onPending: (() -> Unit)? = null

  @Synchronized fun receive(intent: Intent?) {
    if (intent?.action != action || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return
    val verb = intent.getStringExtra("widgetAction") ?: return
    if (verb !in setOf("today", "create", "detail")) return
    val owner = intent.getStringExtra("widgetOwner") ?: return
    val id = intent.getStringExtra("widgetTask").orEmpty()
    if (verb == "detail" && id.isEmpty()) return
    intent.removeExtra("widgetAction")
    pending = buildMap {
      put("owner", owner)
      put("action", verb)
      put("id", id)
      intent.getStringExtra("widgetGroup")?.let { put("groupId", it) }
      intent.getStringExtra("widgetScope")?.let { put("scope", it) }
    }
    onPending?.invoke()
  }

  @Synchronized fun take(): Map<String, String>? = pending.also { pending = null }
}

class TodayWidgetPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        if (savedInstanceState == null) WidgetNavigation.receive(activity.intent)
      }

      override fun onNewIntent(intent: Intent): Boolean {
        WidgetNavigation.receive(intent)
        return false
      }
    })
}
