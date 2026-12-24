import { test, expect, type BrowserContext } from "@playwright/test";

// The native app's bottom tab bar and brand strip are in each page's own HTML
// (partials/native-chrome.html) and are shown by a class theme-init.js sets
// before first paint. They used to be built by the module bundle on
// DOMContentLoaded, so on Android the first frame of every page had no bar
// and the page fade showed it vanishing and popping back. These tests pin the
// property that fixed it: the bar is there before any module script has run.

// Make the page believe it runs inside the Capacitor shell. window.Capacitor
// starts out native (as the real shell provides it, before any page script),
// and stays native when @capacitor/core reassigns it during module init.
// recordAppCalls stands in for the App plugin's native half and lists what it
// is asked in window.__asked. It is set up here, not in an init script of its
// own, because Playwright does not promise the order those run in.
async function forceNative(
  context: BrowserContext,
  platform: "android" | "ios",
  { recordAppCalls = false } = {},
): Promise<void> {
  await context.addInitScript(
    ({ plat, record }) => {
      const patch = (v: Record<string, unknown>): Record<string, unknown> => {
        v.isNativePlatform = () => true;
        v.getPlatform = () => plat;
        return v;
      };
      const shell = patch({});
      if (record) {
        const asked: string[] = [];
        (window as unknown as { __asked: string[] }).__asked = asked;
        shell.PluginHeaders = [
          { name: "App", methods: [{ name: "minimizeApp", rtype: "promise" }] },
        ];
        shell.nativePromise = (plugin: string, method: string) => {
          asked.push(`${plugin}.${method}`);
          return Promise.resolve();
        };
      }
      let real: unknown = shell;
      Object.defineProperty(window, "Capacitor", {
        configurable: true,
        enumerable: true,
        get() {
          return real;
        },
        set(v) {
          real = v && typeof v === "object" ? patch(v as Record<string, unknown>) : v;
        },
      });
    },
    { plat: platform, record: recordAppCalls },
  );
}

