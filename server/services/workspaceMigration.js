// Offline only. Caller supplies an already-connected, backed-up replica set with writes paused.
// Never infer an existing workspace or grant access to ambiguous records.
const mongoose = require("mongoose");
const { createHash } = require("node:crypto");
const Workspace = require("../models/Workspace");
const Membership = require("../models/Membership");
const Team = require("../models/Team");
const Template = require("../models/WorkoutTemplate");
const User = require("../models/User");
const Invitation = require("../models/Invitation");

const Receipt = mongoose.model("WorkspaceMigration", new mongoose.Schema({
  workspaces: [mongoose.Schema.Types.ObjectId],
  explicitNullTeams: [mongoose.Schema.Types.ObjectId],
  explicitNullTemplates: [mongoose.Schema.Types.ObjectId],
  fingerprint: String,
}, { timestamps: true }));

async function fingerprint(workspaces, session) {
  const hash = createHash("sha256");
  for (const Model of [Workspace, Membership, Team, Template, Invitation]) {
    const key = Model === Workspace ? "_id" : "workspace";
    const rows = await Model.collection.find({ [key]: { $in: workspaces } }, { session }).sort({ _id: 1 }).toArray();
    hash.update(JSON.stringify(rows));
  }
  return hash.digest("hex");
}

async function migrate({ apply = false } = {}) {
  return mongoose.connection.transaction(async (session) => {
    const teams = await Team.find({ workspace: null }).session(session).lean();
    const templates = await Template.find({ workspace: null }).session(session).lean();
    const problems = [];
    // Inspect stored BSON before querying by ID. Casting strings can mask
    // malformed ownership and cause updateMany to silently match zero rows.
    const isId = value => value instanceof mongoose.Types.ObjectId;
    const ids = values => Array.isArray(values) && values.every(isId);
    const ownerIds = [...teams.map(t => t.coach), ...templates.map(t => t.owner)];
    const owners = new Set(ownerIds.filter(isId).map(String));
    if (!ownerIds.every(isId)) problems.push("Missing or invalid coach");
    const validRosters = teams.filter(t => ids(t.athletes) && (t.trainingGroups === undefined ||
      (Array.isArray(t.trainingGroups) && t.trainingGroups.every(g => ids(g?.athletes)))));
    if (validRosters.length !== teams.length) problems.push("Ambiguous roster");
    const athletes = new Set(validRosters.flatMap((t) => t.athletes.map(String)));
    const count = (Model, query) => Model.countDocuments(query).session(session);
    if (await count(User, { _id: { $in: [...owners] }, role: "coach" }) !== owners.size) problems.push("Missing or invalid coach");
    if (await count(User, { _id: { $in: [...athletes] }, role: "athlete" }) !== athletes.size) problems.push("Missing or invalid athlete");
    if (await count(Workspace, { owner: { $in: [...owners] } })) problems.push("Existing workspace ownership");
    if (await count(Membership, { team: { $in: teams.map((t) => t._id) } })) problems.push("Existing team membership");
    for (const team of validRosters) {
      const roster = new Set(team.athletes.map(String));
      const groups = (team.trainingGroups || []).flatMap((g) => g.athletes.map(String));
      if (roster.size !== team.athletes.length || groups.length !== new Set(groups).size ||
          groups.some((id) => !roster.has(id))) problems.push("Ambiguous roster");
    }
    const report = { teams: teams.length, templates: templates.length, workspaces: owners.size, problems };
    if (apply !== true) return report;
    if (problems.length) throw new Error("Resolve ambiguous legacy data before migration.");
    if (!owners.size) return report;
    const workspaces = [];
    for (const owner of owners) {
      const [workspace] = await Workspace.create([{ owner, name: "Training workspace" }], { session });
      workspaces.push(workspace._id);
      const grants = [{ user: owner, role: "owner", workspace: workspace._id }];
      for (const team of teams.filter((t) => String(t.coach) === owner)) {
        for (const user of team.athletes) grants.push({ user, role: "athlete", team: team._id, workspace: workspace._id });
      }
      await Membership.insertMany(grants, { session });
      await Team.updateMany({ workspace: null, coach: owner }, { $set: { workspace: workspace._id } }, { session, timestamps: false });
      await Template.updateMany({ workspace: null, owner }, { $set: { workspace: workspace._id } }, { session, timestamps: false });
    }
    const nulls = (rows) => rows.filter((r) => r.workspace === null).map((r) => r._id);
    const [receipt] = await Receipt.create([{
      workspaces, explicitNullTeams: nulls(teams), explicitNullTemplates: nulls(templates),
      fingerprint: await fingerprint(workspaces, session),
    }], { session });
    return { ...report, manifest: receipt.id };
  });
}

async function rollback(manifest, { apply = false } = {}) {
  return mongoose.connection.transaction(async (session) => {
    const receipt = await Receipt.findById(manifest).session(session);
    if (!receipt) throw new Error("Unknown migration receipt.");
    const { workspaces, explicitNullTeams, explicitNullTemplates } = receipt;
    if (await fingerprint(workspaces, session) !== receipt.fingerprint) {
      throw new Error("Workspace data changed. Reconcile changes before rollback.");
    }
    if (apply === true) {
      const scope = { workspace: { $in: workspaces } };
      for (const [Model, nulls] of [[Team, explicitNullTeams], [Template, explicitNullTemplates]]) {
        await Model.updateMany(scope, { $unset: { workspace: 1 } }, { session, timestamps: false });
        await Model.updateMany({ _id: { $in: nulls } }, { $set: { workspace: null } }, { session, timestamps: false });
      }
      await Membership.deleteMany(scope, { session });
      await Workspace.deleteMany({ _id: { $in: workspaces } }, { session });
      await receipt.deleteOne({ session });
    }
    return { workspaces: workspaces.length };
  });
}

module.exports = { migrate, rollback };
