import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageErrorBoundary } from "../../src/components/PageErrorBoundary";
import { importWithReload, isChunkLoadError } from "../../src/lib/lazyPage";

const chunkError = new TypeError(
  "Failed to fetch dynamically imported module: /assets/SettingsPage-old.js",
);

beforeEach(() => sessionStorage.clear());

describe("isChunkLoadError", () => {
  it("recognises missing-chunk errors from each browser", () => {
    expect(isChunkLoadError(chunkError)).toBe(true);
    expect(
      isChunkLoadError(new TypeError("Importing a module script failed.")),
    ).toBe(true);
    expect(
      isChunkLoadError(
        new TypeError("error loading dynamically imported module"),
      ),
    ).toBe(true);
  });

  it("ignores ordinary errors", () => {
    expect(isChunkLoadError(new Error("Network timeout"))).toBe(false);
    expect(isChunkLoadError("not an error")).toBe(false);
  });
});

describe("importWithReload", () => {
  it("returns the module when the chunk loads", async () => {
    const reload = vi.fn();
    await expect(importWithReload(async () => "page", reload)).resolves.toBe(
      "page",
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once when a chunk from an old deploy is missing", async () => {
    const reload = vi.fn();
    const pending = importWithReload(() => Promise.reject(chunkError), reload);
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).toHaveBeenCalledTimes(1);
    // The import stays pending so Suspense keeps the loading state until the reload.
    const settled = await Promise.race([
      pending.then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("pending"), 20)),
    ]);
    expect(settled).toBe("pending");
  });

  it("does not loop: a second failure right after a reload is surfaced", async () => {
    const reload = vi.fn();
    sessionStorage.setItem("securehub:chunk-reload-at", String(Date.now()));
    await expect(
      importWithReload(() => Promise.reject(chunkError), reload),
    ).rejects.toBe(chunkError);
    expect(reload).not.toHaveBeenCalled();
  });

  it("rethrows errors that are not missing chunks", async () => {
    const reload = vi.fn();
    const failure = new Error("render bug");
    await expect(
      importWithReload(() => Promise.reject(failure), reload),
    ).rejects.toBe(failure);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("PageErrorBoundary", () => {
  it("keeps the shell usable and offers a reload when a page fails", () => {
    const Broken = () => {
      throw chunkError;
    };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <PageErrorBoundary resetKey="/projects/p1/settings">
        <Broken />
      </PageErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This page could not be loaded",
    );
    expect(
      screen.getByRole("button", { name: "Reload SecureHub" }),
    ).toBeInTheDocument();
  });
});
