package com.trackride.app;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

@CapacitorPlugin(name = "RideImage")
public class RideImagePlugin extends Plugin {
    @PluginMethod
    public void send(PluginCall call) {
        try {
            String image = call.getString("image", "");
            if (image.length() > 6000000 || !image.startsWith("iVBORw0KGgo")) {
                call.reject("Imagem inválida.");
                return;
            }
            File folder = new File(getContext().getCacheDir(), "ride-images");
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException();
            File[] files = folder.listFiles();
            if (files != null) {
                for (File old : files) {
                    if (old.lastModified() < System.currentTimeMillis() - 86400000L) old.delete();
                }
            }
            File file = File.createTempFile("TrackRide-", ".png", folder);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(Base64.decode(image, Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent share = new Intent(Intent.ACTION_SEND)
                    .setType("image/png")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(share, "Compartilhar resumo"));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("Não foi possível compartilhar a imagem.", e);
        }
    }
}
