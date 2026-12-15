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
