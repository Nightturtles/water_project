// Login modal — shared across all pages that load ui-shared.
//
// Anonymous users hitting a gated "Save" affordance see this modal instead
// of being redirected to login.html.  On successful sign-in, the modal
// closes and sync.ts's onAuthStateChange SIGNED_IN handler takes over
// (pulls cloud data, dispatches cw:data-refreshed) so the page can
// re-render with the user's account state.  We do not auto-replay the
// click the user made before signing in — that keeps the interaction
// predictable: log in, see your stuff, then click again.
//
// The form HTML duplicates login.html for now.  Refactor into a shared
// component later (track as a follow-up; not load-bearing).
//
// Phase A PR (e): converted from login-modal.js. Loaded via legacy-globals.ts
// (the bridge module imports this file as a side-effect). The original IIFE
// wrapper is dropped — ES module scope already isolates internals.

import { authErrorMessage, isAuthConnectionError } from "../lib/auth-errors";
import { lockBodyScroll, unlockBodyScroll } from "./ui-shared";

const REASON_HEADINGS: Record<string, string> = {
  save: "Sign in to save",
  "save-recipe": "Sign in to save this recipe",
  "save-profile": "Sign in to save this profile",
  "save-stock": "Sign in to create a concentrate",
  "edit-source-water": "Sign in to edit your starting water",
  "edit-profiles": "Sign in to edit your profiles",
  "estimate-water": "Sign in to estimate your water",
  publish: "Sign in to publish",
  bookmark: "Sign in to bookmark",
  default: "Sign in to Cafelytic",
};

let modalEl: HTMLElement | null = null;
let formMode: "signin" | "signup" | "forgot" = "signin";

function ensureModal(): HTMLElement {
  if (modalEl && document.body.contains(modalEl)) return modalEl;

  modalEl = document.createElement("div");
  modalEl.className = "login-modal-overlay";
  modalEl.setAttribute("role", "dialog");
  modalEl.setAttribute("aria-modal", "true");
  modalEl.setAttribute("aria-labelledby", "login-modal-heading");
  modalEl.style.display = "none";
  modalEl.innerHTML = [
    '<div class="login-modal-card">',
    '  <button type="button" class="login-modal-close" aria-label="Close">&times;</button>',
    '  <h2 id="login-modal-heading" class="login-modal-heading">Sign in to Cafelytic</h2>',
    '  <div class="login-mode-toggle" role="group" aria-label="Authentication mode">',
    '    <button type="button" class="login-mode-btn active" data-mode="signin" aria-pressed="true">Sign in</button>',
    '    <button type="button" class="login-mode-btn" data-mode="signup" aria-pressed="false">Create account</button>',
    "  </div>",
    '  <form class="login-form" novalidate>',
    '    <div class="input-group">',
    '      <label for="login-modal-email">Email</label>',
    '      <input type="email" id="login-modal-email" autocomplete="email" placeholder="you@example.com" required>',
    "    </div>",
    '    <div class="input-group login-modal-password-group">',
    '      <label for="login-modal-password">Password</label>',
    '      <input type="password" id="login-modal-password" autocomplete="current-password" placeholder="Password" required>',
    "    </div>",
    '    <div class="login-error" role="alert" aria-live="polite"></div>',
    '    <div class="login-success" role="status" aria-live="polite" style="display:none;"></div>',
    '    <button type="submit" class="login-submit-btn">Sign in</button>',
    '    <button type="button" class="login-text-link login-modal-forgot"',
    '            style="background:none;border:none;color:var(--blue-600);cursor:pointer;font-size:0.85rem;margin-top:0.5rem;padding:0;">',
    "      Forgot password?",
    "    </button>",
    '    <button type="button" class="login-text-link login-modal-back" style="display:none;background:none;border:none;color:var(--blue-600);cursor:pointer;font-size:0.85rem;margin-top:0.5rem;padding:0;">',
    "      Back to sign in",
    "    </button>",
    "  </form>",
    '  <div class="login-divider login-modal-divider">or</div>',
    '  <button type="button" class="login-google-btn login-modal-google">',
    '    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">',
    '      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4"/>',
    '      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/>',
    '      <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>',
    '      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335"/>',
    "    </svg>",
    "    Continue with Google",
    "  </button>",
    '  <button type="button" class="login-apple-btn login-modal-apple">',
    '    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">',
    '      <path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>',
    "    </svg>",
    "    Continue with Apple",
    "  </button>",
    "</div>",
  ].join("\n");

  document.body.appendChild(modalEl);

  bindModalHandlers(modalEl);
  return modalEl;
}

