// What a failed sign-in tells the user (src/lib/auth-errors.ts).
import { describe, expect, test } from "vitest";
import {
  AUTH_OFFLINE_MESSAGE,
  authErrorMessage,
  isAuthConnectionError,
} from "../src/lib/auth-errors";

describe("authErrorMessage", () => {
  test.each([
    ["Android", "Failed to fetch (srlwgayrxzamxlodpsrq.supabase.co)"],
    ["iOS", "Load failed"],
    ["Firefox", "NetworkError when attempting to fetch resource."],
  ])("a request that never got there (%s) names the connection, not the browser", (_, message) => {
    expect(authErrorMessage(new TypeError(message))).toBe(AUTH_OFFLINE_MESSAGE);
    expect(authErrorMessage({ name: "AuthRetryableFetchError", status: 0, message })).toBe(
      AUTH_OFFLINE_MESSAGE,
    );
  });

  test("a refusal from the server is shown as it is", () => {
    const refused = {
      name: "AuthApiError",
      status: 400,
      code: "invalid_credentials",
      message: "Invalid login credentials",
    };
    expect(authErrorMessage(refused)).toBe("Invalid login credentials");
    expect(isAuthConnectionError(refused)).toBe(false);
  });

  test("an error with no message still says something", () => {
    for (const err of [null, undefined, {}, { message: "" }]) {
      expect(authErrorMessage(err)).toBe("Something went wrong. Please try again.");
    }
  });
});
