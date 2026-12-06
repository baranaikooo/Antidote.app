package com.antidote.app;

import android.app.NotificationManager;
import android.content.Context;
import android.content.res.Configuration;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.UUID;

@CapacitorPlugin(name = "AppChrome")
public class AppChromePlugin extends Plugin {
    static final Object PREVIEW_LOCK = new Object();
    static final String PREVIEW_PREFERENCES = "antidote_notification_previews";
    static final String PREVIEW_AUDIENCE = "audience";
    static final String PREVIEW_OWNER = "owner";
    static final String STARTUP_NOTIFICATION_PREFERENCES = "antidote_startup_notifications";
    static final String STARTUP_NOTIFICATION_PENDING = "grant_pending";

    static String preparePreviewAudience(Context context, String owner) {
        synchronized (PREVIEW_LOCK) {
            SharedPreferences preferences = context.getSharedPreferences(PREVIEW_PREFERENCES, Context.MODE_PRIVATE);
            String currentOwner = preferences.getString(PREVIEW_OWNER, null);
            String audience = preferences.getString(PREVIEW_AUDIENCE, null);
            if (!owner.equals(currentOwner) || audience == null) {
                if (!owner.equals(currentOwner)) {
                    NotificationManager manager = context.getSystemService(NotificationManager.class);
                    if (manager != null) manager.cancelAll();
                }
                audience = UUID.randomUUID().toString();
                preferences.edit().clear().putString(PREVIEW_OWNER, owner).putString(PREVIEW_AUDIENCE, audience).commit();
            }
            return audience;
        }
    }

    static void clearPreviewAudience(Context context) {
        synchronized (PREVIEW_LOCK) {
            context.getSharedPreferences(PREVIEW_PREFERENCES, Context.MODE_PRIVATE).edit().clear().commit();
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) manager.cancelAll();
        }
    }

    static boolean hasMatchingPreviewAudience(Context context, String audience) {
        if (audience == null) return false;
        String activeAudience = context
            .getSharedPreferences(PREVIEW_PREFERENCES, Context.MODE_PRIVATE)
            .getString(PREVIEW_AUDIENCE, null);
        return audience.equals(activeAudience);
    }

    static boolean hasFirebaseConfiguration(Context context) {
        return context.getResources().getIdentifier("google_app_id", "string", context.getPackageName()) != 0;
    }

    @PluginMethod
    public void hasFirebaseMessaging(PluginCall call) {
        call.resolve(new JSObject()
            .put("available", hasFirebaseConfiguration(getContext()))
            .put("supportsPrivatePreview", true)
            .put("supportsChannels", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O));
    }

    @PluginMethod
    public void readStartupNotificationGrant(PluginCall call) {
        boolean pending = getContext().getSharedPreferences(STARTUP_NOTIFICATION_PREFERENCES, Context.MODE_PRIVATE)
            .getBoolean(STARTUP_NOTIFICATION_PENDING, false);
        call.resolve(new JSObject().put("pending", pending));
    }

    @PluginMethod
    public void consumeStartupNotificationGrant(PluginCall call) {
        getContext().getSharedPreferences(STARTUP_NOTIFICATION_PREFERENCES, Context.MODE_PRIVATE)
            .edit().remove(STARTUP_NOTIFICATION_PENDING).apply();
        call.resolve();
    }

    void notifyStartupNotificationGrant() {
        notifyListeners("startupNotificationGrant", new JSObject(), true);
    }

    @PluginMethod
    public void prepareNotificationPreview(PluginCall call) {
        String owner = call.getString("userId");
        if (owner == null) {
            call.reject("Account required");
            return;
        }
        String audience = preparePreviewAudience(getContext(), owner);
        call.resolve(new JSObject().put("audience", audience));
    }

    @PluginMethod
    public void clearNotificationPreview(PluginCall call) {
        clearPreviewAudience(getContext());
        call.resolve();
    }

    @Override
    public void load() {
        int nightMode = getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        getActivity().runOnUiThread(() -> applyTheme(nightMode == Configuration.UI_MODE_NIGHT_YES));
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark"));
        getActivity().runOnUiThread(() -> {
            applyTheme(dark);
            call.resolve();
        });
    }

    private void applyTheme(boolean dark) {
        // Match the application's light (--light-canvas: #f3f1ee) and dark (--dark-canvas: #151214) backgrounds.
        int color = dark ? 0xff151214 : 0xfff3f1ee;
        Window window = getActivity().getWindow();
        window.getDecorView().setBackgroundColor(color);
        View webView = getBridge().getWebView();
        if (webView.getParent() instanceof View container) {
            container.setBackgroundColor(color);
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? color : Color.BLACK);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.setNavigationBarDividerColor(Color.TRANSPARENT);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
    }
}
