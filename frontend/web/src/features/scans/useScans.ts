import { scansApi } from "../../api/endpoints/scans";
import { usePolling } from "../../hooks/usePolling";
import type { Scan } from "../../types/domain";

export function useScans(
  projectId: string,
  enabled: boolean,
  active: boolean,
  onUpdate: (scans: Scan[]) => void,
  onError: (error: Error) => void,
) {
  usePolling(
    async (signal) => {
      try {
        const scans = await scansApi.list(projectId, signal);
        if (!signal.aborted) onUpdate(scans);
      } catch (problem) {
        if (!signal.aborted)
          onError(
            problem instanceof Error
              ? problem
              : new Error("Scan refresh failed."),
          );
      }
    },
    active ? 1500 : 5000,
    enabled,
    projectId,
  );
}
