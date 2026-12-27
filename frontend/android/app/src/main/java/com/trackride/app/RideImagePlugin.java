package com.trackride.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "RideImage", permissions = {
    @Permission(alias = "legacy", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
})
public class RideImagePlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 && getPermissionState("legacy") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacy", call, "afterPermission");
            return;
        }
        write(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("legacy") == PermissionState.GRANTED) write(call);
        else call.reject("Permissão negada.");
    }

    private void write(PluginCall call) {
        String image = call.getString("image", "");
        if (image.length() > 6000000 || !image.startsWith("iVBORw0KGgo")) {
            call.reject("Imagem inválida.");
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, "TrackRide-" + System.currentTimeMillis() + ".png");
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        if (Build.VERSION.SDK_INT >= 29) {
            values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/TrackRide");
            values.put(MediaStore.Images.Media.IS_PENDING, 1);
        }
        Uri uri = null;
        try {
            uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IOException();
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException();
                out.write(Base64.decode(image, Base64.DEFAULT));
            }
            if (Build.VERSION.SDK_INT >= 29) {
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (resolver.update(uri, values, null, null) != 1) throw new IOException();
            }
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("Não foi possível salvar a imagem.", e);
            if (uri != null) {
                try { resolver.delete(uri, null, null); } catch (RuntimeException ignored) {}
            }
        }
    }
}
