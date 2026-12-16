package org.ticktock.app.focus

import android.app.Activity
import android.app.AlarmManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import java.lang.ref.WeakReference

// Expo methods, the receiver and the service all serialize their state transitions on the main thread.
internal object FocusAlarm {
  const val FIRE = "org.ticktock.app.focus.FIRE"
  const val DISMISS = "org.ticktock.app.focus.DISMISS"
  const val CHANNEL = "focus-alarm"
  const val NOTIFICATION = 47610
  const val RING_MS = 60_000L
  private const val MAX_LATENESS = 5 * 60_000L
  val audioAttributes: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
  val vibration = longArrayOf(0, 500, 350, 500, 900)
  var host = WeakReference<Activity>(null)

  private fun state(ctx: Context) = ctx.getSharedPreferences("ticktock.focus.alarm", Context.MODE_PRIVATE)
  private fun alarms(ctx: Context) = requireNotNull(ctx.getSystemService(AlarmManager::class.java))
  fun notifications(ctx: Context) = requireNotNull(ctx.getSystemService(NotificationManager::class.java))
  fun canSchedule(ctx: Context) = Build.VERSION.SDK_INT < 31 || alarms(ctx).canScheduleExactAlarms()
  fun ensureChannel(ctx: Context, english: Boolean) {
    if (Build.VERSION.SDK_INT < 26) return
    val channel = NotificationChannel(CHANNEL, if (english) "Timer alarms" else "计时闹钟", NotificationManager.IMPORTANCE_HIGH).apply {
      setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), audioAttributes)
      enableVibration(true)
      vibrationPattern = vibration
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    notifications(ctx).createNotificationChannel(channel)
  }
  fun channelEnabled(ctx: Context) = Build.VERSION.SDK_INT < 26 ||
    notifications(ctx).getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

  private fun migrate(ctx: Context) {
    val prefs = state(ctx)
    val id = prefs.getString("id", null) ?: return
    val entry = AlarmEntry(id, prefs.getLong("end", 0), "", prefs.getBoolean("english", false))
    prefs.edit().putString("pending:focus", entry.encode()).remove("id").remove("end").apply()
  }
  private fun entries(ctx: Context, prefix: String): List<AlarmEntry> =
    state(ctx).all.mapNotNull { (key, value) ->
      if (key.startsWith(prefix) && value is String) AlarmEntry.decode(value) else null
    }
  private fun receiver(ctx: Context, action: String, entry: AlarmEntry): PendingIntent =
    PendingIntent.getBroadcast(ctx, 0, Intent(ctx, FocusAlarmReceiver::class.java).setAction(action).setData(entry.uri),
      PendingIntent.FLAG_IMMUTABLE)

  private fun register(ctx: Context, entry: AlarmEntry) {
    val fire = receiver(ctx, FIRE, entry)
    val trigger = maxOf(System.currentTimeMillis() + 1, entry.end)
    if (canSchedule(ctx)) {
      try {
        // User-set alarms must wake even when another timer just fired in idle mode.
        val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
          PendingIntent.getActivity(ctx, 0, it, PendingIntent.FLAG_IMMUTABLE)
        }
        alarms(ctx).setAlarmClock(AlarmManager.AlarmClockInfo(trigger, open), fire)
        return
      } catch (_: SecurityException) {
        // The exact-alarm grant can be revoked between checking and registering.
      }
    }
    alarms(ctx).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, fire)
  }
  private fun put(ctx: Context, entry: AlarmEntry) {
    ensureChannel(ctx, entry.english)
    state(ctx).edit().putString("pending:" + entry.slot, entry.encode()).apply()
    register(ctx, entry)
  }
  private fun cancel(ctx: Context, entry: AlarmEntry) {
    val pending = receiver(ctx, FIRE, entry)
    alarms(ctx).cancel(pending)
    pending.cancel()
    state(ctx).edit().remove("pending:" + entry.slot).apply()
  }
  fun sync(ctx: Context, id: String?, end: Long, english: Boolean, dismiss: Boolean, title: String = "") {
    migrate(ctx)
    val old = state(ctx).getString("pending:focus", null)?.let(AlarmEntry::decode)
    if (id == null) {
      if (old != null && !dismiss && old.end <= System.currentTimeMillis()) fire(ctx, old.uri)
      else if (old != null) cancel(ctx, old)
      if (dismiss) removeRings(ctx) { !it.countdown }
      return
    }
    val same = old?.id == id && old.end == end
    if (old != null && !same) cancel(ctx, old)
    if (end <= System.currentTimeMillis()) {
      if (same) fire(ctx, old!!.uri)
      return
    }
    removeRings(ctx) { !it.countdown && (it.id != id || it.end != end) }
    val entry = AlarmEntry(id, end, title.ifBlank { old?.takeIf { it.id == id }?.title.orEmpty() }, english)
    if (entry != old) put(ctx, entry)
  }

  fun syncCountdowns(ctx: Context, owner: String, rows: String, english: Boolean) {
    val desired = if (rows == "null") null else buildMap<String, AlarmEntry> {
      val array = JSONArray(rows)
      for (index in 0 until array.length()) {
        val item = array.getJSONObject(index)
        val entry = AlarmEntry(item.getString("id"), item.getLong("end"), item.optString("title"), english, owner)
        if (owner.isNotEmpty() && entry.id.isNotEmpty()) put(entry.slot, entry)
      }
    }
    val existing = entries(ctx, "pending:").filter { it.countdown }.associateBy { it.slot }
    fun removed(entry: AlarmEntry) = entry.owner != owner ||
      (desired != null && desired[entry.slot]?.end != entry.end)
    existing.values.filter(::removed).forEach { cancel(ctx, it) }
    removeRings(ctx) { it.countdown && removed(it) }
    desired?.values?.forEach { entry ->
      if (entry.end > System.currentTimeMillis() && entry != existing[entry.slot]) put(ctx, entry)
    }
  }
  private fun removeRings(ctx: Context, predicate: (AlarmEntry) -> Boolean) {
    val drop = entries(ctx, "ring:").filter(predicate)
    if (drop.isEmpty()) return
    val edit = state(ctx).edit()
    drop.forEach { edit.remove("ring:" + it.slot).remove("until:" + it.slot) }
    edit.apply()
    if (AlarmRingService.refreshIfRunning()) return
    val next = ringing(ctx).firstOrNull()
    if (next == null) notifications(ctx).cancel(NOTIFICATION)
    else notifications(ctx).notify(NOTIFICATION, notification(ctx, next, true))
  }
  fun dismiss(ctx: Context, uri: Uri) = removeRings(ctx) { it.uri == uri }
  fun expire(ctx: Context) {
    val prefs = state(ctx)
    removeRings(ctx) { prefs.getLong("until:" + it.slot, 0) <= SystemClock.elapsedRealtime() }
  }
  fun ringing(ctx: Context): List<AlarmEntry> = entries(ctx, "ring:").filter {
    remaining(ctx, it) > 0
  }.sortedBy { it.end }
  fun remaining(ctx: Context, entry: AlarmEntry) =
    state(ctx).getLong("until:" + entry.slot, 0) - SystemClock.elapsedRealtime()

  private fun screen(ctx: Context, entry: AlarmEntry) = Intent(ctx, FocusAlarmActivity::class.java)
    .setData(entry.uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
  fun notification(ctx: Context, entry: AlarmEntry, fallback: Boolean = false): Notification {
    val open = PendingIntent.getActivity(ctx, 0, screen(ctx, entry), PendingIntent.FLAG_IMMUTABLE)
    val close = receiver(ctx, DISMISS, entry)
    val builder = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(entry.icon).setColor(entry.accent)
      .setContentTitle(entry.heading).setContentText(entry.detail)
      .setStyle(NotificationCompat.BigTextStyle().bigText(entry.detail))
      .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setContentIntent(open)
      .setWhen(entry.end).setShowWhen(true).setOngoing(!fallback)
      .setOnlyAlertOnce(!fallback).setTimeoutAfter(maxOf(1000, remaining(ctx, entry)))
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setDeleteIntent(close).addAction(0, entry.dismissLabel, close)
    if (Build.VERSION.SDK_INT < 34 || notifications(ctx).canUseFullScreenIntent()) builder.setFullScreenIntent(open, true)
    if (fallback && Build.VERSION.SDK_INT < 26) builder.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
      .setVibrate(vibration)
    return builder.build().apply { if (fallback) flags = flags or Notification.FLAG_INSISTENT }
  }
  fun fire(ctx: Context, uri: Uri) {
    migrate(ctx)
    val entry = entries(ctx, "pending:").firstOrNull { it.uri == uri } ?: return
    val edit = state(ctx).edit().remove("pending:" + entry.slot)
    if (System.currentTimeMillis() - entry.end > MAX_LATENESS ||
      !NotificationManagerCompat.from(ctx).areNotificationsEnabled() || !channelEnabled(ctx)) {
      edit.apply()
      return
    }
    ensureChannel(ctx, entry.english)
    edit.putString("ring:" + entry.slot, entry.encode()).putLong("until:" + entry.slot,
      SystemClock.elapsedRealtime() + RING_MS).apply()
    try {
      ContextCompat.startForegroundService(ctx, Intent(ctx, AlarmRingService::class.java))
    } catch (e: IllegalStateException) {
      // An inexact fallback broadcast may lack the background service exemption.
      Log.w("TickTockAlarm", "Background playback unavailable; using alarm channel", e)
      notifications(ctx).notify(NOTIFICATION, notification(ctx, entry, true))
    }
    val visible = host.get()
    if (visible?.hasWindowFocus() == true && !visible.isFinishing &&
        ctx.getSystemService(KeyguardManager::class.java)?.isKeyguardLocked != true) {
      visible.startActivity(screen(ctx, ringing(ctx).firstOrNull() ?: entry))
    }
  }
  fun restore(ctx: Context, reboot: Boolean) {
    migrate(ctx)
    if (reboot) removeRings(ctx) { true }
    entries(ctx, "pending:").forEach {
      if (System.currentTimeMillis() - it.end > MAX_LATENESS) cancel(ctx, it) else register(ctx, it)
    }
  }
}

class FocusAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
      AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED ->
        FocusAlarm.restore(context, intent.action == Intent.ACTION_BOOT_COMPLETED)
      FocusAlarm.FIRE -> intent.data?.let { FocusAlarm.fire(context, it) }
      FocusAlarm.DISMISS -> intent.data?.let { FocusAlarm.dismiss(context, it) }
    }
  }
}
