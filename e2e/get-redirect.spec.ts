import { test, expect } from "@playwright/test";

// cafelytic.com/get (get.html): the campaign link for ads and posts. It sends
// a visitor to the App Store, Google Play or the website for their device and
// carries the utm_* campaign along. The link-building rules are unit-tested in
// tests/store-links.test.ts; these cover the page itself, built and served.
//
// The Play branch is not covered here: PLAY_STORE_LIVE is off, so an Android
// visitor gets the website. Add a test for it when the switch is flipped.

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

const CAMPAIGN = "utm_source=e2e&utm_medium=test&utm_campaign=get-spec";

test.describe("/get - campaign link", () => {
  test("a desktop browser lands on the website with the campaign on the URL", async ({ page }) => {
    // Extensionless, as the link is published.
    await page.goto(`/get?${CAMPAIGN}`);
    await page.waitForURL((url) => url.pathname === "/" && url.search === `?${CAMPAIGN}`);
    await expect(page).toHaveTitle(/Cafelytic/);
  });

  test("parameters that are not utm_* are dropped", async ({ page }) => {
    await page.goto("/get?utm_source=e2e&next=%2F%2Fevil.test");
    await page.waitForURL((url) => url.pathname === "/" && url.search === "?utm_source=e2e");
  });

  test.describe("on an iPhone", () => {
    test.use({ userAgent: IPHONE_UA });

    test("goes to the App Store, and Back does not return to /get", async ({ page }) => {
      // Stand in for Apple: the test must not depend on (or load) the real store.
      await page.route("https://apps.apple.com/**", (route) =>
        route.fulfill({ contentType: "text/html", body: "<title>App Store stub</title>" }),
      );
      await page.goto("/login.html");
      await page.goto(`/get?${CAMPAIGN}`);
      await page.waitForURL(/^https:\/\/apps\.apple\.com\/app\/id6777549437/);
      await page.goBack();
      await page.waitForURL(/\/login\.html$/);
    });
  });

  test.describe("on Android, while the Play listing is not public", () => {
    test.use({ userAgent: ANDROID_UA });

    test("goes to the website with the campaign on the URL", async ({ page }) => {
      await page.goto(`/get?${CAMPAIGN}`);
      await page.waitForURL((url) => url.pathname === "/" && url.search === `?${CAMPAIGN}`);
    });
  });

  test("if the redirect is refused, the page's own links carry the campaign", async ({ page }) => {
    // Answer the redirect with "204 No Content", which leaves the browser on
    // the page, as an in-app browser that will not leave without a tap does.
    await page.route(
      (url) => url.pathname === "/" || url.pathname === "/index.html",
      (route) => route.fulfill({ status: 204 }),
    );
    await page.goto(`/get?${CAMPAIGN}`, { waitUntil: "commit" });
    await expect(page.locator("#get-web")).toHaveAttribute("href", `./?${CAMPAIGN}`);
    await expect(page.locator("#get-app-store")).toBeVisible();
    await expect(page.locator("#get-play-store")).toBeHidden();
    const play = await page.locator("#get-play-store").getAttribute("href");
    expect(new URL(play || "").searchParams.get("referrer")).toBe(CAMPAIGN);
  });
});
