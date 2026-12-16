package org.ticktock.app.widget

import android.app.PendingIntent
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

internal object WidgetTaskRow {
  fun create(
    context: Context, owner: String, task: JSONObject, heightDp: Int, english: Boolean,
    detail: PendingIntent?, complete: PendingIntent?
  ): RemoteViews {
    val row = RemoteViews(context.packageName, R.layout.tt_widget_row)
    if (Build.VERSION.SDK_INT >= 31) {
      row.setViewLayoutHeight(R.id.tt_row, heightDp.toFloat(), TypedValue.COMPLEX_UNIT_DIP)
    }
    val title = task.getString("title")
    val checked = WidgetCompletionFeedback.isChecked(owner, task.getString("id"))
    val color = Color.parseColor(task.optString("color", "#9CA3AF"))
    val description = when {
      checked && english -> "Completing $title"
      checked -> "正在完成$title"
      english -> "Complete $title"
      else -> "完成$title"
    }
    row.setImageViewResource(R.id.tt_complete, if (checked) R.drawable.tt_widget_circle_checked else R.drawable.tt_widget_circle)
    row.setInt(R.id.tt_complete, "setColorFilter", color)
    row.setContentDescription(R.id.tt_complete, description)
    row.setOnClickPendingIntent(R.id.tt_complete, complete)
    row.setTextViewText(R.id.tt_task, title)
    row.setOnClickPendingIntent(R.id.tt_task, detail)

    val tags = task.optJSONArray("tags")
    val names = if (tags == null) emptyList() else (0 until tags.length()).map { tags.optString(it) }.filter { it.isNotBlank() }
    row.setViewVisibility(R.id.tt_tags_wrap, if (names.isEmpty()) View.GONE else View.VISIBLE)
    if (names.isNotEmpty()) {
      row.setTextViewText(R.id.tt_tags, names.joinToString(" · "))
      row.setOnClickPendingIntent(R.id.tt_tags, detail)
    }
    return row
  }
}
