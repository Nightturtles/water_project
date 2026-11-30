// The rules behind cafelytic.com/get (src/lib/store-links.ts): which store a
// device is sent to and how the campaign travels with it.

import { test, expect } from "vitest";
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  buildGetLinks,
  detectPlatform,
} from "../src/lib/store-links";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
// The in-app browsers ads open in keep the platform's own tokens.
const INSTAGRAM_IOS_UA = IPHONE_UA.replace("Safari/604.1", "Instagram 350.0.0.0");

test("platform comes from the user agent", () => {
  expect(detectPlatform(IPHONE_UA, "iPhone", 5)).toBe("ios");
  expect(detectPlatform(INSTAGRAM_IOS_UA, "iPhone", 5)).toBe("ios");
  expect(detectPlatform(ANDROID_UA, "Linux armv81", 5)).toBe("android");
  expect(detectPlatform(MAC_UA, "MacIntel", 0)).toBe("other");
  expect(detectPlatform("", "", 0)).toBe("other");
});

test("an iPad asking for the desktop site calls itself a Mac but has a touch screen", () => {
  expect(detectPlatform(MAC_UA, "MacIntel", 5)).toBe("ios");
});

test("iOS goes to the App Store, with Apple's campaign tokens when a provider token is set", () => {
  const search = "?utm_source=reddit&utm_medium=cpc&utm_campaign=launch";
  const links = buildGetLinks("ios", search, "./", true, "1234567");
  expect(links.destination).toBe("app-store");
  expect(links.target).toBe(`${APP_STORE_URL}?pt=1234567&ct=launch&mt=8`);
});

test("without a provider token the App Store link is plain: Apple ignores ct on its own", () => {
  const links = buildGetLinks("ios", "?utm_campaign=launch", "./", true, "");
  expect(links.target).toBe(APP_STORE_URL);
});

test("Apple's campaign token falls back to the source and is cut to 40 characters", () => {
  expect(buildGetLinks("ios", "?utm_source=newsletter", "./", true, "1").target).toBe(
    `${APP_STORE_URL}?pt=1&ct=newsletter&mt=8`,
  );
  const long = "x".repeat(60);
  const target = buildGetLinks("ios", `?utm_campaign=${long}`, "./", true, "1").target;
  expect(new URL(target).searchParams.get("ct")).toBe("x".repeat(40));
});

test("Android goes to Play with the campaign as the install referrer", () => {
  const search = "?utm_source=reddit&utm_medium=cpc&utm_campaign=launch";
  const links = buildGetLinks("android", search, "./", true, "");
  expect(links.destination).toBe("play-store");
  const url = new URL(links.target);
  expect(url.origin + url.pathname).toBe("https://play.google.com/store/apps/details");
  expect(url.searchParams.get("id")).toBe("com.cafelytic.app");
  // Decoded once by the URL parser, the referrer is the utm string itself.
  expect(url.searchParams.get("referrer")).toBe(
    "utm_source=reddit&utm_medium=cpc&utm_campaign=launch",
  );
});

test("Android goes to the website while the Play listing is not public", () => {
  const links = buildGetLinks("android", "?utm_source=reddit", "./", false, "");
  expect(links.destination).toBe("web");
  expect(links.target).toBe("./?utm_source=reddit");
});

test("anything else goes to the website with the campaign still on the URL", () => {
  const links = buildGetLinks("other", "?utm_source=x&utm_campaign=y", "./", true, "1");
  expect(links.destination).toBe("web");
  expect(links.target).toBe("./?utm_source=x&utm_campaign=y");
});

test("no campaign: plain addresses everywhere", () => {
  const links = buildGetLinks("other", "", "./", true, "1");
  expect(links).toEqual({
    destination: "web",
    target: "./",
    appStore: APP_STORE_URL,
    playStore: PLAY_STORE_URL,
    web: "./",
  });
});

test("only utm parameters are carried, and their values cannot break out of the link", () => {
  const search =
    "?utm_source=" +
    encodeURIComponent("a&id=com.evil.app") +
    "&next=//evil.test&utm_campaign=" +
    encodeURIComponent("c d#frag");
  const links = buildGetLinks("android", search, "./", true, "9");

  const play = new URL(links.playStore);
  expect(play.searchParams.get("id")).toBe("com.cafelytic.app");
  expect(play.searchParams.getAll("id")).toHaveLength(1);
  expect(play.hash).toBe("");
  const referrer = new URLSearchParams(play.searchParams.get("referrer") || "");
  expect(referrer.get("utm_source")).toBe("a&id=com.evil.app");
  expect(referrer.get("utm_campaign")).toBe("c d#frag");
  expect(referrer.has("next")).toBe(false);

  expect(links.web).not.toContain("next=");
  expect(links.web.startsWith("./?")).toBe(true);
  expect(new URL(links.appStore).searchParams.get("ct")).toBe("c d#frag");
});

test("an overlong value is cut rather than passed through whole", () => {
  const links = buildGetLinks("other", `?utm_source=${"s".repeat(500)}`, "./", true, "");
  expect(links.web).toBe(`./?utm_source=${"s".repeat(100)}`);
});
