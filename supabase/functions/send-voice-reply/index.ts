import { createClient } from "npm:@supabase/supabase-js@2.108.2";
import { importPKCS8, SignJWT } from "npm:jose@6.1.3";
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  notificationGenericTitle,
  notificationPreviewTitle,
  type NotificationKind,
} from "./notification-copy.ts";

const secret = Deno.env.get("VOICE_REPLY_WEBHOOK_SECRET");
const serviceAccount = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
const expoAccessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
const googleTokenUrl = "https://oauth2.googleapis.com/token";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

type DeliveryDevice = {
  lease: string;
  device_session: string | null;
  token: string | null;
  platform?: "android" | "ios" | null;
  is_message: boolean;
  notification_kind?: NotificationKind | null;
  sender_name: string | null;
  sender_gender: string | null;
  audience: string | null;
};

async function getGoogleToken(account: {
  client_email: string;
  private_key: string;
}) {
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(account.client_email)
    .setAudience(googleTokenUrl)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(await importPKCS8(account.private_key, "RS256"));
  const response = await fetch(googleTokenUrl, {
    method: "POST",
    signal: AbortSignal.timeout(7000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`Firebase authentication status ${response.status}`);
  }
  const { access_token: token } = await response.json();
  if (typeof token !== "string") {
    throw new Error("Missing Firebase access token");
  }
  return token;
}

async function sendExpoIosNotification(
  device: DeliveryDevice,
  kind: NotificationKind,
  ticket: string,
) {
  const preview = device.audience
    ? notificationPreviewTitle(kind, device.sender_name, device.sender_gender)
    : "";
  const title = preview || notificationGenericTitle(kind);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (expoAccessToken) {
    headers.Authorization = `Bearer ${expoAccessToken}`;
  }
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    signal: AbortSignal.timeout(7000),
    headers,
    body: JSON.stringify({
      to: device.token,
      title: "Antidote",
      body: title,
      sound: "default",
      data: {
        antidote_kind: kind,
        notification_id: ticket,
      },
    }),
  });
  if (!response.ok) {
    throw new Error(`Expo push status ${response.status}`);
  }
  const payload = await response.json().catch(() => null);
  const entry = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
  if (entry?.status === "error") {
    if (entry?.details?.error === "DeviceNotRegistered") {
      return device.device_session;
    }
    throw new Error(`Expo push error ${entry?.details?.error ?? "unknown"}`);
  }
  return device.device_session;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const signature = request.headers.get("x-voice-reply-signature") ?? "";
  if (!secret || !/^[a-f0-9]{64}$/.test(signature)) {
    return new Response(null, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const ticket = payload?.ticket;
  if (typeof ticket !== "string" || !uuid.test(ticket)) {
    return new Response(null, { status: 400 });
  }
  const expected = createHmac("sha256", secret).update(ticket).digest("hex");
  if (!timingSafeEqual(encoder.encode(signature), encoder.encode(expected))) {
    return new Response(null, { status: 401 });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );

    const claimNew = await supabase.rpc("claim_push_notification_attempt", {
      p_ticket: ticket,
    });
    const claim =
      claimNew.error?.code === "PGRST202" || claimNew.error?.code === "42883"
        ? await supabase.rpc("claim_android_notification_attempt", {
            p_ticket: ticket,
          })
        : claimNew;

    if (claim.error) throw new Error(`Device lookup failed (${claim.error.code})`);
    const devices = claim.data as DeliveryDevice[] | null;
    if (!devices?.length) return new Response(null, { status: 204 });

    const lease = devices[0].lease;
    const recipients = devices.filter(
      (device) => device.token !== null && device.device_session !== null,
    );
    const hasAndroid = recipients.some((d) => (d.platform ?? "android") === "android");
    if (hasAndroid && !serviceAccount) return new Response(null, { status: 503 });

    const account = serviceAccount ? JSON.parse(serviceAccount) : null;
    const accessToken =
      hasAndroid && account ? await getGoogleToken(account) : null;
    const project = account ? encodeURIComponent(account.project_id) : "";

    const results = await Promise.allSettled(
      recipients.map(async (device) => {
        const kind: NotificationKind =
          device.notification_kind ?? (device.is_message ? "message" : "voice_reply");

        if (device.platform === "ios") {
          return await sendExpoIosNotification(device, kind, ticket);
        }

        const title = notificationGenericTitle(kind);
        const channelId =
          kind === "message"
            ? "chat-messages"
            : kind === "new_match"
              ? "new-matches"
              : "voice-replies";
        const fcmPayload =
          device.audience === null
            ? {
                notification: { title },
                android: {
                  ttl: "86400s",
                  notification: {
                    channel_id: channelId,
                    tag: ticket,
                    visibility: "PUBLIC",
                  },
                },
              }
            : {
                data: {
                  antidote_kind: kind,
                  sender_name: device.sender_name ?? "",
                  preview_title: notificationPreviewTitle(
                    kind,
                    device.sender_name,
                    device.sender_gender,
                  ),
                  audience: device.audience,
                  notification_id: ticket,
                },
                android: { ttl: "86400s", priority: "HIGH" },
              };

        const result = await fetch(
          `https://fcm.googleapis.com/v1/projects/${project}/messages:send`,
          {
            method: "POST",
            signal: AbortSignal.timeout(7000),
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              message: {
                token: device.token,
                ...fcmPayload,
              },
            }),
          },
        );
        if (result.ok) return device.device_session;
        if (result.status === 404) {
          const errPayload = await result.json().catch(() => null);
          if (
            errPayload?.error?.details?.some(
              (detail: { errorCode?: string }) => detail.errorCode === "UNREGISTERED",
            )
          ) {
            return device.device_session;
          }
        }
        throw new Error(`FCM status ${result.status}`);
      }),
    );

    const retry = results.some((result) => result.status === "rejected");
    const { error: finishError } = await supabase.rpc(
      "finish_android_notification_attempt",
      {
        p_ticket: ticket,
        p_lease: lease,
        p_settled: results.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : [],
        ),
        p_retry: retry,
      },
    );
    if (finishError) {
      throw new Error(
        `Could not acknowledge notification attempt (${finishError.code})`,
      );
    }
    if (retry) {
      console.warn("Retrying one or more push notification deliveries");
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : "Push notification delivery failed",
    );
    return new Response(null, { status: 502 });
  }
});
