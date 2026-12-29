import test from "node:test";
import assert from "node:assert/strict";
import { selectedWorkspace, scopeHeaders, readOnlyTeam } from "../src/workspaceScope.js";

test("a revoked selection never falls back to the only remaining workspace", () => {
  const a = { _id: "a" };
  const b = { _id: "b" };
  assert.equal(selectedWorkspace([a], "b"), null);
  assert.equal(selectedWorkspace([a], null), a);
  assert.equal(selectedWorkspace([a, b], null), null);
  assert.equal(selectedWorkspace([a, b], "b"), b);
});

test("workspace selection scopes team and owner requests but never invitation acceptance", () => {
  for (const path of ["/users/workspaces", "/users/me", "/users/invitations/accept", "/users/logout"]) {
    assert.deepEqual(scopeHeaders(path, "a"), {});
  }
  for (const path of ["/teams/my-teams", "/users/invitations", "/users/memberships/b/revoke"]) {
    assert.deepEqual(scopeHeaders(path, "a"), { "X-Workspace-Id": "a" });
    assert.deepEqual(scopeHeaders(path, null), {});
  }
});

test("assistant on one team stays read only even when coaching another", () => {
  assert.equal(readOnlyTeam({ role: "coach" }, { workspaceRole: "assistant" }), true);
  assert.equal(readOnlyTeam({ role: "assistant" }, null), true);
  assert.equal(readOnlyTeam({ role: "coach" }, { workspaceRole: "coach" }), false);
});

test("personal history explicitly omits workspace scope even with a sole active membership", () => {
  assert.equal(selectedWorkspace([{ _id: "a" }], "personal"), null);
  assert.deepEqual(scopeHeaders("/workouts/my", "personal"), {});
});
