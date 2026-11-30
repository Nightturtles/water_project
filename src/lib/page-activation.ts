// The Android app loads the next tab ahead of time, while the finger is still
// on the tab (the speculation rules in ui-shared.ts, switched on for the
// WebView in MainActivity.java). A page loaded that way runs its scripts before
// anyone can see it, and is thrown away if the finger slides off. Work that
// should only happen for a page the user really opened (syncing the account,
// counting a screen view) waits here until the page is shown.

// True while a page loaded ahead of time has not been shown yet.
export function pageIsWaitingToBeShown(doc: Document = document): boolean {
  return (doc as Document & { prerendering?: boolean }).prerendering === true;
}

// Resolves at once on an ordinary page load, and on the page being shown when
// the page was loaded ahead of time.
export function whenPageActivated(doc: Document = document): Promise<void> {
  if (!pageIsWaitingToBeShown(doc)) return Promise.resolve();
  return new Promise(function (resolve) {
    doc.addEventListener("prerenderingchange", () => resolve(), { once: true });
  });
}
