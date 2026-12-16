package org.ticktock.app.widget

import android.os.Handler
import android.os.Looper
import android.widget.Toast
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TodayWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TickTockTodayWidget")
    Events("onNavigation")
    Function("takeNavigation") { WidgetNavigation.take() }
    OnStartObserving("onNavigation") {
      WidgetNavigation.onPending = { sendEvent("onNavigation", emptyMap<String, Any?>()) }
      // A tap may have arrived between JS subscribing and the observer being installed.
      sendEvent("onNavigation", emptyMap<String, Any?>())
    }
    OnStopObserving("onNavigation") { WidgetNavigation.onPending = null }
    AsyncFunction("publish") { owner: String, rows: String?, language: String ->
      WidgetSnapshot.publish(requireNotNull(appContext.reactContext), owner, rows, language)
    }
    AsyncFunction("publishWorkspace") { owner: String, rows: String?, groups: String?, language: String ->
      WidgetSnapshot.publish(requireNotNull(appContext.reactContext), owner, rows, language, groups)
    }
    AsyncFunction("refresh") { owner: String, rows: String ->
      WidgetSnapshot.refresh(requireNotNull(appContext.reactContext), owner, rows)
    }
    AsyncFunction("finish") { owner: String, id: String, success: Boolean ->
      val context = requireNotNull(appContext.reactContext).applicationContext
      val snapshot = WidgetSnapshot.current(context)
      if (snapshot.optString("owner") == owner) {
        if (success) WidgetSnapshot.remove(context, owner, id)
        else Handler(Looper.getMainLooper()).post {
          val text = if (snapshot.optString("language") == "en") "Could not complete task. Open TickTock to retry." else "任务未完成，可打开 TickTock 重试"
          Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
        }
      }
    }
  }
}
