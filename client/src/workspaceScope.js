export function selectedWorkspace(spaces, selected) {
  if (selected) return spaces.find(space => space._id === selected) || null;
  return spaces.length === 1 ? spaces[0] : null;
}

export function scopeHeaders(path, workspaceId) {
  const accountOnly = ["/users/workspaces", "/users/invitations/accept", "/users/logout", "/users/me"];
  return workspaceId && workspaceId !== "personal" && !accountOnly.includes(path) ? { "X-Workspace-Id": workspaceId } : {};
}

export function readOnlyTeam(workspace, team) {
  return workspace?.role === "assistant" || team?.workspaceRole === "assistant";
}
