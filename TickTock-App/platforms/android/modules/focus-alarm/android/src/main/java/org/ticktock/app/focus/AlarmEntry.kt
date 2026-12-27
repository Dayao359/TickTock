package org.ticktock.app.focus

import android.net.Uri
import org.json.JSONObject

internal data class AlarmEntry(
  val id: String, val end: Long, val title: String, val english: Boolean, val owner: String? = null,
) {
  val countdown get() = owner != null
  val slot: String get() = if (owner == null) "focus" else Uri.Builder().appendPath(owner).appendPath(id).build().toString()
  // Keep the focus PendingIntent identity when updating installations with an active timer.
  val uri: Uri get() = Uri.Builder().scheme(if (countdown) "ticktock-countdown" else "ticktock-focus")
    .authority("alarm").apply { if (owner != null) appendPath(owner) }.appendPath(id).appendPath(end.toString()).build()
  val heading get() = if (countdown) { if (english) "Countdown reached" else "倒计时到点" }
    else if (id.startsWith("break-")) { if (english) "Break complete" else "休息结束" }
    else if (english) "Focus complete" else "专注结束"
  val detail get() = title.ifBlank {
    if (countdown) { if (english) "Your countdown has ended." else "已到达设定时间" }
    else if (english) "Your focus session has ended." else "本次专注已结束"
  }
  val dismissLabel get() = if (english) "Dismiss alarm" else "关闭闹钟"
  val accent get() = if (countdown) 0xFF167A58.toInt() else 0xFFB04A0B.toInt()
  val icon get() = if (countdown) R.drawable.tt_alarm_hourglass else R.drawable.tt_alarm_focus

  fun encode(): String = JSONObject().put("id", id).put("end", end).put("title", title)
    .put("en", english).put("owner", owner).toString()

  companion object {
    fun decode(raw: String): AlarmEntry = JSONObject(raw).let {
      AlarmEntry(it.getString("id"), it.getLong("end"), it.optString("title"), it.optBoolean("en"),
        if (it.has("owner")) it.getString("owner") else null)
    }
  }
}
