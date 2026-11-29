import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addRenderBlocking, rewriteDir } from "../scripts/native-render-block.mjs";

describe("addRenderBlocking", () => {
  it("marks module scripts and leaves classic and inline scripts alone", () => {
    const html =
      '<script src="theme-init.js"></script>\n' +
      '<script type="module" crossorigin src="./assets/a.js"></script>\n' +
      '<script crossorigin type="module" src="./assets/b.js"></script>\n' +
      "<script>document.title = 'x';</script>";
    expect(addRenderBlocking(html)).toBe(
      '<script src="theme-init.js"></script>\n' +
        '<script blocking="render" type="module" crossorigin src="./assets/a.js"></script>\n' +
        '<script blocking="render" crossorigin type="module" src="./assets/b.js"></script>\n' +
        "<script>document.title = 'x';</script>",
    );
  });

  it("does not mark a script twice", () => {
    const once = addRenderBlocking('<script type="module" src="a.js"></script>');
    expect(addRenderBlocking(once)).toBe(once);
  });
});

describe("rewriteDir", () => {
  it("counts pages already marked by an earlier run, and pages with nothing to mark", () => {
    const dir = mkdtempSync(join(tmpdir(), "render-block-"));
    try {
      writeFileSync(join(dir, "a.html"), '<script type="module" src="a.js"></script>');
      writeFileSync(join(dir, "b.html"), "<script>1;</script>");
      expect(rewriteDir(dir)).toEqual({ changed: 1, marked: 1 });
      expect(rewriteDir(dir)).toEqual({ changed: 0, marked: 1 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