function $(root: HTMLElement, selector: string): HTMLElement | null {
  return root.querySelector(selector);
}

function bindModalHandlers(root: HTMLElement): void {
  const headingEl = $(root, "#login-modal-heading") as HTMLElement;
  const modeBtns = root.querySelectorAll(".login-mode-btn") as NodeListOf<HTMLButtonElement>;
  const form = $(root, ".login-form") as HTMLFormElement;
  const emailInput = $(root, "#login-modal-email") as HTMLInputElement;
  const passwordInput = $(root, "#login-modal-password") as HTMLInputElement;
  const passwordGroup = $(root, ".login-modal-password-group") as HTMLElement;
  const errorEl = $(root, ".login-error") as HTMLElement;
  const successEl = $(root, ".login-success") as HTMLElement;
  const submitBtn = $(root, ".login-submit-btn") as HTMLButtonElement;
  const forgotBtn = $(root, ".login-modal-forgot") as HTMLButtonElement;
  const backBtn = $(root, ".login-modal-back") as HTMLButtonElement;
  const modeToggle = $(root, ".login-mode-toggle") as HTMLElement;
  const divider = $(root, ".login-modal-divider") as HTMLElement;
  const googleBtn = $(root, ".login-modal-google") as HTMLButtonElement;
  const appleBtn = $(root, ".login-modal-apple") as HTMLButtonElement;
  const closeBtn = $(root, ".login-modal-close") as HTMLButtonElement;

  function clearMessages() {
    errorEl.textContent = "";
    successEl.style.display = "none";
    successEl.textContent = "";
  }
  function showError(msg: string) {
    errorEl.textContent = msg;
    successEl.style.display = "none";
  }
  function showSuccess(msg: string) {
    successEl.textContent = msg;
    successEl.style.display = "";
    errorEl.textContent = "";
  }
  function setMode(newMode: "signin" | "signup" | "forgot") {
    formMode = newMode;
    const isForgot = newMode === "forgot";
    const isSignin = newMode === "signin";
    if (isForgot) {
      passwordGroup.style.display = "none";
      modeToggle.style.display = "none";
      divider.style.display = "none";
      googleBtn.style.display = "none";
      appleBtn.style.display = "none";
      forgotBtn.style.display = "none";
      backBtn.style.display = "";
      submitBtn.textContent = "Send reset link";
      passwordInput.value = "";
    } else {
      passwordGroup.style.display = "";
      modeToggle.style.display = "";
      divider.style.display = "";
      googleBtn.style.display = "";
      appleBtn.style.display = "";
      forgotBtn.style.display = "";
      backBtn.style.display = "none";
      modeBtns.forEach(function (btn) {
        const active = btn.getAttribute("data-mode") === newMode;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      submitBtn.textContent = isSignin ? "Sign in" : "Create account";
      passwordInput.autocomplete = isSignin ? "current-password" : "new-password";
    }
    clearMessages();
  }

  modeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setMode(btn.getAttribute("data-mode") as "signin" | "signup");
    });
  });
  forgotBtn.addEventListener("click", function () {
    setMode("forgot");
  });
  backBtn.addEventListener("click", function () {
    setMode("signin");
  });

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    const email = (emailInput.value || "").trim();
    const password = passwordInput.value || "";
    if (!email || (formMode !== "forgot" && !password)) {
      showError(
        formMode === "forgot"
          ? "Please enter your email."
          : "Please enter your email and password.",
      );
      return;
    }
    submitBtn.disabled = true;
    clearMessages();
    try {
      if (formMode === "signin") {
        const signinRes = await (window as any).signInWithEmail(email, password);
        if (signinRes && signinRes.error) {
          showError(authErrorMessage(signinRes.error));
          return;
        }
        // sync.ts's onAuthStateChange SIGNED_IN handler takes it from here
        // (pulls cloud data, dispatches cw:data-refreshed).  Close immediately.
        closeModal();
      } else if (formMode === "signup") {
        const signupRes = await (window as any).signUpWithEmail(email, password);
        if (signupRes && signupRes.error) {
          showError(authErrorMessage(signupRes.error));
          return;
        }
        setMode("signin");
        showSuccess("Check your email to confirm your account, then sign in.");
      } else {
        // Match login.html: a refusal from the server is logged but still
        // shows the generic success message, so it cannot be used to find out
        // which email addresses have accounts. A request that never got there
        // says nothing about the address, so that one is shown.
        const resetRes = await (window as any).resetPasswordForEmail(email);
        if (resetRes && resetRes.error) {
          if (isAuthConnectionError(resetRes.error)) {
            showError(authErrorMessage(resetRes.error));
            return;
          }
          console.warn("reset request error (suppressed from UI):", resetRes.error);
        }
        showSuccess("If an account exists for that email, we've sent a reset link.");
      }
    } catch (err) {
      showError(authErrorMessage(err));
    } finally {
      submitBtn.disabled = false;
    }
  });

  googleBtn.addEventListener("click", async function () {
    googleBtn.disabled = true;
    clearMessages();
    try {
      const res = await (window as any).signInWithGoogle();
      if (res && res.error) {
        showError(authErrorMessage(res.error));
        googleBtn.disabled = false;
      }
      // Otherwise OAuth redirect takes over.
    } catch (err) {
      showError(authErrorMessage(err));
      googleBtn.disabled = false;
    }
  });

  appleBtn.addEventListener("click", async function () {
    appleBtn.disabled = true;
    clearMessages();
    try {
      const res = await (window as any).signInWithApple();
      if (res && res.error) {
        showError(authErrorMessage(res.error));
        appleBtn.disabled = false;
      }
      // Otherwise OAuth redirect takes over.
    } catch (err) {
      showError(authErrorMessage(err));
      appleBtn.disabled = false;
    }
  });

  closeBtn.addEventListener("click", closeModal);
  root.addEventListener("click", function (e) {
    if (e.target === root) closeModal();
  });
  // This modal opens on top of the editors (from a locked Save), so it takes
  // Escape before their handlers do, as showConfirm does. Otherwise the editor
  // under it would close too, and lose what was typed.
  window.addEventListener(
    "keydown",
    function (e) {
      if (e.key !== "Escape" || root.style.display === "none") return;
      e.stopImmediatePropagation();
      closeModal();
    },
    true,
  );

  // Expose a helper so openLoginModal can update the heading per "reason".
  (root as any)._setHeading = function (reason?: string) {
    headingEl.textContent = REASON_HEADINGS[reason || "default"] || REASON_HEADINGS["default"]!;
  };
  (root as any)._reset = function () {
    clearMessages();
    setMode("signin");
    emailInput.value = "";
    passwordInput.value = "";
  };
}

function openModal(opts?: { reason?: string }): void {
  opts = opts || {};
  const root = ensureModal();
  if ((root as any)._setHeading) (root as any)._setHeading(opts.reason);
  if ((root as any)._reset) (root as any)._reset();
  root.style.display = "flex";
  lockBodyScroll("login");
  const emailInput = $(root, "#login-modal-email") as HTMLInputElement | null;
  if (emailInput) {
    setTimeout(function () {
      emailInput.focus();
    }, 50);
  }
}

function closeModal(): void {
  if (!modalEl) return;
  modalEl.style.display = "none";
  unlockBodyScroll("login");
}

window.openLoginModal = openModal;
window.closeLoginModal = closeModal;

// Auto-close after successful sign-in from any path (login.html redirect,
// OAuth, the modal's own submit handler).  No-op if the modal isn't open.
document.addEventListener("cw:auth-changed", function (e: Event) {
  const ev = (e as CustomEvent).detail && (e as CustomEvent).detail.event;
  if (ev === "SIGNED_IN") closeModal();
});
