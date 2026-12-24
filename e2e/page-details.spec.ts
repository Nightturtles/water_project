// Small behaviours of the Calculator, Recipe Builder and Taste Tuner found by
// using the Android app by hand. stubLoggedIn keeps sync inert, so nothing
// reaches Supabase.

import { test, expect, type Page } from "@playwright/test";
import { stubLoggedIn } from "./_auth-stub";

test.describe("page details", () => {
  test.describe.configure({ timeout: 30_000 });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("cw_calculator_welcome_dismissed", "true");
      localStorage.setItem("cw_start_banner_dismissed", "1");
    });
    await stubLoggedIn(page);
  });

  async function pickSourceWater(page: Page, key: string): Promise<void> {
    await page.getByRole("button", { name: "More options" }).click();
    await page.locator(`#source-presets [data-preset="${key}"]`).click();
  }

  test("a buffer that is no longer needed goes back to 0 g", async ({ page }) => {
    await page.goto("/index.html");
    const bakingSoda = page.locator('[data-mineral="baking-soda"] .result-value');
    await expect(bakingSoda).not.toHaveText("0.00 g");
    await pickSourceWater(page, "hard-tap");
    await expect(page.getByText(/already exceeds the target for Alkalinity/)).toBeVisible();
    await expect(bakingSoda).toHaveText("0.00 g");
  });

  test("deleting a custom water names it and does not offer to restore built-in ones", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(
        "cw_custom_profiles",
        JSON.stringify({
          "my-well": { label: "My Well", calcium: 20, magnesium: 5, bicarbonate: 30 },
        }),
      );
    });
    await page.goto("/index.html");
    const restoreBar = page.locator("#restore-source-bar");
    const remove = async (key: string, label: string) => {
      const more = page.getByRole("button", { name: "More options" });
      if (await more.isVisible()) await more.click();
      await page.locator(`#source-presets [data-delete="${key}"]`).click();
      await expect(page.locator("#confirm-message")).toHaveText(`Delete \u201c${label}\u201d?`);
      await page.locator("#confirm-yes").click();
      await expect(page.locator(`#source-presets [data-preset="${key}"]`)).toHaveCount(0);
    };
    await page.getByRole("button", { name: "Edit Starting Water" }).click();
    await remove("my-well", "My Well");
    await expect(restoreBar).toBeHidden();
    await remove("volvic", "Volvic");
    await expect(restoreBar).toBeVisible();
  });

  test("Taste Tuner shows no change while every slider is at 0", async ({ page }) => {
    await page.goto("/taste.html");
    for (const card of await page.locator("#taste-presets [data-preset]").all()) {
      const key = await card.getAttribute("data-preset");
      if (key === "custom" || key === "library") continue;
      await card.click();
      for (const id of ["gh", "kh", "tds"]) {
        await expect(page.locator(`#delta-res-${id}`), `${key} ${id}`).toHaveText("0");
      }
    }
  });

  // An edit to a recipe's numbers rebuilds its saved profile. A field the
  // rebuild drops is then synced to the account as its default, for everyone if
  // the recipe is published.
  test.describe("editing a saved recipe keeps its roast", () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        if (sessionStorage.getItem("seeded")) return;
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("cw_target_preset", "my-light");
        localStorage.setItem(
          "cw_custom_target_profiles",
          JSON.stringify({
            "my-light": {
              label: "My Light",
              brewMethod: "filter",
              roast: ["light"],
              calcium: 30,
              magnesium: 12,
              alkalinity: 40,
              potassium: 0,
              sodium: 18,
              sulfate: 47,
              chloride: 53,
              bicarbonate: 49,
              description: "",
              creatorUserId: null,
            },
          }),
        );
      });
    });
    const saved = (page: Page) =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("cw_custom_target_profiles")!)["my-light"],
      );

    test("Calculator", async ({ page }) => {
      await page.goto("/index.html");
      await expect(page.locator('#profile-buttons [data-profile="my-light"]')).toContainText(
        "filter \u00b7 light",
      );
      await page.locator("#target-edit-mode-btn").click();
      await page.locator("#target-calcium").fill("35");
      await page.locator("#target-edit-mode-btn").click();
      await expect.poll(async () => (await saved(page)).calcium).toBe(35);
      expect((await saved(page)).roast).toEqual(["light"]);
      await expect(page.locator('#profile-buttons [data-profile="my-light"]')).toContainText(
        "filter \u00b7 light",
      );
    });

    test("Taste Tuner", async ({ page }) => {
      await page.goto("/taste.html");
      await page.locator("#taste-edit-mode-btn").click();
      await page.locator("#current-update-btn").click();
      await page.locator("#confirm-yes").click();
      await expect(page.locator("#current-save-status")).toHaveText("Profile updated.");
      expect((await saved(page)).roast).toEqual(["light"]);
    });
  });

  test("typing into a field that shows 0 replaces the 0", async ({ page }) => {
    await page.goto("/recipe.html");
    const dose = page.locator('#mineral-inputs input[type="number"]').first();
    await expect(dose).toHaveValue("0");
    await dose.click();
    await page.keyboard.type("5");
    await expect(dose).toHaveValue("5");
  });

  test("the volume unit fits its box on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 411, height: 914 });
    await page.goto("/index.html");
    const spare = await page.locator("#volume-unit").evaluate((el) => {
      const select = el as HTMLSelectElement;
      const style = getComputedStyle(select);
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.font = `16px ${style.fontFamily}`;
      const room =
        select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return room - ctx.measureText("Gallons").width;
    });
    expect(spare).toBeGreaterThan(0);
  });
});

test.describe("page details, signed out", () => {
  // Edit mode puts a delete button on every card. Signed out, a confirmed
  // delete changed nothing, and just opening edit mode said "Saved".
  test("Taste Tuner: Edit Profiles asks for sign-in", async ({ page }) => {
    await page.goto("/taste.html");
    await expect(page.locator("#taste-presets [data-preset]").first()).toBeVisible();
    // force: a gated button is aria-disabled, which Playwright waits out.
    await page.locator("#taste-edit-mode-btn").click({ force: true });
    await expect(page.locator("#login-modal-email")).toBeVisible();
    await expect(page.locator("#taste-edit-mode-btn")).toHaveText("Edit Profiles");
    await expect(page.locator("#taste-presets [data-delete]")).toHaveCount(0);
  });
});

test.describe("the largest Android text size", () => {
  // The app's WebView scales text like this for Android's font size setting.
  // Chromium applies it only when it emulates a phone.
  test.use({ viewport: { width: 412, height: 900 }, isMobile: true, hasTouch: true });

  for (const path of [
    "index",
    "recipe",
    "taste",
    "library",
    "minerals",
    "login",
    "support",
    "start",
    "privacy/index",
  ]) {
    test(`${path}.html does not scroll sideways`, async ({ page }) => {
      await page.goto(`/${path}.html`);
      const heading = page.locator("h1").first();
      const normal = (await heading.boundingBox())!.height;
      await page.addStyleTag({ content: "html { -webkit-text-size-adjust: 200% !important; }" });
      await expect
        .poll(async () => (await heading.boundingBox())!.height)
        .toBeGreaterThan(normal * 1.5);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(412);
    });
  }
});
