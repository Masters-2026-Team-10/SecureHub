import { lazy, type ComponentType } from "react";

const RELOAD_KEY = "securehub:chunk-reload-at";
// One automatic reload per window; a second failure inside it is a real error.
const RELOAD_WINDOW_MS = 30_000;

/** Browsers word a missing dynamic-import chunk differently; match the known forms. */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "ChunkLoadError" ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(
      error.message,
    )
  );
}

/**
 * A tab opened before a deploy still references the previous build's page files,
 * which no longer exist. Reload once to pick up the new index.html; if that
 * already happened recently, rethrow so the error boundary shows the problem.
 */
export async function importWithReload<T>(
  load: () => Promise<T>,
  reload: () => void = () => window.location.reload(),
): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!isChunkLoadError(error)) throw error;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last > RELOAD_WINDOW_MS) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        reload();
        return new Promise<T>(() => undefined); // keep Suspense waiting until the page reloads
      }
    } catch {
      // Storage unavailable: fall through and surface the error instead of risking a loop.
    }
    throw error;
  }
}

/** `React.lazy` for a page component, with stale-deploy recovery. */
export function lazyPage<P extends object>(
  load: () => Promise<ComponentType<P>>,
) {
  return lazy(() =>
    importWithReload(load).then((component) => ({ default: component })),
  );
}
