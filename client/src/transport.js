import { scopeHeaders } from "./workspaceScope";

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

export const sessionKey = "token";
export const workspaceKey = "workspaceId";
