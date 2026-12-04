package com.antidote.notificationpreviews

import android.app.NotificationManager
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID

class AntidoteNotificationPreviewsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AntidoteNotificationPreviews")

    Function("hasFirebaseMessaging") {
      val context = requireNotNull(appContext.reactContext)
      context.resources.getIdentifier("google_app_id", "string", context.packageName) != 0
    }

    Function("prepare") { userId: String ->
      PreviewAudience.prepare(requireNotNull(appContext.reactContext), userId)
    }

    Function("clearForOtherAccount") { userId: String? ->
      PreviewAudience.clearForOtherAccount(requireNotNull(appContext.reactContext), userId)
    }

    Function("clear") {
      PreviewAudience.clear(requireNotNull(appContext.reactContext))
    }
  }
}

internal object PreviewAudience {
  private fun preferences(context: Context) =
    context.getSharedPreferences("antidote_notification_previews", Context.MODE_PRIVATE)

  @Synchronized
  fun prepare(context: Context, userId: String): String {
    clearForOtherAccount(context, userId)
    val preferences = preferences(context)
    return preferences.getString("audience", null) ?: UUID.randomUUID().toString().also {
      check(preferences.edit().putString("owner", userId).putString("audience", it).commit())
    }
  }

  @Synchronized
  fun clearForOtherAccount(context: Context, userId: String?) {
    if (userId == null || preferences(context).getString("owner", null) != userId) clear(context)
  }

  @Synchronized
  fun clear(context: Context) {
    preferences(context).edit().clear().commit()
    context.getSystemService(NotificationManager::class.java)?.cancelAll()
  }

  @Synchronized
  fun withAudience(context: Context, audience: String?, show: () -> Unit) {
    if (audience != null && audience == preferences(context).getString("audience", null)) show()
  }
}
