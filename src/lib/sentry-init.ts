// Sentry error telemetry — bundled via Vite (was the CDN Loader Script in
// every HTML <head> before Phase A PR h). Imported FIRST by
// src/lib/legacy-globals.ts so Sentry is live before any other module's
// top-level code can throw. window.SENTRY_RELEASE is injected at build time
// by @sentry/vite-plugin (see vite.config.mts); when the auth token is
// missing the plugin no-ops and release falls back to undefined.
// See SENTRY_SETUP.md for DSN ownership and option rationale.

import * as Sentry from "@sentry/browser";

// Re-expose on window so the not-yet-converted classic-script files
// (estimate-water-ui.js calls window.Sentry.captureException) keep working.
// The CDN loader script used to publish this global; we replicate it here.
// This stays assigned even when the user has opted out below — calling
// captureException on an un-init'd client is a safe no-op, so classic-script
// callers don't need their own guard.
window.Sentry = Sentry;

// Honor the documented opt-out. privacy/index.html tells users they can
// disable error reporting by running
// `localStorage.setItem("cafelytic_no_sentry", "1")` and reloading; without
// this guard that promise was never kept. Mirrors the localStorage opt-out
// switch in analytics-init.js (cafelytic_no_analytics). Wrapped in try/catch
// because localStorage access throws in some privacy modes / sandboxed frames.
function sentryDisabled(): boolean {
  try {
    return (
      typeof localStorage !== "undefined" && localStorage.getItem("cafelytic_no_sentry") === "1"
    );
  } catch (_) {
    return false;
  }
}

// Which Sentry environment this page reports as, or null for none.
//
// The dev server, `vite preview` and the Playwright suite (locally and in CI)
// all load over http from a loopback host. Their errors used to arrive as
// production events: nearly every "[sync] failed to delete" event in November
// 2026 was a test run. They now report nothing, unless
// `localStorage.cafelytic_sentry_local` is "1", which sends them tagged
// "development" (SENTRY_SETUP.md uses that to check the wiring locally).
//
// The protocol is part of the test because the native apps also load from
// "localhost": capacitor://localhost on iOS, https://localhost on Android.
// Those are real users and stay "production".
export function sentryEnvironment(
  protocol: string,
  hostname: string,
  localOptIn: boolean,
): "production" | "development" | null {
  const loopback =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "[::1]";
  if (protocol !== "http:" || !loopback) return "production";
  return localOptIn ? "development" : null;
}

function localOptIn(): boolean {
  try {
    return localStorage.getItem("cafelytic_sentry_local") === "1";
  } catch (_) {
    return false;
  }
}

// How long after the page has loaded Session Replay is added (see
// startReplayAfterLoad).
const REPLAY_START_DELAY_MS = 1000;

// `location` is missing only under the unit tests, which import this module
// for sentryEnvironment and must not start a client.
const environment =
  typeof location === "undefined"
    ? null
    : sentryEnvironment(location.protocol, location.hostname, localOptIn());

if (environment && !sentryDisabled()) {
  Sentry.init({
    dsn: "https://c99c13e5b1291bc31a11c864a400daca@o4511243157700608.ingest.us.sentry.io/4511243165433856",
    release: window.SENTRY_RELEASE?.id,
    environment,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
    // Session Replay is added later, by startReplayAfterLoad below.
    integrations: [Sentry.browserTracingIntegration()],
    // SDK v11 replaced `sendDefaultPii` with `dataCollection`, and leaving it
    // unset now collects cookies, user info (IP address) and HTTP request and
    // response bodies. Our Supabase requests carry sign-in credentials and
    // recipe contents, and privacy/index.html promises Sentry gets neither,
    // so pin the restrictive baseline (the v10 default, per the v11 migration
    // guide) explicitly. Do not remove this block without updating the
    // privacy page and the store privacy labels.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
        response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      },
      httpBodies: [],
      urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    // v11 flipped this default to true, which attaches a synthetic stack trace
    // to captureMessage events. reportError (src/lib/report.ts) funnels every
    // non-Error failure through one captureMessage call, so those traces would
    // all point at the same line and regroup existing issues by call site
    // instead of by message. Keep the pre-v11 behavior.
    attachStacktrace: false,
    ignoreErrors: [
      // Telegram / in-app WebView bridge noise — not our code.
      /Error invoking postEvent: Method not found/,
      // Cross-origin "Script error." — browser strips details; not actionable.
      /Script error\.?/,
    ],
    beforeSend: function (event) {
      if (event.request && event.request.cookies) delete event.request.cookies;
      return event;
    },
  });
  startReplayAfterLoad();
}

// Session Replay starts recording the moment it is added: it walks the whole
// page to take a snapshot, then watches every change. Added inside init(),
// that work ran before the page's first paint on every page load; on a Galaxy
// A16 it was 75 to 90 ms of a 300 ms load, where error reporting and tracing
// together cost nothing measurable. So add it once the page has loaded and
// the main thread is idle. The cost of waiting: an error in the first second
// or so after a page loads is still reported, but arrives without a replay.
function startReplayAfterLoad(): void {
  const start = function (): void {
    try {
      Sentry.addIntegration(Sentry.replayIntegration());
    } catch (_) {
      // Replay is optional; error reporting is already running without it.
    }
  };
  const whenIdle = function (): void {
    // No requestIdleCallback in WKWebView (iOS): the delay alone has to do.
    if (typeof requestIdleCallback === "function") requestIdleCallback(start, { timeout: 2000 });
    else start();
  };
  const afterLoad = function (): void {
    setTimeout(whenIdle, REPLAY_START_DELAY_MS);
  };
  if (document.readyState === "complete") afterLoad();
  else window.addEventListener("load", afterLoad, { once: true });
}
