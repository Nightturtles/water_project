// The fetch every Supabase request goes through (supabase-client.ts,
// `global.fetch`). It must keep requests off the browser's HTTP cache: after a
// Back navigation Chromium answers reads from that cache until the page has
// loaded, and Supabase sends no cache headers to stop it, so a sync read could
// be an old copy of the row.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ClientFetch = (url: string, opts?: RequestInit) => Promise<unknown>;

const captured = vi.hoisted(() => ({ fetch: null as unknown }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, options: { global: { fetch: unknown } }) => {
    captured.fetch = options.global.fetch;
    return {
      auth: {
        getSession: () => Promise.resolve({ data: { session: null } }),
        onAuthStateChange: () => {},
      },
    };
  },
}));

import "../src/lib/supabase-client";

const doc = document as unknown as { visibilityState?: string };
const realFetch = globalThis.fetch;
let sent: { url: string; opts: RequestInit | undefined }[] = [];

function clientFetch(url: string, opts?: RequestInit): Promise<unknown> {
  return (captured.fetch as ClientFetch)(url, opts);
}

beforeEach(() => {
  sent = [];
  globalThis.fetch = ((url: string, opts?: RequestInit) => {
    sent.push({ url, opts });
    return Promise.resolve({ ok: true });
  }) as unknown as typeof fetch;
  doc.visibilityState = "visible";
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete doc.visibilityState;
});

describe("the Supabase client's fetch", () => {
  it("sends every request with cache no-store", async () => {
    await clientFetch("https://example.test/rest/v1/user_settings", { method: "GET" });
    await clientFetch("https://example.test/rest/v1/user_settings");
    expect(sent.map((s) => s.opts?.cache)).toEqual(["no-store", "no-store"]);
  });

  it("keeps the caller's own options and does not change the object passed in", async () => {
    const headers = { apikey: "k" };
    const opts: RequestInit = { method: "PATCH", headers, body: "{}" };
    await clientFetch("https://example.test/rest/v1/user_settings", opts);
    expect(sent[0]?.opts).toMatchObject({
      method: "PATCH",
      headers,
      body: "{}",
      cache: "no-store",
    });
    expect(opts).toEqual({ method: "PATCH", headers, body: "{}" });
  });

  it("adds keepalive only while the page is hidden, and still sends no-store", async () => {
    await clientFetch("https://example.test/rest/v1/user_settings", { method: "PATCH" });
    doc.visibilityState = "hidden";
    await clientFetch("https://example.test/rest/v1/user_settings", { method: "PATCH" });
    expect(sent[0]?.opts?.keepalive).toBeUndefined();
    expect(sent[1]?.opts).toMatchObject({ keepalive: true, cache: "no-store" });
  });
});
