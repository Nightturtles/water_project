// Closing whatever is open on top of the page (a dialog, an editor, the More
// sheet), for Android's Back button.

// Every overlay is a role="dialog" element or uses the shared .confirm-overlay.
const OVERLAYS = '[role="dialog"], .confirm-overlay';

function isShown(el: Element): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

// Returns false when nothing is open. Each overlay already closes on Escape and
// decides for itself when it must not (a save in flight) and which of two
// stacked overlays goes first, so this presses Escape rather than closing
// anything directly. True means Back was used up, even if the overlay refused.
export function closeTopOverlay(): boolean {
  if (!Array.from(document.querySelectorAll(OVERLAYS)).some(isShown)) return false;
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}
