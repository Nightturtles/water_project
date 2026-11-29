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
async function forceNative(context: BrowserContext, platform: "android" | "ios"): Promise<void> {
  await context.addInitScript((plat) => {
    const patch = (v: Record<string, unknown>): Record<string, unknown> => {
      v.isNativePlatform = () => true;
      v.getPlatform = () => plat;
      return v;
    };
    let real: unknown = patch({});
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
  }, platform);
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
});
