# E2E — spec files + runbooks

Two formats live here:

- **`*.spec.ts`** — executable Playwright tests. Run locally with `npm run test:e2e`; gated in CI via the `e2e` job.
- **`*.md`** — markdown runbooks for Claude to execute via the Playwright MCP server. Used for flows that aren't yet automated (usually because they need a test Supabase account or manual setup).

Both formats describe the same flows; specs supersede runbooks where they exist, but the runbooks stay as living documentation and as fallback instructions for flows that can't be automated.

## Running locally

```bash
npm run test:e2e              # all specs, one-shot
npx playwright test --ui      # interactive UI mode for debugging
npx playwright test --debug   # step-through debugger
```

The `webServer` config in `playwright.config.ts` runs `npm run build && npx vite preview --port 8080 --strictPort` automatically — no need to start anything separately. The build step ensures the suite exercises the production bundle (the actual `dist/` artifact that ships to cafelytic.com), not the dev-server's on-the-fly transforms. Adds ~1.5s per cold run; preview itself boots instantly.

**Local iteration:** `reuseExistingServer: true` outside CI honors an already-running preview server on 8080 — so `npm run build && npx vite preview --port 8080 --strictPort` in another terminal once, then iterate with `npx playwright test --debug`. **The reused server serves whatever `dist/` was last built**, so rebuild between source edits or you'll see stale results. (Alternative: kill the long-running preview and let Playwright spawn a fresh one each invocation; you pay ~1.5s per run but never see stale state.)

**When the build fails:** Playwright waits for the webServer's URL to respond and times out after 60s with no Vite error in view. Run `npm run build` directly to see the actual failure (typecheck error, missing dep, etc.).

## When to reach for what

See the "Verifying changes" section of [../CLAUDE.md](../CLAUDE.md) for the full decision matrix. Short version:

- **Single-page, single-flow change during development** → the Claude desktop app's browser pane (`preview_start` with the `dev` config from `.claude/launch.json`, then `read_page` / `javascript_tool` / `read_console_messages`). Fast, sandboxed to the local server, zero setup cost per run.
- **Flow that has a `*.spec.ts` here** → `npm run test:e2e`. Deterministic, gated in CI.
- **Flow that only has a `.md` runbook here** (typically anything needing a logged-in Supabase session, multiple browser contexts, or production-origin checks) → Playwright MCP driving the `.md` runbook step-by-step.

## Index

