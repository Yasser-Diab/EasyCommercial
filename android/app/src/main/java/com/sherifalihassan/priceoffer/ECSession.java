package com.sherifalihassan.priceoffer;

import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "ECSession")
public final class ECSession extends Plugin {
    private static final String ALIAS = "easycommercial.device.v1";

    @PluginMethod public void read(PluginCall call) { dispatch(call, "read"); }
    @PluginMethod public void save(PluginCall call) { dispatch(call, "save"); }
    @PluginMethod public void clear(PluginCall call) { dispatch(call, "clear"); }

    private void dispatch(PluginCall call, String action) {
        getActivity().runOnUiThread(() -> {
            String url = getBridge().getWebView().getUrl();
            Uri page = Uri.parse(url == null ? "" : url);
            if (!"localhost".equals(page.getHost()) || page.getPort() != -1 ||
                !("http".equals(page.getScheme()) || "https".equals(page.getScheme()))) {
                call.reject("Invalid origin");
                return;
            }
            getBridge().execute(() -> {
                try { call.resolve(run(action, call.getString("device"))); }
                catch (Exception e) { call.reject("Device storage unavailable"); }
            });
        });
    }

    private synchronized JSObject run(String action, String value) throws Exception {
        AtomicFile file = new AtomicFile(new File(getContext().getNoBackupFilesDir(), "ec-device-v1.bin"));
        JSObject result = new JSObject();
        if ("clear".equals(action)) {
            file.delete();
            if (file.getBaseFile().exists()) throw new java.io.IOException();
            return result;
        }
        boolean reading = "read".equals(action);
        if (reading && !file.getBaseFile().exists()) return result;
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey)store.getKey(ALIAS, null);
        if (key == null) {
            if (reading) { file.delete(); return result; }
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            key = generator.generateKey();
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        if (reading) {
            byte[] data = file.readFully();
            if (data.length != 92) throw new java.io.IOException();
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, data, 0, 12));
            String device = new String(cipher.doFinal(data, 12, data.length - 12), StandardCharsets.US_ASCII);
            if (!device.matches("[a-f0-9]{64}")) throw new java.io.IOException();
            result.put("device", device);
        } else {
            if (value == null || !value.matches("[a-f0-9]{64}")) throw new IllegalArgumentException();
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] sealed = cipher.doFinal(value.getBytes(StandardCharsets.US_ASCII));
            byte[] nonce = cipher.getIV();
            if (nonce.length != 12) throw new java.io.IOException();
            FileOutputStream output = file.startWrite();
            try {
                output.write(nonce);
                output.write(sealed);
                file.finishWrite(output);
            } catch (Exception e) { file.failWrite(output); throw e; }
        }
        return result;
    }
}
