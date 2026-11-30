// =============================================================================
// get-redirect.ts — controller for get.html (cafelytic.com/get)
//
// The campaign link for ads and posts. Sends the visitor to the App Store,
// Google Play or the website depending on their device, with the campaign
// carried along (see src/lib/store-links.ts for how each destination uses it).
//
// Its own module entry and deliberately tiny: no legacy-globals.ts, no Sentry,
// no analytics, no stylesheet, so the redirect is not kept waiting.
// =============================================================================

import { PLAY_STORE_LIVE, buildGetLinks, detectPlatform } from "../lib/store-links";

const links = buildGetLinks(
  detectPlatform(
    navigator.userAgent || "",
    navigator.platform || "",
    navigator.maxTouchPoints || 0,
  ),
  window.location.search,
);

// Point the page's own links at the campaign-carrying addresses first: an
// in-app browser that refuses the automatic redirect leaves the visitor on
// this page, and their tap should still be attributed.
function setLink(id: string, href: string, show: boolean): void {
  const a = document.getElementById(id);
  if (!(a instanceof HTMLAnchorElement)) return;
  a.href = href;
  a.hidden = !show;
}
setLink("get-app-store", links.appStore, true);
setLink("get-play-store", links.playStore, PLAY_STORE_LIVE);
setLink("get-web", links.web, true);

// replace(), so Back from the store does not land on this page and bounce the
// visitor forward again.
window.location.replace(links.target);
