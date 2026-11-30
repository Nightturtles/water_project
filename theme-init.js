// @ts-check
(function () {
  /** @type {string | null} */
  let pref = null;
  try {
    pref = localStorage.getItem("cw_theme");
  } catch (e) {}
  const theme = pref || "system";
  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme:dark)").matches
        ? "dark"
        : "light"
      : theme;
  document.documentElement.setAttribute("data-theme", resolved);

  // Android app: a tab's page is loaded ahead of time while the finger is on
  // the tab (speculation rules in ui-shared.ts). If the finger slides off, that
  // page waits, already filled in from what was saved at the time, and a later
  // tap on the same tab would show it. One that has waited is loaded again.
  try {
    if (/** @type {any} */ (document).prerendering) {
      const loadedAt = Date.now();
      document.addEventListener(
        "prerenderingchange",
        function () {
          if (Date.now() - loadedAt > 2000) location.reload();
        },
        { once: true },
      );
    }
  } catch (e) {}

  // Native app only: flag <html> before first paint so the bottom bar and
  // brand strip that are in the page's HTML (partials/native-chrome.html) show
  // in the very first frame. Capacitor defines window.Capacitor before any
  // page script runs. ui-shared.ts sets the same classes again on
  // DOMContentLoaded, as a backstop.
  try {
    const cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
      const cls = document.documentElement.classList;
      cls.add("is-capacitor");
      if (cap.getPlatform && cap.getPlatform() === "ios") cls.add("platform-ios");
    }
  } catch (e) {}

  const wk = window.webkit;

  // Native iOS only: tell the shell the in-app theme ("system"/"light"/"dark")
  // so it can match overrideUserInterfaceStyle and avoid a mismatched-color
  // flash between pages when the app theme differs from the OS appearance.
  // No-op on web / Android (webkit.messageHandlers is absent).
  try {
    if (wk && wk.messageHandlers && wk.messageHandlers.cwTheme) {
      wk.messageHandlers.cwTheme.postMessage(theme);
    }
  } catch (e) {}

  // Native iOS only: paint-holding across full-page navigations. WKWebView
  // (unlike Safari) shows a blank themed frame between tearing down the old
  // document and the cross-document view transition's first render, which
  // reads as a flash. On pageswap (old page, transition captured, document
  // still live) we ask the shell to overlay a native snapshot of the current
  // content; on pagereveal + two rAFs (first transition frame presented) the
  // new page asks it to drop the snapshot, revealing the crossfade already
  // running from the same pixels. Old WebKit (no pageswap/pagereveal) and
  // Android/web (no webkit.messageHandlers) skip this entirely.
  try {
    const gate = wk && wk.messageHandlers && wk.messageHandlers.cwNavGate;
    if (gate) {
      window.addEventListener("pageswap", function (e) {
        // Only hold when a view transition was actually captured (same-origin
        // nav, not a reload); otherwise the release may never come.
        // viewTransition is non-standard on PageSwapEvent — read it loosely.
        if (/** @type {any} */ (e).viewTransition) gate.postMessage("hold");
      });
      window.addEventListener("pagereveal", function () {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            gate.postMessage("release");
          });
        });
      });
    }
  } catch (e) {}
})();
