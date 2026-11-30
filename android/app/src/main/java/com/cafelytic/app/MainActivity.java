package com.cafelytic.app;

import android.os.Bundle;
import androidx.annotation.OptIn;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    @OptIn(markerClass = WebSettingsCompat.ExperimentalSpeculativeLoading.class)
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // The WebView scrollbar draws full-height through the fixed bottom
        // nav and there is no bottom-inset API on Android. Hide it; stretch
        // overscroll still signals scroll extent.
        bridge.getWebView().setVerticalScrollBarEnabled(false);
        // Let the WebView load a page ahead of time when the page asks for
        // it. The bottom bar asks while a finger is on a tab (speculation
        // rules in ui-shared.ts), which takes the length of the press off
        // every tab switch. Off by default in WebView, and the rules do
        // nothing without it.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SPECULATIVE_LOADING)) {
            WebSettingsCompat.setSpeculativeLoadingStatus(
                bridge.getWebView().getSettings(),
                WebSettingsCompat.SPECULATIVE_LOADING_PRERENDER_ENABLED
            );
        }
    }
}
