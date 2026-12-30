const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID, createHash } = require("node:crypto");
const { fork } = require("node:child_process");
const { once } = require("node:events");
const mongoose = require("mongoose");
process.env.VELOCITY_PILOT = "true";
const { request, getTestMongoUri } = require("../test-support/replica.cjs");
const User = require("../models/User");
const Workspace = require("../models/Workspace");
const PilotBootstrap = require("../models/PilotBootstrap");
const RateLimitBucket = require("../models/RateLimitBucket");
const Invitation = require("../models/Invitation");
const Template = require("../models/WorkoutTemplate");
const { takeMail } = require("../services/mail");
const digest = token => createHash("sha256").update(token).digest("hex");
const account = (name, role = "coach") => ({ firstName: name, lastName: "Synthetic", email: `${name.toLowerCase()}@example.invalid`, password: randomUUID(), role });
const register = (data, enrollmentToken) => request(null,"POST","/users/register",202,{...data,...(enrollmentToken && {enrollmentToken})});
const verify = (token,password,status=200) => request(null,"POST","/users/verify",status,{token,password});
const login = (data) => request(null,"POST","/users/login",200,{email:data.email,password:data.password});

test("pilot denies self-enrollment without revealing account or token existence", async () => {
  const a=account("NoInvite");
  assert.deepEqual(await register(a),await register(a,randomBytes(32).toString("hex")));
  assert.equal(await User.exists({email:a.email}),null);
  assert.equal(takeMail(a.email,"verify"),undefined);
});

test("one-use founder enrollment binds recipient and creates exactly one owner workspace", async () => {
  const owner=account("FoundingCoach"); const token=randomBytes(32).toString("hex");
  const grant=await PilotBootstrap.create({email:owner.email,tokenHash:digest(token),expiresAt:new Date(Date.now()+60000)});
  const attacker=account("WrongRecipient");await register(attacker,token);assert.equal(await User.exists({email:attacker.email}),null);
  await register(owner,token);const mail=takeMail(owner.email,"verify");assert.ok(mail?.token);
  await verify(mail.token,owner.password);const user=await User.findOne({email:owner.email});
  const claimed=await PilotBootstrap.findById(grant.id);assert.ok(claimed.usedAt);assert.equal(String(claimed.claimedBy),user.id);
  assert.equal(await Workspace.countDocuments({owner:user.id}),1);
  await verify(mail.token,owner.password,400);await register(owner,token);assert.equal(await Workspace.countDocuments({owner:user.id}),1);
  const session=await login(owner);await request(session.token,"POST","/users/workspaces",403,{name:"Unapproved"});
  const workspace=await Workspace.findOne({owner:user.id});const {team}=await request(session.token,"POST","/teams",201,{name:"Synthetic Pilot"},workspace.id);
  const invited=account("InvitedAssistant");await request(session.token,"POST","/users/invitations",201,{email:invited.email,role:"assistant",teamId:team._id},workspace.id);
  const join=takeMail(invited.email,"invite").token;await register(invited,join);const confirmation=takeMail(invited.email,"verify").token;
  await verify(confirmation,invited.password);const assistant=await User.findOne({email:invited.email});assert.equal(await Workspace.countDocuments({owner:assistant.id}),0);
  const assistantSession=await login(invited);await request(assistantSession.token,"POST","/users/workspaces",403,{name:"Unapproved"});
  const accepted=await request(assistantSession.token,"POST","/users/invitations/accept",200,{token:join});assert.equal(accepted.role,"assistant");
  await request(assistantSession.token,"POST","/users/invitations/accept",400,{token:join});
  const revoked=account("RevokedBeforeVerify","athlete");await request(session.token,"POST","/users/invitations",201,{email:revoked.email,role:"athlete",teamId:team._id},workspace.id);
  const revokedJoin=takeMail(revoked.email,"invite").token;await register(revoked,revokedJoin);const revokedCode=takeMail(revoked.email,"verify").token;
  const invitation=await Invitation.findOne({email:revoked.email});await Invitation.updateOne({_id:invitation.id},{$set:{revokedAt:new Date()}});
  await verify(revokedCode,revoked.password,400);await request(null,"POST","/users/login",403,{email:revoked.email,password:revoked.password});
  await request(assistantSession.token,"GET","/teams/"+new mongoose.Types.ObjectId(),404);
  await request(assistantSession.token,"GET","/teams/"+team._id,404); // no scoped workspace header
  // Even accidental post-cutover legacy data must never revive legacy template access.
  const old=await Template.create({title:"Legacy drift",owner:user._id});
  try {
    await request(session.token,"GET","/workout-templates",403);
    await request(session.token,"PATCH","/workout-templates/"+old.id,403,{title:"Blocked"});
    await request(session.token,"DELETE","/workout-templates/"+old.id,403);
    await request(session.token,"GET","/workout-templates",200,undefined,workspace.id);
    await request(session.token,"PATCH","/workout-templates/"+old.id,404,{title:"Blocked"},workspace.id);
    assert.equal((await Template.findById(old.id)).title,"Legacy drift");
  } finally { await Template.deleteOne({_id:old.id}); }
});

