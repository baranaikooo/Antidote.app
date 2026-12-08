package com.antidote.notificationpreviews

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.graphics.Color
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.delegates.FirebaseMessagingDelegate
import java.util.UUID

class AntidoteMessagingService : FirebaseMessagingService() {
  private val firebaseMessagingDelegate by lazy { FirebaseMessagingDelegate(this) }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val kind = remoteMessage.data["antidote_kind"]
    if (kind != "message" && kind != "voice_reply" && kind != "new_match") {
      firebaseMessagingDelegate.onMessageReceived(remoteMessage)
      return
    }

    val foreground = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
    val locked = getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == true
    if (foreground && !locked) return

    val manager = getSystemService(NotificationManager::class.java) ?: return
    if (!manager.areNotificationsEnabled()) return
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val open = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE)

    PreviewAudience.withAudience(this, remoteMessage.data["audience"]) {
      val channelId = notificationChannel(manager, kind)
      val genericTitle = when (kind) {
        "message" -> "Máš novú správu"
        "new_match" -> "Máš nové spojenie"
        else -> "Máš novú odpoveď"
      }
      val publicVersion = notification(channelId, open)
        .setContentTitle(genericTitle)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .build()
      val title = remoteMessage.data["preview_title"]?.takeIf { it.isNotBlank() } ?: genericTitle
      val privateVersion = notification(channelId, open)
        .setContentTitle(title)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setPublicVersion(publicVersion)
        .build()
      val id = remoteMessage.data["notification_id"] ?: remoteMessage.messageId ?: UUID.randomUUID().toString()
      manager.notify(id, 0, privateVersion)
    }
  }

  override fun onNewToken(token: String) {
    firebaseMessagingDelegate.onNewToken(token)
  }

  override fun onDeletedMessages() {
    firebaseMessagingDelegate.onDeletedMessages()
  }

  private fun notification(channelId: String, open: PendingIntent) =
    NotificationCompat.Builder(this, channelId)
      .setSmallIcon(R.drawable.ic_antidote_notification)
      .setColor(Color.rgb(184, 52, 54))
      .setContentIntent(open)
      .setAutoCancel(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setPriority(NotificationCompat.PRIORITY_HIGH)

  private fun notificationChannel(manager: NotificationManager, kind: String): String {
    val original = when (kind) {
      "message" -> "chat-messages"
      "new_match" -> "new-matches"
      else -> "voice-replies"
    }
    val id = "$original-private"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(id) == null) {
      val previous = manager.getNotificationChannel(original)
      val name = when (kind) {
        "message" -> "Správy"
        "new_match" -> "Nové spojenia"
        else -> "Hlasové odpovede"
      }
      val channel = NotificationChannel(id, name, previous?.importance ?: NotificationManager.IMPORTANCE_HIGH)
      channel.lockscreenVisibility = Notification.VISIBILITY_PRIVATE
      if (previous != null) {
        channel.setSound(previous.sound, previous.audioAttributes)
        channel.enableVibration(previous.shouldVibrate())
      }
      manager.createNotificationChannel(channel)
    }
    return id
  }
}