test.describe("native app chrome is in the first frame", () => {
  test("website: the bar and the placeholder strip never show", async ({ page }) => {
    await page.goto("/recipe.html");
    await expect(page.locator("nav.site-nav")).toHaveCount(1);
    await expect(page.locator(".site-nav--static")).toHaveCount(0);
    await expect(page.locator("nav.bottom-nav")).toBeHidden();
    await expect(page.locator("html")).not.toHaveClass(/is-capacitor/);
  });

  test("android: bar, active tab and strip are present before any module script runs", async ({
    context,
    page,
  }) => {
    await forceNative(context, "android");
    // No module bundle: only the HTML, style.css and theme-init.js get to run,
    // which is the state the first frame is painted from.
    await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto("/recipe.html", { waitUntil: "domcontentloaded" });

    await expect(page.locator("html")).toHaveClass(/is-capacitor/);
    const bar = page.locator("nav.bottom-nav");
    await expect(bar).toBeVisible();
    await expect(bar.locator(".bottom-nav__tab")).toHaveCount(5);
    const active = bar.locator(".bottom-nav__tab.active");
    await expect(active).toHaveCount(1);
    await expect(active).toHaveText("Builder");
    await expect(active).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".site-nav--static")).toBeVisible();
    const firstFrameStrip = await page.locator(".site-nav--static").boundingBox();

    // Full load: the built top nav takes the placeholder's place at the same
    // size (so the page does not shift), and the bar is wired.
    const loaded = await context.newPage();
    await loaded.goto("/recipe.html");
    await expect(loaded.locator(".site-nav--static")).toHaveCount(0);
    await expect(loaded.locator("nav.site-nav")).toHaveCount(1);
    expect(await loaded.locator("nav.site-nav").boundingBox()).toEqual(firstFrameStrip);
    await expect(loaded.locator("nav.bottom-nav")).toBeVisible();
    await loaded.locator("nav.bottom-nav button.bottom-nav__tab").click();
    await expect(loaded.locator(".more-sheet")).toHaveClass(/is-open/);
  });

  test("the More tab is the active one on pages behind the More sheet", async ({
    context,
    page,
  }) => {
    await forceNative(context, "android");
    await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto("/minerals.html", { waitUntil: "domcontentloaded" });
    const active = page.locator("nav.bottom-nav .bottom-nav__tab.active");
    await expect(active).toHaveCount(1);
    await expect(active).toHaveText("More");
  });

  test("ios: the bar shows and the brand strip stays hidden", async ({ context, page }) => {
    await forceNative(context, "ios");
    await page.route("**/assets/*.js", (route) => route.abort());
    await page.goto("/index.html", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveClass(/platform-ios/);
    await expect(page.locator("nav.bottom-nav")).toBeVisible();
    await expect(page.locator(".site-nav--static")).toBeHidden();
  });

  test("android: the brand strip keeps its height on a phone turned on its side", async ({
    context,
    page,
  }) => {
    await forceNative(context, "android");
    await page.setViewportSize({ width: 914, height: 411 });
    await page.goto("/login.html");
    const strip = (await page.locator("nav.site-nav").boundingBox())!;
    const logo = (await page.locator("nav.site-nav .nav-brand svg").boundingBox())!;
    expect(logo.y).toBeGreaterThanOrEqual(strip.y);
    expect(logo.y + logo.height).toBeLessThanOrEqual(strip.y + strip.height);
  });

  // The WebView gets shorter while Android's keyboard is up (trackKeyboard in
  // src/components/ui-shared.ts); a smaller viewport stands in for that.
  test("android: the bottom bar and the picker's filters make room for the keyboard", async ({
    context,
    page,
  }) => {
    await forceNative(context, "android");
    const full = { width: 412, height: 860 };
    const withKeyboard = { width: 412, height: 520 };
    await page.setViewportSize(full);
    await page.goto("/taste.html");
    const bar = page.locator("nav.bottom-nav");
    await expect(bar).toBeVisible();

    // Shorter with nothing being typed (split screen) is not a keyboard.
    await page.setViewportSize(withKeyboard);
    await expect(page.locator("html")).not.toHaveClass(/keyboard-open/);
    await expect(bar).toBeVisible();
    await page.setViewportSize(full);

    await page.evaluate(() => window.showLibraryPicker!({ brewMethod: "filter", onAdd() {} }));
    const filters = page.locator(".library-picker-filters");
    await expect(filters).toBeVisible();
    await page.locator(".library-picker-search-input").focus();
    await page.setViewportSize(withKeyboard);
    await expect(bar).toBeHidden();
    await expect(filters).toBeHidden();

    // Leaving the field brings them back even if the page stays short, so a
    // window resize taken for the keyboard cannot leave the app without its bar.
    await page.locator(".library-picker-close").focus();
    await expect(bar).toBeVisible();
    await expect(filters).toBeVisible();

    await page.setViewportSize(full);
    await page.locator(".library-picker-search-input").focus();
    await page.setViewportSize(withKeyboard);
    await expect(bar).toBeHidden();
    await page.setViewportSize(full);
    await expect(bar).toBeVisible();
    await expect(filters).toBeVisible();
  });

  // The App plugin fires "backbutton" on the document for each press of
  // Android's Back once the app listens for it (initBackButton in
  // src/lib/capacitor-bootstrap.ts).
  test("android: Back closes what is open before it leaves the page", async ({ context, page }) => {
    await forceNative(context, "android");
    const back = () => page.evaluate(() => document.dispatchEvent(new Event("backbutton")));
    await page.goto("/taste.html");
    await page.goto("/index.html");

    await page.locator("nav.bottom-nav button.bottom-nav__tab").click();
    await expect(page.locator(".more-sheet")).toBeVisible();
    await back();
    await expect(page.locator(".more-sheet")).toBeHidden();
    await expect(page).toHaveURL(/index\.html/);

    await page.locator("#edit-minerals-btn").click();
    const dialog = page.getByRole("dialog", { name: "Available Minerals & Concentrates" });
    await expect(dialog).toBeVisible();
    // The sign-in modal opens on top of this one: Back closes only that.
    await page.evaluate(() => window.openLoginModal!({ reason: "save" }));
    const email = page.locator("#login-modal-email");
    await expect(email).toBeVisible();
    await back();
    await expect(email).toBeHidden();
    await expect(dialog).toBeVisible();
    await back();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/index\.html/);

    await back();
    await page.waitForURL("**/taste.html");
  });

  test("android: Back on the first page leaves the app", async ({ context, page }) => {
    await forceNative(context, "android", { recordAppCalls: true });
    const back = () => page.evaluate(() => document.dispatchEvent(new Event("backbutton")));
    const asked = () => page.evaluate(() => (window as unknown as { __asked: string[] }).__asked);

    await page.goto("/index.html");
    await page.goto("/taste.html");
    await back();
    await page.waitForURL("**/index.html");
    expect(await asked()).toEqual([]);

    await back();
    await expect.poll(asked).toEqual(["App.minimizeApp"]);
    await expect(page).toHaveURL(/index\.html/);
  });

  test("a tapped tab takes the highlight on the page being left", async ({ context, page }) => {
    await forceNative(context, "android");
    await page.goto("/recipe.html");
    const bar = page.locator("nav.bottom-nav");
    await expect(bar.locator(".bottom-nav__tab.active")).toHaveText("Builder");

    // Record the bar as this page leaves: that is the last frame the user sees
    // of it, and the one the page transition captures.
    await page.evaluate(() => {
      window.addEventListener("pagehide", () => {
        const tabs = document.querySelectorAll("nav.bottom-nav .bottom-nav__tab.active");
        const pill = tabs[0] && tabs[0].querySelector(".bottom-nav__pill");
        sessionStorage.setItem(
          "cw_test_leaving_bar",
          JSON.stringify({
            active: Array.from(tabs).map((t) => (t.textContent || "").trim()),
            pillTransition: pill ? getComputedStyle(pill).transitionDuration : null,
          }),
        );
      });
    });
    await bar.locator("a.bottom-nav__tab", { hasText: "Tuner" }).click();

    await page.waitForURL("**/taste.html");
    const leaving = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("cw_test_leaving_bar") || "null"),
    );
    // No fade on the move (0s), or the capture would catch the pill half faded.
    expect(leaving).toEqual({ active: ["Tuner"], pillTransition: "0s" });
    await expect(page.locator("nav.bottom-nav .bottom-nav__tab.active")).toHaveText("Tuner");
  });

  test("only the android app asks for a tab's page to be loaded on touch down", async ({
    browser,
  }) => {
    for (const platform of ["android", "ios"] as const) {
      const context = await browser.newContext();
      await forceNative(context, platform);
      const page = await context.newPage();
      await page.goto("/recipe.html");
      await expect(page.locator("nav.bottom-nav")).toBeVisible();
      const rules = page.locator('script[type="speculationrules"]');
      if (platform === "android") {
        await expect(rules).toHaveCount(1);
        expect(JSON.parse((await rules.textContent()) || "{}")).toEqual({
          prerender: [
            { where: { selector_matches: "a.bottom-nav__tab" }, eagerness: "conservative" },
          ],
        });
      } else {
        await expect(rules).toHaveCount(0);
      }
      await context.close();
    }
  });
});
