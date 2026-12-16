package org.ticktock.app.update

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues
import expo.modules.updates.procedures.FetchUpdateCancellation
import kotlinx.coroutines.CompletableDeferred

class UpdateDownloadModule : Module() {
  private val apk by lazy { ApkDownload(requireNotNull(appContext.reactContext).applicationContext) }
  override fun definition() = ModuleDefinition {
    Name("TickTockUpdateDownload")
    AsyncFunction("startApk") { build: Int -> apk.start(build) }
    AsyncFunction("cancelApk") { apk.cancel() }
    AsyncFunction("apkStatus") { apk.status() }
    AsyncFunction("installApk") { apk.install(requireNotNull(appContext.currentActivity)) }
      .runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)
    (AsyncFunction("download") Coroutine { ->
      val context = requireNotNull(appContext.reactContext).applicationContext
      UpdateDownloadJob.start(context).await()
    }).runOnQueue(Queues.MAIN)
    (AsyncFunction("cancelDownload") Coroutine { -> UpdateDownloadJob.cancelAndWait() }).runOnQueue(Queues.MAIN)
  }
}

internal object UpdateDownloadJob {
  private var pending: CompletableDeferred<String?>? = null
  var cancellation: FetchUpdateCancellation? = null
    private set

  @Synchronized fun start(context: Context): CompletableDeferred<String?> {
    pending?.let { return it }
    val job = CompletableDeferred<String?>()
    pending = job
    cancellation = FetchUpdateCancellation()
    try {
      ContextCompat.startForegroundService(context, Intent(context, UpdateDownloadService::class.java))
    } catch (e: Exception) {
      finish(Result.failure(e))
    }
    return job
  }

  suspend fun cancelAndWait(): Boolean {
    val job = synchronized(this) {
      val current = pending ?: return false
      if (cancellation?.cancel() != true) return false
      current
    }
    job.join()
    return true
  }

  @Synchronized fun finish(result: Result<String>) {
    val job = pending ?: return
    pending = null
    val cancelled = cancellation?.cancelled == true
    cancellation = null
    if (cancelled) job.complete(null)
    else result.fold({ job.complete(it) }, { job.completeExceptionally(it) })
  }
}