| Flow | Spec | Runbook | Notes |
|---|---|---|---|
| index.html golden path + Sentry wiring + FOUC guard | [smoke-index.spec.ts](smoke-index.spec.ts) | [smoke-index.md](smoke-index.md) | Spec is the source of truth for Steps 1-5 and also checks that "Edit Minerals" opens the mineral picker; Step 6 (Sentry wiring) is runbook-only |
| Recipe Builder source-water persist + creator-gated share prompt (Calculator) | [smoke-recipe.spec.ts](smoke-recipe.spec.ts) | [smoke-recipe.md](smoke-recipe.md) | Anonymous tests run for everyone; signed-in `share-prompt` suite requires `.env.test` credentials (skipped without). Spec is the source of truth for Steps 1-4 and also checks that "Edit Minerals" opens the mineral picker; Step 5 (Recipe Builder target save) and Step 6 (Sentry) are runbook-only |
| Multi-device sync scenarios | [smoke-sync.spec.ts](smoke-sync.spec.ts) | [smoke-sync.md](smoke-sync.md) | Spec is the codified subset (Steps 1, 2, 4, 7, 9, 13 — storage-layer driver); runbook is the full UI walk. Needs two contexts + a test account |
| First-sign-in merge prompt | [merge-prompt.spec.ts](merge-prompt.spec.ts) | — | A device with its own data signs in to an account that has data too: the prompt names the real differences, then "Keep both" and "Use account only" each leave the device and the account as their card said. Real test account (`.env.test`, skipped without); takes the shared-account lock. Wording rules are unit-tested in `tests/merge-dialog.test.ts` |
| Library browse/edit/import/owner flows | [smoke-library.spec.ts](smoke-library.spec.ts) | — | Library page and ownership workflows, the Community Recipes section for user-published recipes, and the same section in the Calculator's Add From Library picker (spec-only today) |
| Settings page Recipe Concentrates multi-select | [smoke-minerals.spec.ts](smoke-minerals.spec.ts) | — | Any number of Recipe Concentrates can be enabled at once; a saved multi-select survives page load; unchecking one leaves the others on (spec-only today) |
| Settings page Usage analytics switch | [analytics-setting.spec.ts](analytics-setting.spec.ts) | — | "Share usage data" is on by default; turning it off sets the per-device opt-out flag and survives a reload; a device opted out by `?no-analytics=1` shows it off; with site storage blocked it is off, disabled and says why (spec-only; gtag.js never loads under Playwright, so this covers the switch and the flag, not the network) |
| Estimate-from-ZIP flow | [smoke-estimate-water.spec.ts](smoke-estimate-water.spec.ts) | — | Estimate Water UI and related guards (spec-only today) |
| Recipe-to-concentrate handoff | [smoke-stock-from-recipe.spec.ts](smoke-stock-from-recipe.spec.ts) | — | `+ Create Concentrate` import (hand-authored formula) and derive (ion-derived) paths; save persistence across reload; empty-label validation guard |
| Calculator dosing intelligence | [calculator-dosing.spec.ts](calculator-dosing.spec.ts) | — | Recipe Concentrate best-fit dose scaling (snaps to the prescribed dose on an exact match), residual mineral suggestions with one-click Enable, alkalinity buffer suggestion. Stubbed login (`stubLoggedIn`) |
| Recipe builder mixed mode | [recipe-mixed-mode.spec.ts](recipe-mixed-mode.spec.ts) | — | "Supplement minerals (optional)" panel under the active Recipe Concentrate: additive doses, combined solubility warning, open state persisting across reload. Stubbed login |
| Refresh after a cloud pull | [cloud-refresh.spec.ts](cloud-refresh.spec.ts) | — | A simulated pull (`cw:cloud-data-changed`) re-reads source water without reverting an edit still inside its save debounce; the Recipe Builder's reload for pulled drafts waits while a field has focus or Starting Water has unsaved preset edits, and is not held by a closed dialog that is only hidden with `visibility` (the native More sheet); the Taste page shows a pulled preset change. Stubbed login |
| Multiple Recipe Concentrates | [recipe-multi-concentrate.spec.ts](recipe-multi-concentrate.spec.ts) | — | One row per enabled concentrate in the recipe builder and calculator, summed contributions, disable/recompute, orphan-id filtering. Stubbed login |
| Custom dropper size | [concentrate-dropper.spec.ts](concentrate-dropper.spec.ts) | — | Optional mL-per-drop on Mineral and Recipe Concentrates: drops/mL toggle in the calculator and recipe builder (Recipe Concentrates dose in mL, not grams), dropper size saved and rounded to 3 decimals on the minerals page. Stubbed login |
| Confirm dialog above the modal that opened it | [confirm-above-modal.spec.ts](confirm-above-modal.spec.ts) | — | Deleting a Recipe Concentrate from the Calculator's Edit Minerals modal, and from the Recipe Concentrate editor on top of it: the confirm is the topmost element, Escape and a click outside dismiss only the confirm, Yes and No work. Stubbed login |
| Web-side native redirect guard | [redirect-intercept.spec.ts](redirect-intercept.spec.ts) | — | `window.Capacitor` exists on the web build but `isNativePlatform()` is false, so OAuth and password-reset `redirectTo` stay on cafelytic.com URLs. Stubbed auth; no cloud state |
| Delete account | [smoke-delete-account.spec.ts](smoke-delete-account.spec.ts) | [smoke-delete-account.md](smoke-delete-account.md) | Settings "Delete account" reveal, exact-email confirm modal, `delete_account` RPC success (sign-out, local clear, redirect, flash) and failure paths. RPC is stubbed; the runbook covers the real deletion |
| Log out with unsynced changes | [logout-unsynced.spec.ts](logout-unsynced.spec.ts) | — | When logout's flush can't confirm everything synced, a prompt offers "Log out anyway" / "Stay signed in"; a clean flush logs out with no prompt. Session, sign-out and the flush are stubbed; the flush's own rules are unit-tested in `tests/sync-logout-flush.test.ts` |
| Re-creating a recipe under a deleted name | [recipe-name-reuse.spec.ts](recipe-name-reuse.spec.ts) | — | Builder Save, Calculator delete, Builder Save again: the new recipe gets a fresh key (`morning-test-2`), keeps its name, shows once in the rail, and the old key stays deleted. `stubLoggedIn`, nothing reaches Supabase; the cross-device outcome is unit-tested in `tests/sync-mixed-version.test.ts` |
| OAuth consent page (AI apps) | [oauth-consent.spec.ts](oauth-consent.spec.ts) | — | `/oauth/consent` is served with no extension; a signed-out visitor is sent to sign in and the way back is remembered; a malformed authorization id or a planted return address is refused. Approving a real request needs the OAuth server: see the local walkthrough in `MCP.md` |
| Support contact form | [support-form.spec.ts](support-form.spec.ts) | — | Client-side validation (name, email, message), success and server-failure paths. The request to `/functions/v1/submit-support` is answered by a `page.route` stub (the real `functions.invoke` call still runs); nothing reaches the Edge Function or Resend |
| Native app chrome (Android and iOS) | [native-chrome.spec.ts](native-chrome.spec.ts) | — | With the native platform forced on: the bottom bar and brand strip are in the first frame, the strip keeps its height in landscape, the bar and the library picker's filters give way to the keyboard, the tapped tab lights at once, Android's Back closes an open sheet or dialog before it leaves the page and leaves the app from the first page, and only Android preloads a tab's page |
| Android test invitation | [android-test-invite.spec.ts](android-test-invite.spec.ts) | — | The website's one-time invitation to the Android closed test appears once, links to the testers group and Google Play's test page, does not come back after a reload, and reopens from the footer link (spec-only; the force flag switches it on, since it stays out of automated browsers) |
| Page details | [page-details.spec.ts](page-details.spec.ts) | — | An unneeded buffer goes back to 0.00 g, deleting a custom water names it and does not show the built-in restore notice, Taste Tuner shows no change at zero, typing replaces a 0, the volume unit fits on a phone, editing a saved recipe keeps its roast, Taste Tuner's Edit Profiles asks for sign-in when signed out, and no page scrolls sideways at the largest Android text size |
| Polish: messages, prompts and layout | [polish.spec.ts](polish.spec.ts) | — | Offline, sign-in and password reset name the connection and the Library shows no "0 of 0" count; each sign-in prompt names what was tapped; the ZIP form opens right below its button; a preset's label is centered; unsaved edits ask in the app's own dialog; the result tiles line up; buttons and value chips keep their contrast in the dark theme. Signed out or `stubLoggedIn`; nothing is written to Supabase |
