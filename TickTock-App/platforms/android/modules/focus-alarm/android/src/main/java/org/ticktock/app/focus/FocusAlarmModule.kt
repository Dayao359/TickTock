package org.ticktock.app.focus

import android.content.Intent
import android.app.NotificationManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FocusAlarmModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("TickTockFocusAlarm")
    OnCreate { FocusAlarm.host = java.lang.ref.WeakReference(appContext.currentActivity) }
    OnActivityEntersForeground { FocusAlarm.host = java.lang.ref.WeakReference(appContext.currentActivity) }

    AsyncFunction("access") { english: Boolean ->
      FocusAlarm.ensureChannel(context, english)
      mapOf("exact" to FocusAlarm.canSchedule(context), "channel" to FocusAlarm.channelEnabled(context),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 ||
          requireNotNull(context.getSystemService(NotificationManager::class.java)).canUseFullScreenIntent()),
        "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled())
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("sync") { id: String?, end: Double, english: Boolean, dismiss: Boolean ->
      FocusAlarm.sync(context, id, end.toLong(), english, dismiss)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("syncFocus") { id: String?, end: Double, english: Boolean, dismiss: Boolean, title: String ->
      FocusAlarm.sync(context, id, end.toLong(), english, dismiss, title)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("syncCountdowns") { owner: String, rowsJson: String, english: Boolean ->
      FocusAlarm.syncCountdowns(context, owner, rowsJson, english)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("takeFullScreenNotice") {
      val prefs = context.getSharedPreferences("ticktock.focus.alarm", Context.MODE_PRIVATE)
      val first = !prefs.getBoolean("fullScreenNotice", false)
      if (first) prefs.edit().putBoolean("fullScreenNotice", true).apply()
      first
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openSettings") { kind: String ->
      val pkg = Uri.fromParts("package", context.packageName, null)
      val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
      val settings = when {
        kind == "exact" && Build.VERSION.SDK_INT >= 31 -> Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg)
        kind == "fullScreen" && Build.VERSION.SDK_INT >= 34 -> Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
        kind == "channel" && Build.VERSION.SDK_INT >= 26 -> Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          .putExtra(Settings.EXTRA_CHANNEL_ID, "focus-alarm")
        else -> details
      }
      try {
        context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      } catch (_: android.content.ActivityNotFoundException) {
        context.startActivity(details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }.runOnQueue(Queues.MAIN)
  }
}
