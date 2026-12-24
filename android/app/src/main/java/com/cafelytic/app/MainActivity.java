package com.cafelytic.app;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.annotation.OptIn;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    @OptIn(markerClass = WebSettingsCompat.ExperimentalSpeculativeLoading.class)
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        coverPageUntilPainted();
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

    // A WebView reads the system text size once, when it is made. The activity
    // stays alive when that setting changes (configChanges in the manifest), so
    // pass the new size on, in percent as the WebView does.
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (bridge == null) return;
        bridge.getWebView().getSettings().setTextZoom(Math.round(100 * newConfig.fontScale));
    }

    // On Android 12+ the launch splash holds back this window's first draw until
    // the page asks for it to go (hideSplashAfterPaint in
    // capacitor-bootstrap.ts), and the WebView cannot paint before that draw.
    // The system then hands the splash to the app for its fade, and the page
    // showed for a moment in between, so the splash seemed to come back. This
    // puts a copy of the splash on top of the page: the real one leaves over
    // the same picture, and the copy fades once the page is painted. Older
    // versions fade the splash inside the app, with no gap to cover.
    private void coverPageUntilPainted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return;
        ViewGroup window = (ViewGroup) getWindow().getDecorView();
        FrameLayout cover = new FrameLayout(this);
        // The color and icon named in values-v31/styles.xml, at the size the
        // system draws an icon that has no background.
        int size = Math.round(288 * getResources().getDisplayMetrics().density);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.splash_icon);
        cover.setBackgroundColor(ContextCompat.getColor(this, R.color.splashBg));
        cover.addView(icon, new FrameLayout.LayoutParams(size, size, Gravity.CENTER));
        window.addView(cover);

        Runnable uncover = () ->
            cover
                .animate()
                .alpha(0f)
                .setDuration(200)
                .withEndAction(() -> window.removeView(cover));
        // A pre-draw listener would run while drawing is still held back.
        cover
            .getViewTreeObserver()
            .addOnDrawListener(
                new ViewTreeObserver.OnDrawListener() {
                    private boolean drawn = false;

                    @Override
                    public void onDraw() {
                        if (drawn) return;
                        drawn = true;
                        cover.post(() -> {
                            cover.getViewTreeObserver().removeOnDrawListener(this);
                            bridge
                                .getWebView()
                                .postVisualStateCallback(
                                    0,
                                    new WebView.VisualStateCallback() {
                                        @Override
                                        public void onComplete(long requestId) {
                                            uncover.run();
                                        }
                                    }
                                );
                            // Never leave the cover up if the page cannot paint.
                            cover.postDelayed(uncover, 3000);
                        });
                    }
                }
            );
    }
}
