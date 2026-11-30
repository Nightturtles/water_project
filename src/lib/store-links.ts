// =============================================================================
// store-links.ts — where "get the app" links point
//
// One place for the App Store and Google Play addresses, the switch that says
// whether the Play listing is public, and the rules behind cafelytic.com/get:
// the campaign link that sends a visitor to the right store for their device
// and carries the campaign name along so the install can be attributed.
//
// Pure: nothing here touches the DOM, so tests/store-links.test.ts covers it
// directly. Used by src/components/get-redirect.ts (the /get page) and by the
// footer store badges in src/components/ui-shared.ts.
//
// How attribution travels, per destination:
//   - Google Play: the utm_* values ride in the `referrer` parameter. Play
//     hands it to the app on first launch and the Firebase Analytics SDK reads
//     it, so the install shows up in Google Analytics under that source and
//     campaign. No app code involved.
//   - App Store: there is no install referrer on iOS. Apple counts downloads
//     per campaign in App Store Connect (App Analytics) when the link carries
//     a provider token (`pt`) and a campaign token (`ct`).
//   - Website: the utm_* values stay on the URL and gtag.js reads them.
// =============================================================================

export const APP_STORE_URL = "https://apps.apple.com/app/id6777549437";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.cafelytic.app";

// Google Play listing is not public yet. Flip to true when it is: /get then
// sends Android visitors to Play (until then they get the website), and the
// footer shows the Play badge (which also needs the official badge art pasted
// into GOOGLE_BADGE_SVG in ui-shared.ts).
export const PLAY_STORE_LIVE: boolean = false;

// Apple's provider token for this developer account: the `pt=` number App
// Store Connect puts in a campaign link (App Analytics > Acquisition >
// Campaigns > Generate Campaign Link). Apple ignores `ct` without it, so
// while this is empty /get still routes iPhones to the App Store but Apple
// reports no per-campaign downloads.
export const APP_STORE_PROVIDER_TOKEN: string = "";

// Apple truncates nothing for us: a campaign token over 40 characters is
// rejected, so cut it here.
const APP_STORE_CAMPAIGN_MAX = 40;
// Generous cap per value; keeps a mangled or hostile link from producing an
// enormous store URL.
const UTM_VALUE_MAX = 100;

// The campaign parameters /get accepts. Anything else on the URL is dropped.
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export type DevicePlatform = "ios" | "android" | "other";
export type GetDestination = "app-store" | "play-store" | "web";

export interface GetLinks {
  // Where this visitor should be sent.
  destination: GetDestination;
  target: string;
  // All three, each carrying the campaign, for the page's manual links (some
  // in-app browsers refuse to open a store without a tap).
  appStore: string;
  playStore: string;
  web: string;
}

// Platform from the user agent. iPadOS Safari in its default "desktop site"
// mode calls itself a Mac; a Mac with a multi-touch screen does not exist, so
// touch points tell them apart.
export function detectPlatform(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
): DevicePlatform {
  const iPadOSDesktop = platform === "MacIntel" && maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/.test(userAgent) || iPadOSDesktop) return "ios";
  if (/Android/.test(userAgent)) return "android";
  return "other";
}

// The utm_* parameters of a query string, in a fixed order, re-encoded.
// Returns "" when there are none.
function campaignQuery(search: string): { query: string; params: URLSearchParams } {
  const given = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of UTM_KEYS) {
    const value = (given.get(key) || "").trim().slice(0, UTM_VALUE_MAX);
    if (value) kept.set(key, value);
  }
  return { query: kept.toString(), params: kept };
}

function appStoreLink(params: URLSearchParams, providerToken: string): string {
  // Apple shows one name per campaign, so prefer the campaign and fall back to
  // the source.
  const campaign = (params.get("utm_campaign") || params.get("utm_source") || "").slice(
    0,
    APP_STORE_CAMPAIGN_MAX,
  );
  if (!providerToken || !campaign) return APP_STORE_URL;
  const q = new URLSearchParams({ pt: providerToken, ct: campaign, mt: "8" });
  return `${APP_STORE_URL}?${q.toString()}`;
}

function playStoreLink(query: string): string {
  // The whole utm string is one value of `referrer`, so it is encoded again.
  return query ? `${PLAY_STORE_URL}&referrer=${encodeURIComponent(query)}` : PLAY_STORE_URL;
}

// Everything the /get page needs for one visit. `webBase` is the website's
// address relative to the page ("./"). The last two arguments exist so tests
// can exercise the Play and campaign-token branches before they are switched on.
export function buildGetLinks(
  devicePlatform: DevicePlatform,
  search: string,
  webBase: string = "./",
  playLive: boolean = PLAY_STORE_LIVE,
  providerToken: string = APP_STORE_PROVIDER_TOKEN,
): GetLinks {
  const { query, params } = campaignQuery(search);
  const appStore = appStoreLink(params, providerToken);
  const playStore = playStoreLink(query);
  const web = query ? `${webBase}?${query}` : webBase;

  let destination: GetDestination = "web";
  if (devicePlatform === "ios") destination = "app-store";
  else if (devicePlatform === "android" && playLive) destination = "play-store";

  const target =
    destination === "app-store" ? appStore : destination === "play-store" ? playStore : web;
  return { destination, target, appStore, playStore, web };
}
