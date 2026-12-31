package com.sherifalihassan.priceoffer;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Only used on an explicit copy, cut, or paste from the entry ribbon. */
@CapacitorPlugin(name = "ECGridClipboard")
public final class ECGridClipboard extends Plugin {
    @PluginMethod public void read(PluginCall call) { access(call, false); }
    @PluginMethod public void write(PluginCall call) { access(call, true); }

    private void access(PluginCall call, boolean write) {
        getActivity().runOnUiThread(() -> {
            String url = getBridge().getWebView().getUrl();
            Uri page = Uri.parse(url == null ? "" : url);
            if (!getActivity().hasWindowFocus() || !"localhost".equals(page.getHost()) ||
                page.getPort() != -1 || !("http".equals(page.getScheme()) || "https".equals(page.getScheme()))) {
                call.reject("Clipboard unavailable");
                return;
            }
            try {
                ClipboardManager clipboard = (ClipboardManager)getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (write) {
                    clipboard.setPrimaryClip(ClipData.newPlainText("EasyCommercial", call.getString("text", "")));
                    call.resolve();
                } else {
                    ClipData clip = clipboard.getPrimaryClip();
                    CharSequence value = clip == null || clip.getItemCount()==0 ? null : clip.getItemAt(0).getText();
                    JSObject result = new JSObject();
                    result.put("text", value == null ? "" : value.toString());
                    call.resolve(result);
                }
            } catch (RuntimeException e) { call.reject("Clipboard unavailable"); }
        });
    }
}