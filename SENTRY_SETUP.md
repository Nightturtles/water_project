# Sentry Setup

Production error telemetry for cafelytic.com.

## Project

- Org slug: `cafelytic` — dashboard at https://cafelytic.sentry.io/
- Project slug: `javascript` (Sentry's default for browser projects). Display
  name is "cafelytic". The slug is what `@sentry/vite-plugin` and the Sentry
  CLI need; the display name is just a label.
- Platform: Browser JavaScript (vanilla — no framework)
- Install method: **bundled via Vite** (`@sentry/browser` npm package, initialized in `src/lib/sentry-init.ts`, imported near the top of `src/lib/legacy-globals.ts`; replaced the CDN Loader Script in Phase A PR h)

## DSN

The DSN is a public identifier — it's embedded in the HTML served to every
visitor and is safe to commit. The secret auth token (for source-map uploads
and CLI) is not stored here: it is the `SENTRY_AUTH_TOKEN` GitHub Actions
secret, read only by the deploy job (see Release tagging below).

```text
https://c99c13e5b1291bc31a11c864a400daca@o4511243157700608.ingest.us.sentry.io/4511243165433856
```

## Where it's wired

Sentry is initialized once in `src/lib/sentry-init.ts`, which is imported
near the top of `src/lib/legacy-globals.ts` (after only `polyfills`, which the
SDK needs on old WebViews, and the side-effect-free `constants` module) — the `<script type="module">` entry every HTML page
loads except `get.html` (the campaign redirect, which runs no Sentry) and `oauth/consent.html`, whose own entry
(`src/components/oauth-consent.ts`) imports `sentry-init` directly. There is
no per-page Sentry snippet to mirror; a new entry point that includes
`legacy-globals.ts` gets Sentry automatically, and one that does not must
import `sentry-init` itself.

## SDK init options

Options are passed directly to `Sentry.init({ ... })` in `src/lib/sentry-init.ts`
using the bundled `@sentry/browser` SDK. The module is imported ahead of every
app module with side effects in `src/lib/legacy-globals.ts` (only `polyfills`
and `constants` come first), so init runs at module-evaluation time before
their top-level code can throw. (The old CDN Loader Script and its
`window.sentryOnLoad` hook were removed in Phase A PR h; #132.)

- `tracesSampleRate: 0.1` — 10% performance sampling (BrowserTracing is enabled in code via `Sentry.browserTracingIntegration()` in the `integrations` array).
- `replaysSessionSampleRate: 0` — do not record sessions for everyone.
- `replaysOnErrorSampleRate: 1.0` — record a replay whenever an error fires (Session Replay is enabled in code via `Sentry.replayIntegration()`). Replay is not in the `integrations` array: `startReplayAfterLoad` adds it about a second after each page has loaded, because its start-up (a snapshot of the whole page) was the one part of Sentry that slowed page loads, by 75 to 90 ms of 300 ms on a low-end Android phone. An error in that first second is reported without a replay.
- `beforeSend` — drops `event.request.cookies` before send to avoid leaking Supabase auth cookies.
- `dataCollection` — pinned to the restrictive baseline (no user info / IP address, no cookies, no HTTP request or response bodies). SDK v11 collects all of these when the option is left unset; the privacy page promises Sentry never receives credentials or recipe contents, so do not remove it without updating that page and the store privacy labels.
- `attachStacktrace: false` — v11 defaults this to `true`, which would attach the same synthetic stack trace to every `captureMessage` sent through `reportError` (`src/lib/report.ts`) and regroup those issues by call site instead of by message.

Span streaming (`traceLifecycle: "stream"`) is the v11 default and is left on: performance spans are sent in batches rather than as one transaction per page load.

If a feature looks like a no-op in production, check the `integrations` array
and the option values (e.g. `tracesSampleRate`, `replaysOnErrorSampleRate`) in
`src/lib/sentry-init.ts`. Everything is configured in code — Sentry is bundled
via npm (`@sentry/browser`), so there is no Loader Script or dashboard panel
that controls what gets bundled.

## Release tagging

Each deploy is tagged with the git SHA so stack traces resolve against the
TypeScript sources for that exact build.

### How it works

- `@sentry/vite-plugin` runs at build time (see `vite.config.mts`). When
  `SENTRY_AUTH_TOKEN` is set, it: (1) uploads `dist/assets/*.js.map` to
  Sentry tagged with the release name, (2) injects
  `window.SENTRY_RELEASE = { id: "<sha>" }` into the build, then (3) deletes
  the `*.map` files from `dist/` so they aren't served publicly on GitHub
  Pages.
- `src/lib/sentry-init.ts` reads `window.SENTRY_RELEASE.id` and passes it to
  `Sentry.init` as `release`, so every event from that deploy is tagged with
  the same identifier the artifacts were uploaded under.
- `vite.config.mts` names the release after the runner's built-in `GITHUB_SHA`
  (the deploy job in `.github/workflows/ci.yml` only adds `SENTRY_AUTH_TOKEN`),
  so the release name matches the deployed commit. Locally it
  defaults to the current `HEAD` SHA from the plugin's git auto-detection.

### Auth token

The plugin authenticates to Sentry with a `SENTRY_AUTH_TOKEN` (secret,
unlike the public DSN). Scopes: `project:releases` + `org:read`. Generate at
**Sentry → User Settings → Auth Tokens** (or via
`https://<org>.sentry.io/settings/auth-tokens/`). Tokens are shown once;
copy immediately.

Stored as a GitHub Actions secret named `SENTRY_AUTH_TOKEN` on
`Nightturtles/water_project`. Only the `deploy` job reads it. The
`typecheck-and-test` job builds without the token so PR runs don't create a
Sentry release per commit.

### When the token is missing

Local builds and PR builds run without the token. The plugin's `disable`
guard fires and the whole plugin no-ops: no upload, no release injection,
no `*.map` deletion. `src/lib/sentry-init.ts`'s optional-chaining handles the
missing `window.SENTRY_RELEASE` and ships events with `release: undefined`,
same as pre-PR-f behavior. Build still succeeds and `npm run build:verify`
still passes.

### When the upload fails

If Sentry rejects the token (e.g. rotated, expired, network blip), the
plugin's `errorHandler` in `vite.config.mts` logs a warning and continues.
The build still produces a deployable `dist/`, but the sourcemaps for that
release won't resolve on Sentry's side. Investigate via the deploy job's
`npm run build` log.

### Verifying after a deploy

1. Open `https://cafelytic.com`, paste into the console:
   ```js
   throw new Error('sentry release test ' + Date.now());
   ```
2. Within ~30s the event appears in Sentry, tagged with the deploy's SHA.
3. The stack trace should resolve to a `.ts` source line (e.g.
   `src/lib/storage.ts:142`), not the minified `legacy-globals-HASH.js`.
4. `curl -I https://cafelytic.com/assets/*.js.map` should return 404 — the
   maps were uploaded to Sentry and deleted from the public bundle.

## Runbook

**Local runs report nothing by default.** A page loaded over `http://` from a
loopback host (the dev server, `vite preview`, the Playwright suite locally and
in CI) does not start Sentry, so test runs stay out of the production issue
list. The native apps also load from `localhost`, but over `capacitor://` (iOS)
and `https://` (Android), and report as usual. The rule is `sentryEnvironment`
in `src/lib/sentry-init.ts`.

**Verify an install change works locally**: open the dev server, opt this
browser in, reload, then throw:

```js
localStorage.setItem('cafelytic_sentry_local', '1'); location.reload();
```

```js
throw new Error('sentry wiring test ' + Date.now());
```

Within ~30s the event should appear in the Sentry Issues view with the
environment `development`. Resolve the issue after testing, and remove the
flag (`localStorage.removeItem('cafelytic_sentry_local')`) when done.

**Muting noisy errors**: in Sentry UI, open the issue, click "…" → "Ignore
until it happens X times / for Y time". Prefer time-bounded ignores to
permanent ones so we see regressions.

**Resolving**: when a fix ships, click "Resolve in the next release". Because
release tagging is live (see the Release tagging section above), this will
auto-reopen if the error recurs in a later release.

## PII considerations

- Supabase auth cookies are scrubbed in `beforeSend`.
- `dataCollection` in `src/lib/sentry-init.ts` (the SDK v11 replacement for
  `sendDefaultPii`) turns off automatic user info (so no IP addresses), cookie
  collection and HTTP request/response body collection, and filters request
  and response headers with a deny list.
- User emails: we never tag user context (`Sentry.setUser`) with the
  authenticated email. If we later want per-user filtering, tag with the
  Supabase user UUID, not the email.
