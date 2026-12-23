import { describe, expect, it } from "vitest";
import {
  canJoinAndroidTest,
  shouldAutoShowInvite,
  type InviteEnv,
} from "../src/lib/android-test-invite";

const desktop: InviteEnv = {
  groupUrl: "https://groups.google.com/g/example",
  native: false,
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0",
  platform: "Win32",
  maxTouchPoints: 0,
  webdriver: false,
  pathname: "/index.html",
  seen: false,
  forced: false,
};
const android = { ...desktop, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0" };

describe("Android test invitation", () => {
  it("is shown once to desktop and Android visitors", () => {
    expect(shouldAutoShowInvite(desktop)).toBe(true);
    expect(shouldAutoShowInvite(android)).toBe(true);
    expect(shouldAutoShowInvite({ ...desktop, pathname: "/" })).toBe(true);
    expect(shouldAutoShowInvite({ ...android, seen: true })).toBe(false);
  });

  it("is never offered on iPhone, iPad, or inside the apps", () => {
    const iphone = { ...desktop, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0)" };
    const ipad = {
      ...desktop,
      userAgent: "Mozilla/5.0 (Macintosh)",
      platform: "MacIntel",
      maxTouchPoints: 5,
    };
    for (const env of [iphone, ipad, { ...android, native: true }]) {
      expect(canJoinAndroidTest(env)).toBe(false);
      expect(shouldAutoShowInvite(env)).toBe(false);
    }
    // A Mac without a touch screen is a desktop.
    expect(canJoinAndroidTest({ ...ipad, maxTouchPoints: 0 })).toBe(true);
  });

  it("is off everywhere until the testers group link is set", () => {
    expect(canJoinAndroidTest({ ...android, groupUrl: "" })).toBe(false);
  });

  it("does not pop up on sign-in, support, privacy or consent pages, but can still be opened there", () => {
    for (const pathname of [
      "/login.html",
      "/reset-password.html",
      "/support.html",
      "/privacy/",
      "/oauth/consent.html",
    ]) {
      expect(shouldAutoShowInvite({ ...desktop, pathname })).toBe(false);
      expect(canJoinAndroidTest({ ...desktop, pathname })).toBe(true);
    }
  });

  it("stays out of automated browsers unless forced, and force does not repeat it", () => {
    expect(shouldAutoShowInvite({ ...desktop, webdriver: true })).toBe(false);
    expect(shouldAutoShowInvite({ ...desktop, webdriver: true, forced: true })).toBe(true);
    expect(shouldAutoShowInvite({ ...desktop, webdriver: true, forced: true, seen: true })).toBe(
      false,
    );
  });
});
