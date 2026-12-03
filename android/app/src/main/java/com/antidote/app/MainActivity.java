package com.antidote.app;

import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

public class MainActivity extends BridgeActivity {
    static volatile boolean visible;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppChromePlugin.class);
        registerPlugin(AndroidUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void load() {
        if (usesLegacyWebOrigin()) {
            config = CapConfig.loadFromAssets(this, "legacy");
        }
        super.load();
    }

    private boolean usesLegacyWebOrigin() {
        SharedPreferences preferences = getSharedPreferences("antidote", MODE_PRIVATE);
        String key = "usesLegacyWebOrigin";
        if (preferences.contains(key)) return preferences.getBoolean(key, true);

        // Existing WebViews keep their sign-in state and local drafts on the original origin.
        boolean installedBeforeTransition = true;
        try {
            PackageInfo app = getPackageManager().getPackageInfo(getPackageName(), 0);
            installedBeforeTransition = app.firstInstallTime < app.lastUpdateTime;
        } catch (PackageManager.NameNotFoundException ignored) {
            // Preserve the legacy origin if the installation history is unavailable.
        }
        preferences.edit().putBoolean(key, installedBeforeTransition).apply();
        return installedBeforeTransition;
    }

    @Override
    public void onResume() {
        super.onResume();
        updateSystemBars();
    }

    @Override
    public void onStart() {
        super.onStart();
        visible = true;
    }

    @Override
    public void onStop() {
        visible = false;
        super.onStop();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) updateSystemBars();
    }

    private void updateSystemBars() {
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.show(WindowInsetsCompat.Type.systemBars());
    }
}
