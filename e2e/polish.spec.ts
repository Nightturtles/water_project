// Small wording and layout behaviours found by going through the Android app
// by hand, each with nothing else pinning it. Nothing here signs in or reaches
// Supabase for more than the public recipe list, which the tests stub or cut.

import { test, expect, type Page } from "@playwright/test";
import { stubLoggedIn } from "./_auth-stub";

const OFFLINE = "Couldn't reach Cafelytic. Check your connection and try again.";

async function skipIntro(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("cw_calculator_welcome_dismissed", "true");
    localStorage.setItem("cw_start_banner_dismissed", "1");
  });
}

test.describe("offline", () => {
  test("login page: sign-in and password reset both name the connection", async ({ page }) => {
    await page.route("**/auth/v1/**", (route) => route.abort());
    await page.goto("/login.html");
    await page.locator("#login-email").fill("someone@example.com");
    await page.locator("#login-password").fill("not-a-real-password");
    await page.locator("#login-submit").click();
    await expect(page.locator(".login-error")).toHaveText(OFFLINE);

    // A reset link that was never requested must not be reported as sent.
    await page.getByText("Forgot password?").click();
    await expect(page.locator(".login-error")).toBeEmpty();
    await page.locator("#login-submit").click();
    await expect(page.locator(".login-error")).toHaveText(OFFLINE);
    await expect(page.locator(".login-success")).toBeHidden();
  });

  test("library: no recipe count until there are recipes to count", async ({ page }) => {
    let fail = (): void => {};
    const failed = new Promise<void>((resolve) => (fail = resolve));
    await page.route("**/rest/v1/target_profiles*", async (route) => {
      await failed;
      await route.abort();
    });
    await page.goto("/library.html");
    const count = page.locator(".rx-result-count");
    await expect(count).toHaveText("Loading recipes…");
    fail();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 20_000 });
    await expect(count).toBeEmpty();
  });
});

test.describe("sign-in prompt", () => {
  // One heading per thing that was tapped, never the internal reason name.
  const cases = [
    ["/index.html", "#source-edit-mode-btn", "Sign in to edit your starting water"],
    ["/index.html", "#target-edit-mode-btn", "Sign in to edit your profiles"],
    ["/index.html", "#estimate-open-btn", "Sign in to estimate your water"],
    ["/taste.html", "#taste-edit-mode-btn", "Sign in to edit your profiles"],
    ["/minerals.html", "#stock-add-new-btn", "Sign in to create a concentrate"],
  ] as const;
  for (const [path, button, heading] of cases) {
    test(`${button} on ${path}: "${heading}"`, async ({ page }) => {
      await skipIntro(page);
      await page.goto(path);
      const btn = page.locator(button);
      await expect(btn).toHaveClass(/auth-locked/);
      // Some of these sit inside a collapsed list.
      await btn.evaluate((el: HTMLElement) => el.click());
      await expect(page.locator("#login-modal-heading")).toHaveText(heading);
    });
  }
});

test.describe("starting water list", () => {
  test.beforeEach(async ({ page }) => {
    await skipIntro(page);
    await stubLoggedIn(page);
    await page.setViewportSize({ width: 412, height: 860 });
    await page.goto("/index.html");
  });

  test("the ZIP form opens right below its button, above Fewer options", async ({ page }) => {
    // Nothing to show yet, so no gap below the list either.
    await expect(page.locator("#estimate-water-card")).toBeHidden();
    await page.getByRole("button", { name: "More options" }).click();
    const button = (await page.locator("#estimate-open-btn").boundingBox())!;
    await page.locator("#estimate-open-btn").click();
    const zip = page.locator("#estimate-zip");
    await expect(zip).toBeFocused();
    const zipBox = (await zip.boundingBox())!;
    const fewer = (await page.getByRole("button", { name: "Fewer options" }).boundingBox())!;
    expect(zipBox.y).toBeLessThan(button.y + button.height + 24);
    expect(zipBox.y).toBeLessThan(fewer.y);
    // The placeholder fits.
    const clipped = await zip.evaluate((el: HTMLInputElement) => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      const s = getComputedStyle(el);
      ctx.font = s.font;
      const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      return ctx.measureText(el.placeholder).width > room;
    });
    expect(clipped).toBe(false);

    // What was typed survives a redraw of the list, and so does the form.
    await zip.fill("94107");
    await page.locator("#source-edit-mode-btn").click();
    await expect(zip).toHaveValue("94107");
    await expect(zip).toBeVisible();
  });

  test("a preset's label is centered unless edit mode shows its delete mark", async ({ page }) => {
    const padding = () =>
      page.locator('#source-presets [data-preset="distilled"]').evaluate((el) => {
        const s = getComputedStyle(el);
        return parseFloat(s.paddingRight) - parseFloat(s.paddingLeft);
      });
    expect(await padding()).toBe(0);
    await page.locator("#source-edit-mode-btn").click();
    expect(await padding()).toBeGreaterThan(0);
  });
});

test("switching profiles with unsaved edits asks in the app's own dialog", async ({ page }) => {
  page.on("dialog", (d) => {
    void d.dismiss();
    throw new Error("native dialog: " + d.message());
  });
  await skipIntro(page);
  await stubLoggedIn(page);
  await page.goto("/index.html");
  const tile = (slug: string) => page.locator(`#profile-buttons [data-profile="${slug}"]`);
  await expect(tile("cafelytic-filter")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#target-edit-mode-btn").click();
  await page.locator("#target-calcium").fill("33");

  await tile("lotus-simple-sweet").click();
  await expect(page.locator("#confirm-message")).toHaveText("Discard unsaved changes?");
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(tile("cafelytic-filter")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#target-calcium")).toHaveValue("33");

  await tile("lotus-simple-sweet").click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(tile("lotus-simple-sweet")).toHaveAttribute("aria-pressed", "true");
});

test("result tiles line up: GH, KH and TDS, and SO₄:Cl with the ions", async ({ page }) => {
  await skipIntro(page);
  // Signed out, the display mode is kept for the visit only.
  await page.addInitScript(() => sessionStorage.setItem("cw_mineral_display_mode", "advanced"));
  await page.setViewportSize({ width: 412, height: 860 });
  await page.goto("/taste.html");
  const top = (selector: string) =>
    page.locator(selector).evaluate((el) => {
      const cell = el.closest(".metric, .result-cell")!;
      return Math.round(el.getBoundingClientRect().top - cell.getBoundingClientRect().top);
    });
  expect(await top("#res-tds")).toBe(await top("#res-gh"));
  expect(await top("#res-so4cl")).toBe(await top("#res-chloride"));
});

test("dark theme: white-on-blue buttons and value chips keep their contrast", async ({ page }) => {
  await skipIntro(page);
  await page.addInitScript(() => localStorage.setItem("cw_theme", "dark"));
  await page.goto("/support.html");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const contrast = await page.locator(".login-submit-btn").evaluate((el) => {
    const lum = (rgb: string) => {
      const [r, g, b] = rgb.match(/\d+/g)!.map((n) => {
        const c = Number(n) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const s = getComputedStyle(el);
    const [hi, lo] = [lum(s.color), lum(s.backgroundColor)].sort((a, b) => b - a);
    return (hi! + 0.05) / (lo! + 0.05);
  });
  expect(contrast).toBeGreaterThan(4.5);

  await page.goto("/index.html");
  const [chip, card] = await page
    .locator("#source-readonly-tags .base-tag")
    .first()
    .evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(el.closest(".card")!).backgroundColor,
    ]);
  expect(chip).not.toBe(card);
});
