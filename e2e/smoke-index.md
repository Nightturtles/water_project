# Smoke: index.html — Coffee Water Calculator

**Scope**: The primary page. Verifies the Starting Water → Target Profile → Add-to-Your-Water flow renders and updates without JS errors.

**Base URL**: `http://localhost:8080` (dev) or `https://cafelytic.com` (prod smoke).

## Pre-flight

1. Ensure a local server is running via the desktop app's browser pane (`preview_start` on the `dev` config in `.claude/launch.json`). Skip for prod smoke.
2. Use Playwright MCP to open a fresh browser context (no cached localStorage).

## Steps

### 1. Page loads without console errors
- Navigate to `/`.
- Assert `<h1>` contains text `Coffee Water Calculator`.
- Read console logs — zero `error`-level entries. (A Supabase-related `error` during anonymous load is a regression; auth isn't required on index.)

### 2. Starting Water section renders
- Assert a level-2 heading named `Starting Water` is visible. (The three section headings carry a step number in an `aria-hidden` `.step-num` span, so the raw text is `1Starting Water`; match the accessible name, as the spec does with `getByRole("heading", { name })`.)
- Assert the source profile preset buttons render (container id `source-presets`).
- Assert all 8 ion inputs render with id prefix `src-` (`src-calcium`, `src-magnesium`, `src-alkalinity`, `src-potassium`, `src-sodium`, `src-sulfate`, `src-chloride`, `src-bicarbonate`).

### 3. Target profile buttons render
- Assert a level-2 heading named `Target Water Profile` is visible.
- Assert the profile buttons container (`profile-buttons`) has at least 3 preset items (elements with `data-profile`).

### 4. Volume unit toggle
- The volume input (`#volume`) + unit select (`#volume-unit`) are present.
- Change `#volume` to `2` and `#volume-unit` to a non-default option.
- Assert the "Add to Your Water" recommendations (the section under the level-2 heading named `Add to Your Water`) re-renders without throwing.

### 5. Theme init race (FOUC guard)
A post-navigation `page.evaluate` can't detect FOUC — by the time Playwright is inspecting the DOM, `theme-init.js` has already run. Install a probe *before* navigation instead:

```js
await page.addInitScript(() => {
  window.__themeAtFirstBody = null;
  new MutationObserver((_mutations, obs) => {
    if (document.body) {
      window.__themeAtFirstBody = {
        className: document.documentElement.className,
        dataset: { ...document.documentElement.dataset },
      };
      obs.disconnect();
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
});
```

Then after step 1's navigation, `await page.evaluate(() => window.__themeAtFirstBody)` and assert the captured snapshot already carries `data-theme="light"` or `data-theme="dark"` (`theme-init.js` resolves `system` to one of the two at load and sets only that attribute, never a class). If the probe records a bare element, `theme-init.js` is landing too late — real FOUC.

The spec proves the same thing a different way: it asserts `data-theme` is `light` or `dark` and pins the tag's shape (`theme-init.js` is a synchronous classic `<script>` in `<head>`: no `async`, `defer` or `type`).

### 6. Sentry is wired (production only)
- Assert `window.Sentry && typeof window.Sentry.captureException === 'function'`.
- Network: confirm **no** request is made to any `https://js.sentry-cdn.com/` URL — Sentry is bundled via Vite (`@sentry/browser`), not the CDN loader. Instead, confirm event ingestion is reachable: when an error is reported, a request to a host matching `https://*.ingest.us.sentry.io` (the DSN endpoint) succeeds (any `status < 400` is fine). The ingest project id may rotate, so match on host, not the full path.

## Exit criteria

- No console errors.
- All assertions above pass.
- No uncaught exceptions surfaced in Sentry within 30s after the run (check the Feed filtered to the last 5 minutes). This applies to the prod smoke: on `http://localhost` Sentry does not start (see SENTRY_SETUP.md).
