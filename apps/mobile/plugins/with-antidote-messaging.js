const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Routes FCM messages through Antidote's audience check before Expo renders them.
 */
module.exports = function withAntidoteMessaging(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;

    app["meta-data"] = app["meta-data"] ?? [];
    const upsertMeta = (name, value) => {
      const existing = app["meta-data"].find((m) => m.$?.["android:name"] === name);
      if (existing) {
        existing.$["android:value"] = value;
      } else {
        app["meta-data"].push({
          $: { "android:name": name, "android:value": value },
        });
      }
    };

    upsertMeta("com.google.firebase.messaging.default_notification_channel_id", "chat-messages");
    cfg.modResults.manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const expoService = "expo.modules.notifications.service.ExpoFirebaseMessagingService";
    const antidoteService = "com.antidote.notificationpreviews.AntidoteMessagingService";
    app.service = (app.service ?? []).filter(
      (service) => ![expoService, antidoteService].includes(service.$["android:name"]),
    );
    app.service.push(
      { $: { "android:name": expoService, "tools:node": "remove" } },
      {
        $: {
          "android:name": antidoteService,
          "android:exported": "false",
          "tools:ignore": "Instantiatable",
        },
        "intent-filter": [
          { action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] },
        ],
      },
    );
    return cfg;
  });
};
