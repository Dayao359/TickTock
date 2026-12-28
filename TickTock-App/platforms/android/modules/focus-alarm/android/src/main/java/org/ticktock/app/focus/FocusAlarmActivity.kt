package org.ticktock.app.focus

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.TextUtils
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Date

class FocusAlarmActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private var shown: AlarmEntry? = null
  private val tick = Runnable { refresh() }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    refresh()
  }
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    refresh()
  }

  private fun refresh() {
    handler.removeCallbacks(tick)
    val ringing = FocusAlarm.ringing(this)
    val entry = ringing.find { it.uri == intent.data } ?: ringing.firstOrNull()
    if (entry == null) { finish(); return }
    if (entry != shown) { shown = entry; render(entry) }
    handler.postDelayed(tick, 350)
  }
  private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
  private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radius).toFloat()
  }
  private fun render(entry: AlarmEntry) {
    val surface = if (entry.countdown) 0xFF0F2923.toInt() else 0xFF302217.toInt()
    val accent = if (entry.countdown) 0xFF84E4B7.toInt() else 0xFFFFBB87.toInt()
    window.statusBarColor = surface
    window.navigationBarColor = surface
    val stack = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(24), dp(24), dp(24), dp(24))
    }
    fun params(w: Int, h: Int, gap: Int = 0) = LinearLayout.LayoutParams(w, h).apply { topMargin = dp(gap) }
    stack.addView(ImageView(this).apply {
      setImageResource(entry.icon)
      setColorFilter(accent)
      setPadding(dp(17), dp(17), dp(17), dp(17))
      background = rounded(if (entry.countdown) 0xFF1C483B.toInt() else 0xFF533722.toInt(), 40)
      importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }, params(dp(74), dp(74)))
    stack.addView(TextView(this).apply {
      text = android.text.format.DateFormat.getTimeFormat(this@FocusAlarmActivity).format(Date(entry.end))
      textSize = 18f; setTextColor(accent); gravity = Gravity.CENTER
    }, params(-1, -2, 24))
    stack.addView(TextView(this).apply {
      text = entry.heading
      textSize = 32f; setTypeface(typeface, Typeface.BOLD); setTextColor(Color.WHITE); gravity = Gravity.CENTER
    }, params(-1, -2, 6))
    stack.addView(TextView(this).apply {
      text = entry.detail
      textSize = 18f; setTextColor(0xFFE6E4DF.toInt()); gravity = Gravity.CENTER
      maxLines = 4; ellipsize = TextUtils.TruncateAt.END
    }, params(-1, -2, 12))
    stack.addView(Button(this).apply {
      text = entry.dismissLabel; isAllCaps = false; textSize = 17f; minHeight = dp(52)
      background = rounded(accent, 16); setTextColor(surface)
      setOnClickListener { dismissAlarm() }
    }, params(-1, -2, 40))
    setContentView(ScrollView(this).apply {
      isVerticalScrollBarEnabled = false
      isFillViewport = true
      setBackgroundColor(surface)
      addView(stack)
    })
  }
  private fun dismissAlarm() {
    shown?.let { FocusAlarm.dismiss(this, it.uri) }
    refresh()
  }
  @Deprecated("Required for back navigation on older Android versions")
  override fun onBackPressed() { dismissAlarm() }
  override fun onDestroy() { handler.removeCallbacks(tick); super.onDestroy() }
}
