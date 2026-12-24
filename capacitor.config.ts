import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.cafelytic.app",
  appName: "Cafelytic",
  webDir: "dist",
  // server.url is intentionally absent — production builds must load the
  // bundled dist/ via file://, not a hosted URL. Setting server.url turns
  // the native app into a thin WebView shell over cafelytic.com, which
  // (a) defeats offline, (b) fails Apple 4.2, and (c) re-opens the CDN
  // load-order issues PR h just fixed.
  experimental: {
    ios: {
      spm: {
        // Package traits need Swift tools 6.1 (Xcode 16.3 or later).
        swiftToolsVersion: "6.1",
        packageOptions: {
          // Avoids a SwiftPM package identity collision (plugin README).
          "@capacitor-firebase/analytics": { symlink: true },
        },
        packageTraits: {
          // Build Firebase Analytics without AdSupport, so no IDFA is read.
          "@capacitor-firebase/analytics": ["AnalyticsWithoutAdIdSupport"],
        },
      },
    },
  },
  plugins: {
    SplashScreen: {
      // The splash must outlive the cold-start JS parse (a fresh install
      // spends multi-second parsing the legacy-globals bundle with no warm
      // WebView caches, and nothing can paint until that finishes).
      // hideSplashAfterPaint() in src/lib/capacitor-bootstrap.ts dismisses
      // the splash as soon as the page can paint, so launchShowDuration is
      // only the watchdog ceiling: if the web layer dies before calling
      // hide(), launchAutoHide tears the splash down at 6s instead of
      // leaving it stuck forever.
      //
      // launchShowDuration MUST be nonzero: both native implementations
      // short-circuit showOnLaunch() when it is 0 and never create the
      // splash view at all, turning the manual hide() into a no-op and
      // leaving the cold-start gap as a blank themed screen (the "dark
      // screen on first install" bug).
      launchShowDuration: 6000,
      launchAutoHide: true,
      // Android 12+ ignores hide()'s fadeOutDuration for the launch splash;
      // the exit fade comes from this option instead. Matches the 200ms
      // fade hideSplashAfterPaint() requests on iOS. The page would show for
      // a moment just before this fade starts; coverPageUntilPainted() in
      // MainActivity.java hides that.
      launchFadeOutDuration: 200,
      backgroundColor: "#fafaf7",
      // CENTER_CROP scales the 2732x2732 splash PNG to fill the screen
      // (cropping the excess in the short dimension) instead of the
      // plugin's default FIT_XY, which would stretch the square source
      // into the device aspect ratio and distort the centered Ca tile.
      // The tile sits well within the central third of the source so it
      // survives the crop on every aspect ratio. iOS uses scaleAspectFill
      // via LaunchScreen.storyboard for the equivalent behavior.
      //
      // This only applies to Android 11 and older. Android 12+ never shows
      // the splash PNG: the system draws one icon on a solid color, both
      // set in android/app/src/main/res/values-v31/styles.xml.
      androidScaleType: "CENTER_CROP",
    },
    StatusBar: {
      // Only the style before the web layer loads. initStatusBar() in
      // src/lib/capacitor-bootstrap.ts then sets it from the app's own theme.
      style: "DEFAULT",
      // Android-only. iOS reads UIViewControllerBasedStatusBarAppearance
      // from Info.plist and the bar color from the WebView's safe-area
      // background.
      backgroundColor: "#fafaf7",
    },
  },
};

export default config;
