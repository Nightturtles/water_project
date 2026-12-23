// The website's invitation to join the Android closed test: a dialog shown once
// per browser, plus a footer link that opens it again. Rules and links live in
// src/lib/android-test-invite.ts. Temporary: see the note there.

import {
  ANDROID_TEST_GROUP_URL,
  ANDROID_TEST_INVITE_FORCE_KEY,
  ANDROID_TEST_INVITE_SEEN_KEY,
  ANDROID_TEST_OPT_IN_URL,
  canJoinAndroidTest,
  shouldAutoShowInvite,
  type InviteEnv,
} from "../lib/android-test-invite";

// Long enough for the page to settle and for a sign-in prompt to claim the
// screen first.
const SHOW_DELAY_MS = 1500;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    // Storage blocked: the invitation could never be marked as seen, so it
    // would come back on every page. Treat it as seen.
    return key === ANDROID_TEST_INVITE_SEEN_KEY;
  }
}

// False when the flag could not be saved (storage blocked or full).
function markSeen(): boolean {
  try {
    localStorage.setItem(ANDROID_TEST_INVITE_SEEN_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

function readEnv(): InviteEnv {
  return {
    groupUrl: ANDROID_TEST_GROUP_URL,
    native:
      (
        window as { Capacitor?: { isNativePlatform?: () => boolean } }
      ).Capacitor?.isNativePlatform?.() === true,
    userAgent: navigator.userAgent || "",
    platform: navigator.platform || "",
    maxTouchPoints: navigator.maxTouchPoints || 0,
    webdriver: navigator.webdriver === true,
    pathname: location.pathname,
    seen: readFlag(ANDROID_TEST_INVITE_SEEN_KEY),
    forced: readFlag(ANDROID_TEST_INVITE_FORCE_KEY),
  };
}

function link(href: string, text: string, className?: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = text;
  if (className) a.className = className;
  return a;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// True when a dialog other than the invitation is on screen.
function otherOverlayOpen(own: Element | null): boolean {
  return Array.from(document.querySelectorAll('[role="dialog"], .confirm-overlay')).some(
    (o) =>
      !own?.contains(o) &&
      o.getClientRects().length > 0 &&
      getComputedStyle(o).visibility !== "hidden",
  );
}

export function showAndroidTestInvite(): void {
  if (document.getElementById("android-test-invite")) return;
  markSeen();
  const previousFocus = document.activeElement as HTMLElement | null;

  const overlay = el("div", undefined, "confirm-overlay");
  overlay.id = "android-test-invite";
  const dialog = el("div", undefined, "confirm-dialog android-test-invite");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "android-test-invite-title");

  const title = el("h2", "Help test Cafelytic for Android");
  title.id = "android-test-invite-title";
  dialog.appendChild(title);
  dialog.appendChild(
    el(
      "p",
      "The Android app is in early testing on Google Play, and we are looking for testers. It's free and takes about a minute to join.",
    ),
  );

  const steps = el("ol", undefined, "android-test-invite__steps");
  const one = el("li");
  one.appendChild(link(ANDROID_TEST_GROUP_URL, "Join the testers group"));
  one.appendChild(
    document.createTextNode(" with the Google account you use on your Android phone."),
  );
  const two = el("li");
  two.appendChild(link(ANDROID_TEST_OPT_IN_URL, "Become a tester on Google Play"));
  two.appendChild(document.createTextNode(", then install the app from there."));
  steps.appendChild(one);
  steps.appendChild(two);
  dialog.appendChild(steps);
  dialog.appendChild(
    el(
      "p",
      "You can open this again from the link at the bottom of any page.",
      "android-test-invite__note",
    ),
  );

  const actions = el("div", undefined, "confirm-actions");
  const closeBtn = el("button", "Close", "preset-btn");
  closeBtn.type = "button";
  actions.appendChild(closeBtn);
  dialog.appendChild(actions);
  overlay.appendChild(dialog);

  function close(): void {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    previousFocus?.focus?.();
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") return close();
    // Another dialog opened on top (the first-sign-in merge prompt can arrive
    // late): Tab belongs to that one.
    if (e.key !== "Tab" || otherOverlayOpen(overlay)) return;
    // Keep Tab inside the dialog.
    const stops = Array.from(dialog.querySelectorAll<HTMLElement>("a[href], button"));
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    if (!dialog.contains(at)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && at === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  }
  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);

  document.body.appendChild(overlay);
  closeBtn.focus();
}

function injectFooterLink(): void {
  const footer = document.querySelector("footer");
  if (!footer || footer.querySelector(".android-test-link")) return;
  const p = el("p", undefined, "android-test-link");
  const btn = el("button", "Help test the Android app", "android-test-link__btn");
  btn.type = "button";
  btn.addEventListener("click", showAndroidTestInvite);
  p.appendChild(btn);
  footer.appendChild(p);
}

function init(): void {
  const env = readEnv();
  if (!canJoinAndroidTest(env)) return;
  injectFooterLink();
  if (!shouldAutoShowInvite(env)) return;
  setTimeout(() => {
    // Another dialog (sign-in, the first-sign-in merge prompt) has the screen:
    // leave the invitation for the next page.
    // Opened from the footer link in the meantime: do not show it twice. And
    // without a saved flag it would come back on every page, so skip it; the
    // footer link still opens it.
    if (otherOverlayOpen(null) || !shouldAutoShowInvite(readEnv()) || !markSeen()) return;
    showAndroidTestInvite();
  }, SHOW_DELAY_MS);
}

// Registered after ui-shared's own DOMContentLoaded handler (import order in
// legacy-globals.ts), so the footer link lands below the app badge.
document.addEventListener("DOMContentLoaded", init);
