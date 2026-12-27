package org.ticktock.app.widget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.widget.Toast
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener

/** Android owns the job lifetime, including when the widget wakes a cold process. */
class CompleteTaskService : JobService() {
  private val jobs = mutableMapOf<Int, Run>()
  private val main = Handler(Looper.getMainLooper())

  override fun onStartJob(params: JobParameters): Boolean {
    val owner = params.extras.getString("owner") ?: return false
    val id = params.extras.getString("id") ?: return false
    val scope = params.extras.getString("scope") ?: "today"
    val host = (application as ReactApplication).reactHost
    if (host == null || !visibleTask(this, owner, id, scope, params.extras.getString("completedDay") ?: widgetDayKey())) {
      WidgetCompletionFeedback.end(this, owner, id)
      return false
    }
    WidgetCompletionFeedback.begin(this, owner, id)
    val run = Run(params, owner, id, scope, host)
    jobs[params.jobId] = run
    run.start()
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    jobs.remove(params.jobId)?.dispose()
    return true
  }

  private inner class Run(
    val params: JobParameters, val owner: String, val id: String, val scope: String, val host: ReactHost
  ) : ReactInstanceEventListener, HeadlessJsTaskEventListener {
    var context: HeadlessJsTaskContext? = null
    var taskId: Int? = null
    val bootTimeout = Runnable { finish(retry = true) }
    private val startHost = Runnable {
      main.postDelayed(bootTimeout, 45_000)
      host.addReactInstanceEventListener(this)
      val current = host.currentReactContext
      if (current?.hasActiveReactInstance() == true) onReactContextInitialized(current)
      else host.start()
    }

    fun start() {
      // A warm SQLite write can finish in a single frame. Keep the checked row
      // visible before writing, so neither a live reload nor a push can hide it early.
      main.postDelayed(startHost, WidgetCompletionFeedback.remaining(owner, id))
    }

    override fun onReactContextInitialized(context: ReactContext) {
      if (jobs[params.jobId] !== this || taskId != null) return
      main.removeCallbacks(bootTimeout)
      val data = Arguments.createMap().apply {
        putString("owner", owner)
        putString("id", id)
        putString("scope", scope)
        if (params.extras.containsKey("completedMillis")) {
          putDouble("completedMillis", params.extras.getLong("completedMillis").toDouble())
          putString("completedDay", params.extras.getString("completedDay"))
        }
      }
      val tasks = HeadlessJsTaskContext.getInstance(context)
      this.context = tasks
      tasks.addTaskEventListener(this)
      taskId = tasks.startTask(HeadlessJsTaskConfig("TickTockTodayComplete", data, 90_000, true))
    }

    override fun onHeadlessJsTaskStart(taskId: Int) {}
    override fun onHeadlessJsTaskFinish(taskId: Int) {
      if (taskId == this.taskId) finish(retry = false)
    }

    private fun finish(retry: Boolean) {
      if (jobs[params.jobId] !== this) return
      jobs.remove(params.jobId)
      dispose()
      jobFinished(params, retry)
    }

    fun dispose() {
      main.removeCallbacks(startHost)
      main.removeCallbacks(bootTimeout)
      host.removeReactInstanceEventListener(this)
      context?.removeTaskEventListener(this)
      WidgetCompletionFeedback.end(this@CompleteTaskService, owner, id)
    }
  }

  companion object {
    private const val FIRST_JOB = 0x54300000
    private fun visibleTask(context: Context, owner: String, id: String, scope: String, date: String): Boolean {
      val snapshot = WidgetSnapshot.current(context)
      return owner.isNotEmpty() && snapshot.optString("owner") == owner &&
        WidgetSnapshot.rows(snapshot, scope, date).any { it.optString("id") == id }
    }

    fun enqueue(context: Context, owner: String, id: String, scope: String) {
      // A queued job may run in a cold process after midnight. Keep the tap time across retries.
      val completedMillis = System.currentTimeMillis()
      val completedDay = widgetDayKey(completedMillis)
      if (WidgetCompletionFeedback.isChecked(owner, id) || !visibleTask(context, owner, id, scope, completedDay)) return
      val scheduler = context.getSystemService(JobScheduler::class.java)
      val component = ComponentName(context, CompleteTaskService::class.java)
      val pending = scheduler.allPendingJobs
      if (pending.any { it.service == component && it.extras.getString("owner") == owner && it.extras.getString("id") == id }) return
      val used = pending.map { it.id }.toSet()
      val jobId = generateSequence(FIRST_JOB) { it + 1 }.first { it !in used }
      val extras = PersistableBundle().apply {
        putString("owner", owner)
        putString("id", id)
        putString("scope", scope)
        putLong("completedMillis", completedMillis)
        putString("completedDay", completedDay)
      }
      fun builder() = JobInfo.Builder(jobId, component).setExtras(extras)
      val scheduled = runCatching {
        (Build.VERSION.SDK_INT >= 31 && scheduler.schedule(builder().setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS)
          || scheduler.schedule(builder().setOverrideDeadline(0).build()) == JobScheduler.RESULT_SUCCESS
      }.getOrDefault(false)
      if (scheduled) WidgetCompletionFeedback.begin(context, owner, id)
      else {
        val english = WidgetSnapshot.current(context).optString("language") == "en"
        Toast.makeText(context, if (english) "Could not complete task." else "暂时无法完成任务", Toast.LENGTH_SHORT).show()
      }
    }
  }
}
