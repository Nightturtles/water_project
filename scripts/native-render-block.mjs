// Marks every module <script> in the Android app's copy of the pages as
// render-blocking (blocking="render"), so a page is not drawn until its
// scripts have run and filled it in.
//
// Why: the pages are static HTML that the scripts fill in (mineral chips,
// recipes, results). Android's WebView gets the scripts from Capacitor's local
// server, which bypasses the HTTP cache and with it V8's compiled-code cache,
// so the whole bundle is compiled again on every page. On a slow phone that
// takes long enough for the empty page to show first and the content to pop
// in after it. With the scripts render-blocking, the cross-document view
// transition (style.css) keeps the previous page up until the new one is
// complete.
//
// Android only, and only the app's copy: on the website the scripts come over
// the network, and holding the first paint for them would leave a slow
// connection looking at a blank page. iOS runs the scripts fast enough that
// the gap does not show.
//
// Runs as the `capacitor:copy:after` npm hook, which the Capacitor CLI calls
// after every `cap copy` / `cap sync` / `cap run` with the platform in
// CAPACITOR_PLATFORM_NAME. Can also be given a directory to rewrite:
//   node scripts/native-render-block.mjs <dir>

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_SCRIPT = /<script\b(?=[^>]*\btype="module")(?![^>]*\bblocking=)/g;

/** Adds blocking="render" to each module script tag that lacks it. */
export function addRenderBlocking(html) {
  return html.replace(MODULE_SCRIPT, '<script blocking="render"');
}

function htmlFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...htmlFiles(path));
    else if (entry.name.endsWith(".html")) out.push(path);
  }
  return out;
}

/** Rewrites every .html file under `dir`; returns how many changed. */
export function rewriteDir(dir) {
  let changed = 0;
  for (const file of htmlFiles(dir)) {
    const before = readFileSync(file, "utf8");
    const after = addRenderBlocking(before);
    if (after !== before) {
      writeFileSync(file, after);
      changed++;
    }
  }
  return changed;
}

function main() {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  let dir = process.argv[2];
  if (!dir) {
    if (process.env.CAPACITOR_PLATFORM_NAME !== "android") return;
    dir = join(repoRoot, "android", "app", "src", "main", "assets", "public");
  }
  const changed = rewriteDir(resolve(dir));
  if (changed === 0) {
    // A sync that copied pages but marked none would ship the pop-in again
    // without anyone noticing, so fail the sync instead.
    console.error("[native-render-block] no module scripts found under " + dir);
    process.exit(1);
  }
  console.log("[native-render-block] marked module scripts in " + changed + " pages");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
