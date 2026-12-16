package org.ticktock.app.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import expo.modules.updates.IUpdatesController
import expo.modules.updates.UpdatesController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class UpdateDownloadService : Service() {
  private val scope = CoroutineScope(Dispatchers.Main + Job())
  private var transfer: Job? = null
  private var result: Result<String>? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (transfer != null) return START_NOT_STICKY
    val channel = "app-updates"
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(channel, "应用更新", NotificationManager.IMPORTANCE_LOW))
    }
    val notice = NotificationCompat.Builder(this, channel)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle("正在下载 TickTock 更新")
      .setProgress(0, 0, true)
      .setOngoing(true)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      notice.setContentIntent(PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    try {
      startForeground(407, notice.build())
      transfer = scope.launch {
        result = runCatching {
          val cancellation = requireNotNull(UpdateDownloadJob.cancellation)
          when (val fetched = withContext(cancellation) { UpdatesController.instance.fetchUpdate() }) {
            is IUpdatesController.FetchUpdateResult.Success -> fetched.update.id.toString()
            is IUpdatesController.FetchUpdateResult.ErrorResult -> throw fetched.error
            else -> error("No compatible update was downloaded")
          }
        }
        stopSelf()
      }
    } catch (e: Exception) {
      result = Result.failure(e)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }

  override fun onDestroy() {
    if (result == null) UpdateDownloadJob.cancellation?.cancel()
    scope.cancel()
    stopForeground(STOP_FOREGROUND_REMOVE)
    UpdateDownloadJob.finish(result ?: Result.failure(IllegalStateException("Update download interrupted")))
    super.onDestroy()
  }
}
