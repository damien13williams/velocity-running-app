const { test } = require("node:test");
const { randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
const { pilotEnabled, trustedProxies, validateHosted, isHosted, listenHost } = require("../config/pilot");
const good = { NODE_ENV: "staging", VELOCITY_PILOT: "true", VELOCITY_LEGACY_CUTOVER: "verified", CORS_ORIGINS: "https://qa.example.invalid", JWT_SECRET: "unit-test-key-placeholder-is-long-enough", TRUSTED_PROXY_IPS: "192.0.2.4,2001:db8::3" };
test("hosted pilot always gates registration and requires explicit safe configuration", () => {
  assert.equal(pilotEnabled({ NODE_ENV: "test" }),false);
  assert.equal(pilotEnabled({ NODE_ENV: "test", VELOCITY_PILOT: "true" }),true);
  assert.equal(pilotEnabled({ NODE_ENV: "production" }),true);
  assert.equal(isHosted({ NODE_ENV: "development" }),false);
  for (const NODE_ENV of [undefined, "", "prod", "preview"]) assert.throws(() => validateHosted({...good,NODE_ENV}));
  for (const NODE_ENV of ["development", "test"]) {
    assert.equal(validateHosted({NODE_ENV}), false);
    assert.equal(listenHost({NODE_ENV}), "127.0.0.1");
  }
  assert.equal(listenHost(good), "0.0.0.0");
  assert.deepEqual(validateHosted(good),["192.0.2.4","2001:db8::3"]);
  for (const key of ["VELOCITY_PILOT","VELOCITY_LEGACY_CUTOVER","CORS_ORIGINS","JWT_SECRET","TRUSTED_PROXY_IPS"]) assert.throws(()=>validateHosted({...good,[key]:""}));
  assert.throws(()=>validateHosted({...good,VELOCITY_TEST_MAIL:"memory"}));
  for (const value of [", ,", "http://qa.example.invalid", "*", "https://qa.example.invalid/path"]) assert.throws(()=>validateHosted({...good,CORS_ORIGINS:value}));
});
test("proxy configuration rejects boolean, hop count, wildcard and CIDR", () => {
  for (const value of ["true","1","*","192.0.2.0/24","loopback"]) assert.throws(()=>trustedProxies({TRUSTED_PROXY_IPS:value}));
  assert.equal(trustedProxies({}),false);
});

test("rate limit keys are scoped, stable within a window and deployment-keyed", () => {
  const { bucketId } = require("../services/rateLimit");
  const previous = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    const hash = bucketId("login", "account", "synthetic@example.invalid", 7);
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(hash, bucketId("login", "account", "synthetic@example.invalid", 7));
    assert.notEqual(hash, bucketId("register", "account", "synthetic@example.invalid", 7));
    assert.notEqual(hash, bucketId("login", "account", "synthetic@example.invalid", 8));
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    assert.notEqual(hash, bucketId("login", "account", "synthetic@example.invalid", 7));
    delete process.env.JWT_SECRET;
    assert.throws(() => bucketId("login", "account", "synthetic@example.invalid", 7));
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test("pilot readiness rejects standalone, secondary, missing mail, drift and index failure", async () => {
  const { checkReadiness } = require("../services/pilotReadiness");
  const primary = { setName: "synthetic-replica", isWritablePrimary: true, logicalSessionTimeoutMinutes: 30 };
  const healthy = { connected: true, mailAvailable: true, probe: async () => primary,
    initialize: async () => {}, legacy: async () => [false, false] };
  assert.equal(await checkReadiness(healthy), true);
  for (const correction of [
    {connected: false}, {mailAvailable: false},
    {probe: async () => ({isWritablePrimary: true})},
    {probe: async () => ({...primary, isWritablePrimary: false})},
    {probe: async () => ({...primary, logicalSessionTimeoutMinutes: null})},
    {probe: async () => { throw new Error("Synthetic connection failure"); }},
    {initialize: async () => { throw new Error("Synthetic index failure"); }},
    {legacy: async () => [true, false]}, {legacy: async () => [false, true]},
  ]) assert.equal(await checkReadiness({...healthy, ...correction}), false);
});

test("hosted origins reject wildcard subdomains", () => {
  assert.throws(() => validateHosted({ ...good, CORS_ORIGINS: "https://*.example.invalid" }));
});
