package org.ticktock.app.update

import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import java.io.File
import java.net.URI

internal class ApkDownload(private val context: Context) {
  private val manager = context.getSystemService(DownloadManager::class.java)
  private val prefs = context.getSharedPreferences("apk-download", Context.MODE_PRIVATE)
  private val packageManager = context.packageManager
  private fun file(build: Int) = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "ticktock-$build.apk")
  @Suppress("DEPRECATION")
  private fun installed() = packageManager.getPackageInfo(context.packageName, 0).versionCode

  @Synchronized fun start(build: Int) {
    require(build > installed()) { "安装包版本无效" }
    val previous = status()
    if (prefs.getInt("build", 0) == build && previous["phase"] in listOf("download", "ready")) return
    val info = packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    val manifest = URI(info.metaData.getString("expo.modules.updates.EXPO_UPDATE_URL") ?: error("更新地址未配置"))
    require(manifest.scheme == "https" || (manifest.scheme == "http" && manifest.host == "127.0.0.1"))
    val url = manifest.resolve("builds/$build.apk")
    val previousId = prefs.getLong("id", -1)
    if (previousId >= 0) manager.remove(previousId)
    val target = file(build)
    if (target.exists() && !target.delete()) error("无法写入安装包")
    val request = DownloadManager.Request(Uri.parse(url.toString())).setTitle("TickTock 安装包")
      .setMimeType("application/vnd.android.package-archive")
      .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
      .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, target.name)
    val id = manager.enqueue(request)
    prefs.edit().putLong("id", id).putInt("build", build)
      .putBoolean("installOffered", false).remove("invalid").commit()
  }

  @Synchronized fun cancel(): Boolean {
    if (status()["phase"] != "download") return false
    val id = prefs.getLong("id", -1)
    // Removing the system job also removes its partial APK and notification.
    manager.remove(id)
    prefs.edit().clear().commit()
    return true
  }

  @Synchronized fun status(): Map<String, Any> {
    val id = prefs.getLong("id", -1)
    if (id < 0) return mapOf("phase" to "idle")
    val build = prefs.getInt("build", 0)
    if (build <= installed()) {
      manager.remove(id)
      prefs.edit().clear().apply()
      return mapOf("phase" to "idle")
    }
    val failed = mapOf("phase" to "failed", "build" to build)
    if (prefs.getBoolean("invalid", false)) return failed
    manager.query(DownloadManager.Query().setFilterById(id)).use { row ->
      if (row == null || !row.moveToFirst()) return failed
      fun value(column: String) = row.getLong(row.getColumnIndexOrThrow(column))
      val systemStatus = value(DownloadManager.COLUMN_STATUS).toInt()
      val phase = when (systemStatus) {
        DownloadManager.STATUS_SUCCESSFUL -> if (file(build).isFile) "ready" else "failed"
        DownloadManager.STATUS_FAILED -> "failed"
        else -> "download"
      }
      val waiting = if (systemStatus == DownloadManager.STATUS_PAUSED) {
        when (value(DownloadManager.COLUMN_REASON).toInt()) {
          DownloadManager.PAUSED_WAITING_FOR_NETWORK -> "network"
          DownloadManager.PAUSED_QUEUED_FOR_WIFI -> "wifi"
          else -> "retry"
        }
      } else ""
      return mapOf("phase" to phase, "build" to build, "waiting" to waiting,
        "pendingInstall" to !prefs.getBoolean("installOffered", false), "bytes" to value(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR),
        "total" to value(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
    }
  }

  @Suppress("DEPRECATION")
  @Synchronized fun install(activity: Activity): Boolean {
    val build = prefs.getInt("build", 0)
    check(status()["phase"] == "ready")
    val info = packageManager.getPackageArchiveInfo(file(build).path, PackageManager.GET_SIGNATURES)
    val local = packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
    require(info != null && info.packageName == context.packageName && info.versionCode == build &&
      !info.signatures.isNullOrEmpty() && info.signatures!!.toSet() == local.signatures?.toSet()) {
      // A successful DownloadManager job may still contain an unusable file. A retry must fetch it again.
      prefs.edit().putBoolean("invalid", true).apply()
      "安装包与当前应用不匹配"
    }
    if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
      activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName)))
      prefs.edit().putBoolean("installOffered", true).apply()
      return false
    }
    val uri = manager.getUriForDownloadedFile(prefs.getLong("id", -1)) ?: run {
      prefs.edit().putBoolean("invalid", true).apply()
      error("安装包不可用")
    }
    activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    prefs.edit().putBoolean("installOffered", true).apply()
    return true
  }
}
