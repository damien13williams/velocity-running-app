// Fictional candidates only. Each staff identity simulates one team grant.
const staff = ["coach", "assistant"];
const publicPerson = ({ _id, firstName, lastName, role }) => ({ _id, firstName, lastName, role });
export function prepareRoster(db, next) {
  db.programs.forEach((p, index) => {
    const team = p.teams[0];
    for (const user of p.users) {
      if (staff.includes(user.workspaceRole)) user.staffTeam = team._id;
    }
    for (const [role, name] of [["coach", index ? "Iris Lane" : "Perry Moss"],
      ["coach", index ? "Avery Finn" : "Luca Hart"], ["athlete", index ? "Elia Rae" : "Cora West"]]) {
      const [firstName,lastName] = name.split(" ");
      const _id = next(db);
      p.users.push({ _id, firstName, lastName, workspaceId: p._id, role, inactive: true,
        workspaceRole: role, email: name.toLowerCase().replace(" ", ".") + "@example.invalid" });
      if (role === "athlete") p.profiles[_id] = { goals: [], races: [] };
    }
  });
  return db;
}

export function canManage(user, team) {
  return user.workspaceRole === "owner" ||
    (user.workspaceRole === "coach" && user.staffTeam === team._id && team.coach._id === user._id);
}

export function roster(p, team, user, method, body, fail) {
  if (!canManage(user, team)) fail();
  const ownerId = p.users.find(u => u.workspaceRole === "owner")._id;
  const headId = team.coach._id;
  const revision = team.revision ?? 0;
  const included = u => u._id === ownerId || u.staffTeam === team._id ||
    team.athletes.some(a => a._id === u._id);
  if (method === "GET") return {
    ownerId, headId, revision, invitations: [],
    members: p.users.filter(included).map(u => ({ ...publicPerson(u), role: u.workspaceRole, email: u.email })),
    candidates: p.users.filter(u => !included(u) && !u.staffTeam).map(publicPerson),
  };
  if (method !== "POST") fail();
  if (body.revision !== revision) fail("Roster changed. Refresh and try again.", 409);
  const { action, userId, role } = body;
  if (action === "reclaim") {
    if (user._id !== ownerId || headId === ownerId) fail();
    team.coach = user;
    team.revision = revision + 1;
    team.updatedAt = new Date().toISOString();
    return { message: "Simulated head coach restored." };
  }
  const target = p.users.find(u => u._id === userId);
  if (!target || [user._id, ownerId, headId].includes(userId)) fail();
  const athlete = target.role === "athlete";
  if (action === "add") {
    if (included(target) || target.staffTeam || (athlete ? role !== "athlete" : !staff.includes(role))) fail();
    target.inactive = false;
    if (athlete) team.athletes.push(target);
    else {
      target.staffTeam = team._id;
      target.workspaceRole = role;
    }
  } else if (!included(target)) fail();
  else if (action === "remove") {
    team.athletes = team.athletes.filter(a => a._id !== userId);
    for (const g of team.trainingGroups) g.athletes = g.athletes.filter(id => id !== userId);
    delete target.staffTeam;
    target.inactive = !athlete;
  } else if (action === "head" && !athlete && user._id === ownerId) {
    target.workspaceRole = "coach";
    team.coach = target;
  } else if (action === "role" && !athlete && staff.includes(role)) target.workspaceRole = role;
  else fail();
  target.label = p.name + " · " + target.workspaceRole;
  team.revision = revision + 1;
  team.updatedAt = new Date().toISOString();
  return { message: "Simulated roster updated." };
}
