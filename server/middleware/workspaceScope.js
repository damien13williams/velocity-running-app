const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const { validId } = require("../services/trainingPlan");
const { pilotEnabled } = require("../config/pilot");

module.exports = async function workspaceScope(req, res, next) {
  const id = req.headers["x-workspace-id"];
  if (id === undefined) return next();
  if (!validId(id)) return res.status(400).json({ message: "Invalid workspace ID." });
  const user = req.user;
  const workspace = await Workspace.findById(id).lean();
  const memberships = workspace && (await Membership.find({
    workspace: id, user: user._id, active: true,
  }).lean()).filter((m) => {
    if (user.role === "athlete") return m.role === "athlete" && m.team;
    if (user.role !== "coach") return false;
    if (m.role === "owner") return !m.team && workspace.owner.equals(user._id);
    return m.team && ["coach", "assistant"].includes(m.role);
  });
  if (!memberships?.length) return pilotEnabled() ? res.status(404).json({ message: "Workspace not found." }) : res.status(403).json({ message: "Workspace access denied." });
  // Request-local policy metadata must never serialize with the public profile.
  Object.defineProperties(user, {
    workspaceId: { value: workspace._id, configurable: true },
    memberships: { value: memberships, configurable: true },
  });
  req.workspace = workspace;
  return next();
};
