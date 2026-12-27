package com.trackride.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RideScreen")
public class RideScreenPlugin extends Plugin {
    @PluginMethod
    public void keepAwake(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getBridge().getWebView().setKeepScreenOn(call.getBoolean("enabled", false));
            call.resolve();
        });
    }
}
