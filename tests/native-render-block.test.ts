import { describe, it, expect } from "vitest";
import { addRenderBlocking } from "../scripts/native-render-block.mjs";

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
