import { useEffect, useState } from "react";
import { projectsApi } from "../../api/endpoints/projects";
import { isGithubGitUrl } from "./scanSetup";

/** Wait before asking the API so typing a URL does not spend one request per key. */
export const BRANCH_DETECTION_DELAY_MS = 400;

export type DetectedBranch = { url: string; branch: string };

/**
 * Read the repository's default branch from the backend, which asks GitHub.
 * GitHub is the only authority: guessing `main` fails every clone of a
 * repository that still uses `master`.
 */
export function useDetectedDefaultBranch(
  projectId: string,
  cloneUrl: string,
  enabled: boolean,
): DetectedBranch | null {
  const [detected, setDetected] = useState<DetectedBranch | null>(null);

  useEffect(() => {
    const url = cloneUrl.trim();
    if (!enabled || !isGithubGitUrl(url)) {
      setDetected(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      projectsApi
        .repositoryDefaultBranch(projectId, url, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted)
            setDetected({ url, branch: result.defaultBranch });
        })
        .catch(() => {
          // Unreachable or rate-limited GitHub leaves the branch field manual.
          if (!controller.signal.aborted) setDetected(null);
        });
    }, BRANCH_DETECTION_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [projectId, cloneUrl, enabled]);

  return detected;
}
