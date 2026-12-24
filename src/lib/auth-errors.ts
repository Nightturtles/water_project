// What a failed sign-in, sign-up or password request tells the user.
//
// A refusal from the server ("Invalid login credentials") already reads well
// and is shown as it is. A request that never got there carries the browser's
// own wording instead ("Failed to fetch (<project>.supabase.co)" on Android,
// "Load failed" on iOS), which means nothing to the person reading it.

import { looksLikeNetworkError } from "./report";

export const AUTH_OFFLINE_MESSAGE =
  "Couldn't reach Cafelytic. Check your connection and try again.";
const AUTH_GENERIC_MESSAGE = "Something went wrong. Please try again.";

// auth-js wraps a dropped request, and a gateway error from the server, in an
// AuthRetryableFetchError.
export function isAuthConnectionError(err: unknown): boolean {
  return (
    (err as { name?: unknown } | null | undefined)?.name === "AuthRetryableFetchError" ||
    looksLikeNetworkError(err)
  );
}

export function authErrorMessage(err: unknown): string {
  if (isAuthConnectionError(err)) return AUTH_OFFLINE_MESSAGE;
  const message = (err as { message?: unknown } | null | undefined)?.message;
  return typeof message === "string" && message ? message : AUTH_GENERIC_MESSAGE;
}

// For the inline scripts on login.html and reset-password.html.
if (typeof window !== "undefined") {
  Object.assign(window, { authErrorMessage, isAuthConnectionError });
}
