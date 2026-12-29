import { useEffect, useState } from "react";
import { api } from "./transport";

export { api, apiUrl, sessionKey, workspaceKey } from "./transport";

export function useResource(path, load = api) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    load(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ path, version, data });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ path, version, error: error.message });
      },
    );
    return () => controller.abort();
  }, [path, version, load]);

  const current = result?.path === path && result.version === version ? result : null;
  return { ...current, previousData: result?.data, loading: Boolean(path) && !current, reload: () => setVersion((value) => value + 1) };
}
