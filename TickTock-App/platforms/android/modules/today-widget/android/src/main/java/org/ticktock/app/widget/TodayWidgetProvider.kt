package org.ticktock.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.util.AtomicFile
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal fun widgetDayKey(instant: Long = System.currentTimeMillis()) =
  SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(Date(instant))

internal object WidgetSnapshot {
  // A restored launcher must not show titles from the previous installation before sign-in.
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "today-widget.json"))
  private var cached: String? = null

  @Synchronized fun current(context: Context): JSONObject {
    val raw = cached ?: runCatching { file(context).readFully().toString(Charsets.UTF_8) }.getOrDefault("{}")
    cached = raw
    return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
  }

  private fun save(context: Context, snapshot: JSONObject) {
    val raw = snapshot.toString()
    val target = file(context)
    val stream = target.startWrite()
    try {
      stream.write(raw.toByteArray(Charsets.UTF_8))
      target.finishWrite(stream)
    } catch (error: Exception) {
      target.failWrite(stream)
      throw error
    }
    cached = raw
    TodayWidgetProvider.redraw(context)
  }

  @Synchronized fun publish(context: Context, owner: String, tasks: String?, language: String, groups: String? = null) {
    val previous = current(context)
    val sameOwner = owner.isNotEmpty() && previous.optString("owner") == owner
    val rows = if (tasks != null) JSONArray(tasks) else if (sameOwner) previous.optJSONArray("tasks") else null
    val lists = if (groups != null) JSONArray(groups) else if (sameOwner) previous.optJSONArray("groups") else null
    val snapshot = JSONObject().put("owner", owner).put("language", language).put("tasks", rows).put("groups", lists)
    if (snapshot.toString() != previous.toString()) save(context, snapshot)
  }

  @Synchronized fun refresh(context: Context, owner: String, rows: String) {
    val snapshot = current(context)
    if (owner == snapshot.optString("owner")) publish(context, owner, rows, snapshot.optString("language"))
  }

  fun rows(snapshot: JSONObject, scope: String, date: String = widgetDayKey()): List<JSONObject> {
    val tasks = snapshot.optJSONArray("tasks") ?: return emptyList()
    return (0 until tasks.length()).mapNotNull { tasks.optJSONObject(it) }.filter {
      when (scope) {
        "all" -> true
        "today" -> it.optString("date") == date
        else -> scope.startsWith("group:") && it.optString("groupId") == scope.removePrefix("group:")
      }
    }
  }

  @Synchronized fun remove(context: Context, owner: String, id: String) {
    val snapshot = current(context)
    if (snapshot.optString("owner") != owner) return
    val rows = snapshot.optJSONArray("tasks") ?: return
    for (i in rows.length()-1 downTo 0) {
      if (rows.optJSONObject(i)?.optString("id") == id) rows.remove(i)
    }
    save(context, snapshot)
  }
}

class TodayWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) =
    ids.forEach { render(context, manager, it) }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    render(context, manager, id)

  override fun onDeleted(context: Context, ids: IntArray) {
    WidgetViews.forget(context, ids)
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_COMPLETE -> {
        val uri = intent.data ?: return
        val owner = uri.getQueryParameter("widgetOwner") ?: return
        val task = uri.getQueryParameter("widgetTask") ?: return
        val widgetId = uri.getQueryParameter("widgetId")?.toIntOrNull() ?: return
        val scope = uri.getQueryParameter("widgetScope") ?: return
        val snapshot = WidgetSnapshot.current(context)
        if (owner == snapshot.optString("owner") && WidgetViews.current(context, widgetId, snapshot).key == scope)
          CompleteTaskService.enqueue(context, owner, task, scope)
      }
      Intent.ACTION_DATE_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> redraw(context)
      else -> super.onReceive(context, intent)
    }
  }

  companion object {
    private const val ACTION_COMPLETE = "org.ticktock.app.widget.COMPLETE"
    fun redraw(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java)).forEach { render(context, manager, it) }
    }

    private fun action(context: Context, owner: String, widgetId: Int, scope: String, verb: String, id: String = ""): PendingIntent? {
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      val uri = Uri.Builder().scheme("ticktock").authority("").path("/tasks")
        .appendQueryParameter("widgetOwner", owner).appendQueryParameter("widgetAction", verb)
        .appendQueryParameter("widgetId", widgetId.toString()).appendQueryParameter("widgetScope", scope)
        .appendQueryParameter("widgetTask", id).build()
      if (verb == "complete") {
        val tap = Intent(context, TodayWidgetProvider::class.java).setAction(ACTION_COMPLETE).setData(uri)
        return PendingIntent.getBroadcast(context, 0, tap, flags)
      }
      if (verb == "select") {
        // RemoteViews supplies the tapped header's screen bounds when the launcher sends this intent.
        val pickerFlags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        val choose = Intent(context, WidgetViewPicker::class.java).setData(uri)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        // UPDATE_CURRENT only replaces extras. Give the picker its own identity so existing
        // widgets do not reuse the old request (code 0) without NO_ANIMATION after an upgrade.
        return PendingIntent.getActivity(context, widgetId, choose, pickerFlags)
      }
      val main = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return null
      val launch = Intent(WidgetNavigation.action).setComponent(main)
        // Extras alone do not distinguish the PendingIntents for different tasks.
        .addCategory(uri.toString())
        .putExtra("widgetOwner", owner).putExtra("widgetAction", verb).putExtra("widgetTask", id)
        .putExtra("widgetScope", scope)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      if (scope.startsWith("group:")) launch.putExtra("widgetGroup", scope.removePrefix("group:"))
      return PendingIntent.getActivity(context, 0, launch, flags)
    }

    private fun render(context: Context, manager: AppWidgetManager, id: Int) {
      val snapshot = WidgetSnapshot.current(context)
      val owner = snapshot.optString("owner")
      val english = snapshot.optString("language") == "en"
      val selected = WidgetViews.current(context, id, snapshot)
      fun tap(verb: String, task: String = "") = action(context, owner, id, selected.key, verb, task)
      val rows = WidgetSnapshot.rows(snapshot, selected.key)
      val options = manager.getAppWidgetOptions(id)
      val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
      val height = options.getInt(if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
      val availableHeight = if (height > 0) (height - 54).coerceAtLeast(44) else 132
      val compact = availableHeight <= 206
      val visible = if (compact) (availableHeight / 44).coerceIn(1, 3) else (availableHeight / 48).coerceIn(1, 20)
      val rowHeight = if (compact) (availableHeight / visible).coerceIn(44, 68) else 48
      val views = RemoteViews(context.packageName, R.layout.tt_widget)
      val title = selected.title
      val launchApp = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
      views.setOnClickPendingIntent(R.id.tt_widget, launchApp)
      views.setTextViewText(R.id.tt_heading, title)
      views.setTextViewCompoundDrawablesRelative(R.id.tt_heading, 0, 0, if (owner.isNotEmpty()) R.drawable.tt_widget_dropdown else 0, 0)
      views.setContentDescription(R.id.tt_heading, if (owner.isEmpty()) title else if (english) "Choose task list, $title" else "选择清单，$title")
      views.setOnClickPendingIntent(R.id.tt_heading, if (owner.isNotEmpty()) tap("select") else launchApp)
      views.setOnClickPendingIntent(R.id.tt_add, tap("create"))
      views.setContentDescription(R.id.tt_add, if (english) "New task" else "新建任务")
      val empty = when {
        owner.isEmpty() -> if (english) "Open TickTock to choose a workspace" else "打开 TickTock 选择工作区"
        !snapshot.has("tasks") -> if (english) "Open TickTock to load tasks" else "打开 TickTock 加载任务"
        selected.key == "today" -> if (english) "No pending tasks today" else "今天没有待办任务"
        else -> if (english) "No pending tasks" else "没有待办任务"
      }
      views.setTextViewText(R.id.tt_empty, empty)
      views.setViewVisibility(R.id.tt_empty, if (rows.isEmpty()) View.VISIBLE else View.GONE)
      views.setOnClickPendingIntent(R.id.tt_empty, launchApp)
      views.removeAllViews(R.id.tt_rows)
      rows.take(visible).forEach { task ->
        val taskId = task.getString("id")
        val row = WidgetTaskRow.create(context, owner, task, rowHeight, english, tap("detail", taskId), tap("complete", taskId))
        views.addView(R.id.tt_rows, row)
      }
      manager.updateAppWidget(id, views)
    }
  }
}
