// The website's one-time invitation to join the Android closed test on Google
// Play. Pure rules here; the dialog is src/components/android-test-invite.ts.
//
// Temporary: remove both files (and the footer link) once the app is public on
// Google Play, when the Play badge in ui-shared.ts takes over.

// The Google Group whose members Play Console lists as testers. Joining it is
// step one; nothing is shown while this is empty.
export const ANDROID_TEST_GROUP_URL: string =
  "https://groups.google.com/g/cafelytic-android-testers";
// Google Play's own opt-in page for the test; it only works for group members.
export const ANDROID_TEST_OPT_IN_URL = "https://play.google.com/apps/testing/com.cafelytic.app";

// Per-device, never synced and never cleared (category D in storage-keys.ts).
export const ANDROID_TEST_INVITE_SEEN_KEY = "cafelytic_android_test_invite";
// Set to "1" to show the invitation to an automated browser (the e2e suite).
export const ANDROID_TEST_INVITE_FORCE_KEY = "cafelytic_android_test_invite_force";

export interface InviteEnv {
  groupUrl: string;
  native: boolean;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  webdriver: boolean;
  pathname: string;
  seen: boolean;
  forced: boolean;
}

// Android and desktop visitors can join; iPhone and iPad visitors cannot.
export function canJoinAndroidTest(env: InviteEnv): boolean {
  if (!env.groupUrl || env.native) return false;
  const iPadOSDesktop = env.platform === "MacIntel" && env.maxTouchPoints > 1;
  return !(/iPad|iPhone|iPod/.test(env.userAgent) || iPadOSDesktop);
}

// Pages where a pop-up would get in the way of what the visitor came to do.
const QUIET_PAGES = /\/(login|reset-password|support)\.html$|\/(privacy|oauth)\//;

export function shouldAutoShowInvite(env: InviteEnv): boolean {
  if (!canJoinAndroidTest(env) || env.seen) return false;
  if (env.webdriver && !env.forced) return false;
  return !QUIET_PAGES.test(env.pathname);
}
