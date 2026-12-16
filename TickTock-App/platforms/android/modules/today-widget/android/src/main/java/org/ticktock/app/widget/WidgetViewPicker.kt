package org.ticktock.app.widget

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.graphics.Outline
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewOutlineProvider
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import kotlin.math.roundToInt

internal data class WidgetView(val key: String, val title: String)

internal object WidgetViews {
  private fun preferences(context: Context) = context.getSharedPreferences("task-widget-views", Context.MODE_PRIVATE)
  private fun key(id: Int, owner: String) = "$id/$owner"

  fun choices(snapshot: JSONObject): List<WidgetView> {
    val english = snapshot.optString("language") == "en"
    return buildList {
      add(WidgetView("today", if (english) "Today" else "今日"))
      add(WidgetView("all", if (english) "All pending tasks" else "全部待办"))
      val groups = snapshot.optJSONArray("groups")
      if (groups != null) for (i in 0 until groups.length()) {
        val group = groups.optJSONObject(i) ?: continue
        val id = group.optString("id")
        val label = group.optString("label")
        if (id.isNotEmpty() && label.isNotBlank()) add(WidgetView("group:$id", label))
      }
    }
  }

  fun current(context: Context, id: Int, snapshot: JSONObject): WidgetView {
    val saved = preferences(context).getString(key(id, snapshot.optString("owner")), "today")
    val choices = choices(snapshot)
    return choices.find { it.key == saved } ?: choices.first()
  }

  fun select(context: Context, id: Int, owner: String, scope: String) {
    val snapshot = WidgetSnapshot.current(context)
    val installed = AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
    if (id !in installed || owner != snapshot.optString("owner") || choices(snapshot).none { it.key == scope }) return
    preferences(context).edit().putString(key(id, owner), scope).apply()
    TodayWidgetProvider.redraw(context)
  }

  fun forget(context: Context, ids: IntArray) {
    val prefs = preferences(context)
    val edit = prefs.edit()
    val removed = ids.map { it.toString() }.toSet()
    for (key in prefs.all.keys) if (key.substringBefore('/') in removed) edit.remove(key)
    edit.apply()
  }
}

