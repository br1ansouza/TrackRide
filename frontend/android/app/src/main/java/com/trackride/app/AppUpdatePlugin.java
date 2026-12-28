package com.trackride.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private static final String APK = "https://github.com/br1ansouza/TrackRide/releases/download/apk-latest/TrackRide.apk";
    private static final int MAX_SIZE = 100 * 1024 * 1024;
    private final AtomicBoolean busy = new AtomicBoolean();

    private boolean allowed() {
        return Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void install(PluginCall call) {
        if (!allowed()) {
            try {
                Uri app = Uri.parse("package:" + getContext().getPackageName());
                startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, app), "permissionResult");
            } catch (RuntimeException e) {
                call.reject("Autorize a instalação nas configurações do Android.", "PERMISSION");
            }
            return;
        }
        startDownload(call);
    }

    @ActivityCallback
    private void permissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (allowed()) startDownload(call);
        else call.reject("Permissão de instalação necessária.", "PERMISSION");
    }

    private void startDownload(PluginCall call) {
        if (!busy.compareAndSet(false, true)) {
            call.reject("Atualização em andamento.");
            return;
        }
        // Avoid blocking the Capacitor plugin queue while streaming the APK.
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "updates");
            File file = new File(dir, "TrackRide.apk");
            try {
                String sha = call.getString("sha256", "");
                int version = call.getInt("versionCode", 0);
                PackageManager pm = getContext().getPackageManager();
                String id = getContext().getPackageName();
                if (!sha.matches("[0-9a-fA-F]{64}") || version <= PackageInfoCompat.getLongVersionCode(pm.getPackageInfo(id, 0))) {
                    throw new SecurityException();
                }
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException();
                if (!sha.equalsIgnoreCase(download(file))) throw new SecurityException();
                PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), 0);
                if (apk == null || !id.equals(apk.packageName) || PackageInfoCompat.getLongVersionCode(apk) != version) {
                    throw new SecurityException();
                }
                Uri uri = FileProvider.getUriForFile(getContext(), id + ".fileprovider", file);
                Intent installer = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(installer);
                call.resolve();
            } catch (Exception e) {
                file.delete();
                call.reject("Falha ao baixar e verificar a atualização.", e instanceof SecurityException ? "INVALID" : "DOWNLOAD");
            } finally {
                busy.set(false);
            }
        }, "TrackRideUpdate").start();
    }

    private String download(File file) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(APK).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setUseCaches(false);
        connection.setInstanceFollowRedirects(true);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try {
            if (connection.getResponseCode() != 200) throw new IOException();
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                int total = 0;
                int size;
                while ((size = in.read(buffer)) != -1) {
                    total += size;
                    if (total > MAX_SIZE) throw new IOException();
                    digest.update(buffer, 0, size);
                    out.write(buffer, 0, size);
                }
            }
        } finally {
            connection.disconnect();
        }
        StringBuilder hash = new StringBuilder();
        for (byte value : digest.digest()) hash.append(String.format("%02x", value & 255));
        return hash.toString();
    }
}
