import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const withAntidoteMessaging = require("./with-antidote-messaging.js");

describe("withAntidoteMessaging", () => {
  it("keeps FCM routing and suppresses only the custom service lint false positive", async () => {
    const config = withAntidoteMessaging({ name: "Antidote", slug: "antidote" });
    const modResults = {
      manifest: {
        $: {},
        application: [
          {
            $: {},
            service: [
              {
                $: {
                  "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService",
                },
              },
            ],
          },
        ],
      },
    };
    const result = await config.mods.android.manifest({
      modResults,
      modRequest: {},
    });
    const app = result.modResults.manifest.application[0];
    const service = app.service.find(
      ({ $ }) => $["android:name"] === "com.antidote.notificationpreviews.AntidoteMessagingService",
    );

    expect(app.service).toContainEqual({
      $: {
        "android:name": "expo.modules.notifications.service.ExpoFirebaseMessagingService",
        "tools:node": "remove",
      },
    });
    expect(service).toEqual({
      $: {
        "android:name": "com.antidote.notificationpreviews.AntidoteMessagingService",
        "android:exported": "false",
        "tools:ignore": "Instantiatable",
      },
      "intent-filter": [
        { action: [{ $: { "android:name": "com.google.firebase.MESSAGING_EVENT" } }] },
      ],
    });
  });
});
