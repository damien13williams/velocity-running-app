const { before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { MongoMemoryReplSet } = require("mongodb-memory-server-core");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
process.env.NODE_ENV = "test";
const app = require("../app");
const User = require("../models/User");
const Team = require("../models/Team");

let replica, server;
const originalSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replica.getUri("team_access"));
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
});

after(async () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    await mongoose.disconnect();
  } finally {
    await replica?.stop();
  }
});

async function request(user, method, path, expected, body, workspace) {
  const headers = { "content-type": "application/json" };
  if (workspace) headers["x-workspace-id"] = workspace;
  if (user) headers.authorization = "Bearer " + (typeof user === "string" ? user :
    jwt.sign({ userId: user.id, version: user.sessionVersion ?? 0 }, process.env.JWT_SECRET, { expiresIn: "1h" }));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  // Express returns HTML for an unregistered route, including unsupported deletes.
  if (method === "DELETE" && expected === 404) {
    assert.equal(response.status, expected);
    await response.body?.cancel();
    return;
  }
  const data = await response.json();
  assert.ok([expected].flat().includes(response.status), `${method} ${path}: ${response.status} ${data.message || ""}`);
  return data;
}

async function fixture(prefix) {
  const [coach, otherCoach, athlete, peer] = await User.create(
    ["coach", "coach", "athlete", "athlete"].map((role, index) => ({
      verifiedAt: new Date(), firstName: prefix, lastName: String(index), role,
      email: `${prefix}${index}@example.invalid`, password: "unused",
    }))
  );
  const team = await Team.create({
    name: prefix, coach: coach.id, athletes: [athlete.id, peer.id], joinCode: prefix,
    trainingGroups: [{ name: "Peers only", athletes: [peer.id] }],
  });
  const plan = { teamId: team.id, title: "Intervals", scheduledDate: "2026-12-01", wholeTeam: true };
  return { coach, otherCoach, athlete, peer, team, plan };
}

module.exports = { request, fixture, getTestMongoUri: () => replica.getUri("team_access") };
