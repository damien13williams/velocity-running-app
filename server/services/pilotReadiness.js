const mongoose = require("mongoose");
const Team = require("../models/Team");
const WorkoutTemplate = require("../models/WorkoutTemplate");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
require("../models/RateLimitBucket");
require("../models/PilotBootstrap");
const mail = require("./mail");

// Dependency boundary for the readiness policy. The production wrapper below
// always uses real model, database and delivery checks.
async function checkReadiness({ connected, mailAvailable, probe, initialize, legacy }) {
  if (!connected || !mailAvailable) return false;
  try {
    const hello = await probe();
    if (!hello.setName || !hello.isWritablePrimary || hello.logicalSessionTimeoutMinutes == null) return false;
    await initialize();
    const [legacyTeam, legacyTemplate] = await legacy();
    return !legacyTeam && !legacyTemplate;
  } catch {
    return false;
  }
}

// A partially applied migration can leave a non-null workspace ID without
// its destination or owner grant. A simple null check misses that state.
async function incompleteScope(Model) {
  const broken = await Model.aggregate([
    { $project: { workspace: 1 } },
    { $lookup: { from: Workspace.collection.name, localField: "workspace", foreignField: "_id", as: "destination" } },
    { $lookup: {
      from: Membership.collection.name,
      let: { scope: "$workspace", owner: { $first: "$destination.owner" } },
      pipeline: [
        { $match: { active: true, role: "owner", team: null, $expr: { $and: [
          { $eq: ["$workspace", "$$scope"] }, { $eq: ["$user", "$$owner"] },
        ] } } },
        { $limit: 1 },
      ],
      as: "grant",
    } },
    { $match: { $or: [
      { $expr: { $ne: [{ $type: "$workspace" }, "objectId"] } },
      { "destination.0": { $exists: false } }, { "grant.0": { $exists: false } },
    ] } },
    { $limit: 1 },
    { $project: { _id: 1 } },
  ]).option({ maxTimeMS: 2500 });
  return broken.length > 0;
}

async function readyForPilot() {
  return checkReadiness({
    connected: mongoose.connection.readyState === 1,
    mailAvailable: mail.available(),
    probe: () => mongoose.connection.db.admin().command({ hello: 1 }, { timeoutMS: 2500 }),
    initialize: () => Promise.all(mongoose.modelNames().map(name => mongoose.model(name).init())),
    legacy: () => Promise.all([
      incompleteScope(Team),
      incompleteScope(WorkoutTemplate),
    ]),
  });
}
module.exports = { readyForPilot, checkReadiness };