test("atomic account throttle is shared across two separate API processes and fails closed", async () => {
  const child=fork(require.resolve("../test-support/pilot-child.cjs"),[],{env:{...process.env,PILOT_TEST_URI:getTestMongoUri()},stdio:["ignore","ignore","ignore","ipc"]});
  try {
    const [{port}]=await Promise.race([once(child,"message"),once(child,"exit").then(()=>{throw new Error("test process exited")})]);
    const credentials={email:"shared-throttle@example.invalid",password:randomUUID()};
    const remote=()=>fetch(`http://127.0.0.1:${port}/api/users/login`,{method:"POST",headers:{"Content-Type":"application/json","X-Forwarded-For":"203.0.113.2"},body:JSON.stringify(credentials),signal:AbortSignal.timeout(10000)});
    for(let i=0;i<5;i++) {await request(null,"POST","/users/login",401,credentials);const res=await remote();assert.equal(res.status,401);await res.body.cancel();}
    const limited=await remote();assert.equal(limited.status,429);assert.ok(Number(limited.headers.get("Retry-After"))>0);await limited.body.cancel();
    await request(null,"POST","/users/login",429,credentials);
    const buckets=await RateLimitBucket.find().lean();assert.ok(buckets.length);assert.doesNotMatch(JSON.stringify(buckets),/shared-throttle@example|127\.0\.0\.1|203\.0\.113\.2/);
    child.send("disconnect");await once(child,"message");const failure=await remote();assert.equal(failure.status,503);await failure.body.cancel();
  } finally { if(child.connected){child.send("stop");await Promise.race([once(child,"exit"),new Promise(resolve=>setTimeout(resolve,3000))]);} if(child.exitCode===null) child.kill(); }
});

test("password recovery responds uniformly before provider completion and audits failure", async t => {
  const mail = require("../services/mail");
  const events = require("../models/SecurityEvent");
  const data = account("Delivery");
  const user = await User.create({ ...data, verifiedAt: new Date() });
  let rejectSend;
  const blocked = new Promise((_, reject) => { rejectSend = reject; });
  t.mock.method(mail, "sendMail", () => blocked);
  const recover = email => request(null, "POST", "/users/forgot-password", 202, { email });
  const unknown = await recover("absent@example.invalid");
  try {
    assert.deepEqual(await recover(data.email), unknown);
    assert.equal(mail.sendMail.mock.callCount(), 1);
  } finally {
    rejectSend(new Error("synthetic delivery failure"));
  }
  const filter = { actor: user._id, event: "mail_delivery_failed" };
  for (let i = 0; i < 50 && !await events.exists(filter); i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(await events.countDocuments(filter), 1);
});

test("simultaneous reset attempts share a token cap independently of recipient", async () => {
  const token = randomBytes(32).toString("hex");
  const results = await Promise.all(Array.from({ length: 14 }, () =>
    request(null, "POST", "/users/reset-password", [400, 429], { token, password: randomUUID() })));
  assert.equal(results.filter(result => result.message.startsWith("Too many")).length, 4);
});