/** A launcher tap opens just the view selector, leaving the user on their home screen after selection. */
class WidgetViewPicker : Activity() {
  private var reveal: ValueAnimator? = null
  private var closing = false
  private var opensAbove = false
  private var entered = false
  private var positionedPanel: ScrollView? = null
  private val enterFallback = Runnable { windowReady() }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 34) {
      overrideActivityTransition(OVERRIDE_TRANSITION_OPEN, 0, 0)
      overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    }
    if (Build.VERSION.SDK_INT >= 33) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { dismissMenu() }
    }
    val owner = intent.data?.getQueryParameter("widgetOwner")
    val id = intent.data?.getQueryParameter("widgetId")?.toIntOrNull()
    val snapshot = WidgetSnapshot.current(this)
    if (id == null || owner.isNullOrBlank() || snapshot.optString("owner") != owner) {
      finish()
      return
    }
    val current = WidgetViews.current(this, id, snapshot)
    title = if (snapshot.optString("language") == "en") "Choose task list" else "选择清单"
    setContentView(R.layout.tt_widget_picker)
    val overlay = findViewById<FrameLayout>(R.id.tt_picker_overlay)
    val panel = findViewById<ScrollView>(R.id.tt_picker_panel)
    val list = findViewById<LinearLayout>(R.id.tt_picker_options)
    overlay.setOnClickListener { dismissMenu() }
    overlay.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    if (Build.VERSION.SDK_INT >= 28) panel.accessibilityPaneTitle = title

    for (choice in WidgetViews.choices(snapshot)) {
      val row = layoutInflater.inflate(R.layout.tt_widget_picker_option, list, false)
      val checked = choice.key == current.key
      val color = getColor(if (checked) R.color.tt_widget_menu_selected else R.color.tt_widget_menu_ink)
      row.findViewById<ImageView>(R.id.tt_option_icon).apply {
        setImageResource(when (choice.key) {
          "today" -> R.drawable.tt_widget_picker_calendar
          "all" -> R.drawable.tt_widget_picker_list
          else -> R.drawable.tt_widget_picker_folder
        })
        setColorFilter(color)
      }
      row.findViewById<TextView>(R.id.tt_option_title).apply {
        text = choice.title
        setTextColor(color)
        if (checked) setTypeface(typeface, Typeface.BOLD)
      }
      row.findViewById<ImageView>(R.id.tt_option_check).visibility = if (checked) View.VISIBLE else View.INVISIBLE
      row.contentDescription = choice.title
      row.accessibilityDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
          super.onInitializeAccessibilityNodeInfo(host, info)
          info.className = "android.widget.RadioButton"
          info.isCheckable = true
          info.isChecked = checked
        }
      }
      row.setOnClickListener {
        if (closing) return@setOnClickListener
        WidgetViews.select(this, id, owner, choice.key)
        dismissMenu()
      }
      list.addView(row)
    }
    overlay.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> placeMenu(overlay, panel) }
    // The callback is the normal trigger. Keep the watchdog beyond Quickstep's 500 ms
    // transition in case a launcher skips the callback for a non-animated window.
    if (Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled()) {
      windowReady()
    } else {
      panel.postDelayed(enterFallback, 750)
    }
  }

  private fun dp(value: Int) = (resources.displayMetrics.density * value).roundToInt()

  override fun onEnterAnimationComplete() {
    super.onEnterAnimationComplete()
    // Quickstep can animate the whole task even with FLAG_ACTIVITY_NO_ANIMATION.
    // Keep that surface empty until the launcher has released it.
    windowReady()
  }

  private fun windowReady() {
    entered = true
    positionedPanel?.let { showMenu(it) }
  }

  @Suppress("OVERRIDE_DEPRECATION")
  override fun onBackPressed() = dismissMenu()

  @Suppress("DEPRECATION")
  override fun finish() {
    super.finish()
    if (Build.VERSION.SDK_INT < 34) overridePendingTransition(0, 0)
  }

  private fun dismissMenu() {
    if (closing || isFinishing) return
    closing = true
    reveal?.reverse() ?: finish()
  }

  override fun onDestroy() {
    positionedPanel?.removeCallbacks(enterFallback)
    reveal?.removeAllListeners()
    reveal?.cancel()
    super.onDestroy()
  }

  private fun showMenu(panel: ScrollView) {
    if (!entered || closing || isFinishing || isDestroyed || reveal != null) return
    panel.removeCallbacks(enterFallback)
    // Clip the surface and its shadow together, without scaling the text or moving the window.
    val radius = (panel.background as GradientDrawable).cornerRadius
    var progress = 0f
    panel.outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        val height = (view.height * progress).roundToInt()
        val top = if (opensAbove) view.height - height else 0
        outline.setRoundRect(0, top, view.width, top + height, radius)
      }
    }
    reveal = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 180
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        progress = it.animatedValue as Float
        // The menu overlaps task text. Reveal an opaque surface to keep both labels legible.
        panel.visibility = if (panel.measuredHeight * progress >= 1f) View.VISIBLE else View.INVISIBLE
        panel.invalidateOutline()
      }
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) {
          if (closing) finish()
        }
      })
      start()
    }
  }

  private fun placeMenu(overlay: View, panel: ScrollView) {
    val origin = IntArray(2).also { overlay.getLocationOnScreen(it) }
    val safe = Rect().also { overlay.getWindowVisibleDisplayFrame(it) }
    safe.offset(-origin[0], -origin[1])
    if (!safe.intersect(0, 0, overlay.width, overlay.height)) return
    safe.inset(dp(12), dp(8))
    if (safe.isEmpty) return
    val anchor = intent.sourceBounds?.let { Rect(it).apply { offset(-origin[0], -origin[1]) } }
      ?.takeIf { Rect.intersects(it, safe) }
    val width = minOf(dp(216), safe.width())
    val gap = dp(5)
    val below = anchor?.let { safe.bottom - it.bottom - gap } ?: safe.height()
    val above = anchor?.let { it.top - safe.top - gap } ?: 0
    val maxHeight = maxOf(dp(48), below, above).coerceAtMost(safe.height())
    panel.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(maxHeight, View.MeasureSpec.AT_MOST))
    val height = panel.measuredHeight
    val x = anchor?.left ?: (safe.centerX() - width / 2)
    opensAbove = anchor != null && below < height && above > below
    val y = when {
      anchor == null -> safe.centerY() - height / 2
      opensAbove -> anchor.top - gap - height
      else -> anchor.bottom + gap
    }
    panel.translationX = x.coerceIn(safe.left, safe.right - width).toFloat()
    panel.translationY = y.coerceIn(safe.top, safe.bottom - height).toFloat()
    if (panel.layoutParams.width != width || panel.layoutParams.height != height) {
      panel.layoutParams = panel.layoutParams.apply { this.width = width; this.height = height }
    }
    positionedPanel = panel
    showMenu(panel)
  }
}
