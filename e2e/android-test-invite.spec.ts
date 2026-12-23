import { test, expect } from "@playwright/test";

// The website's one-time invitation to the Android closed test
// (src/components/android-test-invite.ts). Playwright sets navigator.webdriver,
// which keeps the invitation out of every other spec; these tests switch it on
// with the force flag.

const SEEN = "cafelytic_android_test_invite";
const FORCE = "cafelytic_android_test_invite_force";

test.describe("Android test invitation", () => {
  test("appears once, links to the group and the Play test page, and does not come back", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page.evaluate((k) => localStorage.setItem(k, "1"), FORCE);
    await page.reload();

    const dialog = page.getByRole("dialog", { name: "Help test Cafelytic for Android" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Join the testers group" })).toHaveAttribute(
      "href",
      "https://groups.google.com/g/cafelytic-android-testers",
    );
    await expect(
      dialog.getByRole("link", { name: "Become a tester on Google Play" }),
    ).toHaveAttribute("href", "https://play.google.com/apps/testing/com.cafelytic.app");
    expect(await page.evaluate((k) => localStorage.getItem(k), SEEN)).toBe("1");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.reload();
    await expect(page.locator("footer .android-test-link__btn")).toBeVisible();
    await page.waitForTimeout(2000);
    await expect(dialog).toBeHidden();
  });

  test("the footer link opens it again, and an automated browser does not get the pop-up", async ({
    page,
  }) => {
    await page.goto("/taste.html");
    await page.waitForTimeout(2000);
    const dialog = page.getByRole("dialog", { name: "Help test Cafelytic for Android" });
    await expect(dialog).toBeHidden();
    expect(await page.evaluate((k) => localStorage.getItem(k), SEEN)).toBeNull();

    await page.getByRole("button", { name: "Help test the Android app" }).click();
    await expect(dialog).toBeVisible();
    // Tab stays inside the dialog: Close is the last stop, so Tab wraps to the
    // first link and Shift+Tab comes back.
    const close = dialog.getByRole("button", { name: "Close" });
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("link", { name: "Join the testers group" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(close).toBeFocused();

    // A dialog that opens on top gets Tab to itself.
    await page.evaluate(() => {
      const other = document.createElement("div");
      other.className = "confirm-overlay";
      other.innerHTML = '<div role="dialog"><button id="other-btn">Other</button></div>';
      document.body.appendChild(other);
    });
    await page.keyboard.press("Tab");
    await expect(page.locator("#other-btn")).toBeFocused();
    await page.evaluate(() =>
      document.querySelector("#other-btn")?.closest(".confirm-overlay")?.remove(),
    );

    await close.click();
    await expect(dialog).toBeHidden();
  });

  test("opened from the footer before the pop-up is due, it is not shown a second time", async ({
    page,
  }) => {
    await page.goto("/taste.html");
    await page.evaluate((k) => localStorage.setItem(k, "1"), FORCE);
    await page.reload();
    await page.getByRole("button", { name: "Help test the Android app" }).click();
    const dialog = page.getByRole("dialog", { name: "Help test Cafelytic for Android" });
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.waitForTimeout(2000);
    await expect(dialog).toBeHidden();
  });
});
