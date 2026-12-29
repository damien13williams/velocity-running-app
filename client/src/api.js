import { scopeHeaders } from "./workspaceScope";
import { useEffect, useState } from "react";

export const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:5009/api";

export async function api(path, { method = "GET", body, signal } = {}) {
  const token = sessionStorage.getItem("token");
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    signal,
    headers: {
      ...(token && scopeHeaders(path, sessionStorage.getItem("workspaceId"))),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401 && token && sessionStorage.getItem("token") === token) {
    sessionStorage.removeItem("workspaceId");
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("user");
    window.dispatchEvent(new Event("velocity:signout"));
  }
  if (!response.ok || data === null) {
    throw Object.assign(new Error(data?.message || "Could not load data from Velocity. Please try again."), { data, status: response.status });
  }
  return data;
}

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
