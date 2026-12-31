package com.sherifalihassan.priceoffer;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(ECUpdates.class);
        registerPlugin(ECSession.class);
        registerPlugin(ECGridClipboard.class);
        super.onCreate(savedInstanceState);
        // On Android 15 Capacitor's automatic edge-to-edge margins consume
        // the IME inset. Preserve system bars and use the larger bottom inset.
        if (android.os.Build.VERSION.SDK_INT >= 35 && getBridge() != null) {
            android.util.TypedValue optOut = new android.util.TypedValue();
            boolean legacy = getTheme().resolveAttribute(android.R.attr.windowOptOutEdgeToEdgeEnforcement, optOut, true)
                && optOut.data != 0;
            if (!legacy) {
                android.webkit.WebView web = getBridge().getWebView();
                androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(web, (view, window) -> {
                    androidx.core.graphics.Insets insets = window.getInsets(
                        androidx.core.view.WindowInsetsCompat.Type.systemBars() |
                        androidx.core.view.WindowInsetsCompat.Type.displayCutout() |
                        androidx.core.view.WindowInsetsCompat.Type.ime());
                    android.view.ViewGroup.MarginLayoutParams p = (android.view.ViewGroup.MarginLayoutParams)view.getLayoutParams();
                    if (p.leftMargin != insets.left || p.topMargin != insets.top ||
                            p.rightMargin != insets.right || p.bottomMargin != insets.bottom) {
                        p.setMargins(insets.left, insets.top, insets.right, insets.bottom);
                        view.setLayoutParams(p);
                    }
                    return androidx.core.view.WindowInsetsCompat.CONSUMED;
                });
                androidx.core.view.ViewCompat.requestApplyInsets(web);
            }
        }
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    fallback();
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                    "typeof window.ecWorkspaceBack === 'function' && window.ecWorkspaceBack()",
                    handled -> { if (!"true".equals(handled)) fallback(); });
            }

            private void fallback() {
                setEnabled(false);
                try { getOnBackPressedDispatcher().onBackPressed(); }
                finally { setEnabled(true); }
            }
        });
    }
}
