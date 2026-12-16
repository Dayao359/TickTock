package org.ticktock.app.widget

import android.content.Context
import android.os.SystemClock

/** The job owns the save. Every widget showing this owner's task shares the same checkmark. */
internal object WidgetCompletionFeedback {
  private const val CHECK_DURATION_MS = 700L
  private val checkedAt = mutableMapOf<Pair<String, String>, Long>()

  @Synchronized fun isChecked(owner: String, id: String) = checkedAt.containsKey(owner to id)

  fun begin(context: Context, owner: String, id: String) {
    val started = synchronized(this) {
      checkedAt.putIfAbsent(owner to id, SystemClock.elapsedRealtime()) == null
    }
    if (started) TodayWidgetProvider.redraw(context)
  }

  @Synchronized fun remaining(owner: String, id: String): Long {
    val start = checkedAt[owner to id] ?: return 0
    return (CHECK_DURATION_MS - (SystemClock.elapsedRealtime() - start)).coerceAtLeast(0L)
  }

  fun end(context: Context, owner: String, id: String) {
    val changed = synchronized(this) { checkedAt.remove(owner to id) != null }
    if (changed) TodayWidgetProvider.redraw(context)
  }
}
