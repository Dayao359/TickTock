package org.ticktock.app.focus

import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

/** Own the sound and vibration for their whole lifetime, including while React is suspended. */
class AlarmRingService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var audioFocus: AudioFocusRequest? = null
  private val audio by lazy { requireNotNull(getSystemService(AudioManager::class.java)) }
  @Suppress("DEPRECATION")
  private val vibrator by lazy { requireNotNull(getSystemService(Vibrator::class.java)) }
  private var playing = false
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    val current = player ?: return@OnAudioFocusChangeListener
    if (change == AudioManager.AUDIOFOCUS_GAIN) current.start()
    else if (change < 0 && current.isPlaying) current.pause()
  }

  override fun onCreate() { super.onCreate(); instance = this }
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    refresh()
    return START_NOT_STICKY
  }
  override fun onBind(intent: Intent?): IBinder? = null

  private fun refresh() {
    handler.removeCallbacksAndMessages(null)
    val active = FocusAlarm.ringing(this)
    val entry = active.firstOrNull()
    if (entry == null) {
      stopPlayback()
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return
    }
    startForeground(FocusAlarm.NOTIFICATION, FocusAlarm.notification(this, entry))
    if (!playing) {
      playing = true
      startPlayback()
    }
    val firstTimeout = active.minOf { FocusAlarm.remaining(this, it) }.coerceAtLeast(1)
    val lastTimeout = active.maxOf { FocusAlarm.remaining(this, it) }.coerceAtLeast(1)
    val lock = wakeLock ?: requireNotNull(getSystemService(PowerManager::class.java))
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TickTock:AlarmPlayback").also {
        it.setReferenceCounted(false)
        wakeLock = it
      }
    lock.acquire(lastTimeout + 1_000)
    handler.postDelayed({ FocusAlarm.expire(this); refresh() }, firstTimeout + 1)
  }

  @Suppress("DEPRECATION")
  private fun startPlayback() {
    val channel = if (Build.VERSION.SDK_INT >= 26) FocusAlarm.notifications(this).getNotificationChannel(FocusAlarm.CHANNEL) else null
    if (channel != null && channel.importance < NotificationManager.IMPORTANCE_DEFAULT) return
    val tone = if (channel == null) RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) else channel.sound
    if (tone != null) {
      val granted = if (Build.VERSION.SDK_INT >= 26) {
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(FocusAlarm.audioAttributes).setOnAudioFocusChangeListener(focusListener, handler).build()
        audioFocus = request
        audio.requestAudioFocus(request)
      } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      if (granted == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
        val backup = Uri.parse("android.resource://" + packageName + "/" + R.raw.tt_alarm_chime)
        for (source in listOf(tone, backup)) {
          val clip = MediaPlayer()
          try {
            clip.setAudioAttributes(FocusAlarm.audioAttributes)
            clip.setDataSource(this, source)
            clip.isLooping = true
            clip.prepare()
            clip.start()
            player = clip
            break
          } catch (error: Exception) {
            clip.release()
            Log.w("TickTockAlarm", "Alarm tone could not be opened", error)
          }
        }
      }
    }
    if (channel == null || channel.shouldVibrate()) {
      if (Build.VERSION.SDK_INT >= 26) {
        vibrator.vibrate(VibrationEffect.createWaveform(FocusAlarm.vibration, 0), FocusAlarm.audioAttributes)
      } else vibrator.vibrate(FocusAlarm.vibration, 0, FocusAlarm.audioAttributes)
    }
  }
  @Suppress("DEPRECATION")
  private fun stopPlayback() {
    if (!playing) return
    playing = false
    player?.release()
    player = null
    vibrator.cancel()
    if (Build.VERSION.SDK_INT >= 26) audioFocus?.let(audio::abandonAudioFocusRequest)
    else audio.abandonAudioFocus(focusListener)
    audioFocus = null
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }
  override fun onDestroy() {
    if (instance === this) instance = null
    handler.removeCallbacksAndMessages(null)
    stopPlayback()
    super.onDestroy()
  }
  companion object {
    private var instance: AlarmRingService? = null
    fun refreshIfRunning(): Boolean {
      val service = instance ?: return false
      service.refresh()
      return true
    }
  }
}
