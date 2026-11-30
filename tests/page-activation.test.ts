import { describe, it, expect } from "vitest";
import { whenPageActivated } from "../src/lib/page-activation";

function fakeDoc(prerendering: boolean | undefined) {
  const listeners: Array<() => void> = [];
  const doc = {
    prerendering,
    addEventListener(type: string, fn: () => void) {
      if (type === "prerenderingchange") listeners.push(fn);
    },
  };
  return { doc: doc as unknown as Document, activate: () => listeners.forEach((fn) => fn()) };
}

describe("whenPageActivated", () => {
  it("resolves at once on an ordinary load, and where the browser has no prerendering", async () => {
    await whenPageActivated(fakeDoc(false).doc);
    await whenPageActivated(fakeDoc(undefined).doc);
  });

  it("waits for the page to be shown when it was loaded ahead of time", async () => {
    const { doc, activate } = fakeDoc(true);
    let done = false;
    const p = whenPageActivated(doc).then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    activate();
    await p;
    expect(done).toBe(true);
  });
});
