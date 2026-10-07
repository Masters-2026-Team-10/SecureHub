import { useEffect, useState } from "react";

const STORAGE_KEY = "project";
export function useProject(defaultProjectId: string) {
  const [projectId, setProjectId] = useState(
    () => localStorage.getItem(STORAGE_KEY) || defaultProjectId,
  );
  useEffect(() => localStorage.setItem(STORAGE_KEY, projectId), [projectId]);
  return [projectId, setProjectId] as const;
}
