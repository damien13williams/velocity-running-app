const test = require("node:test");
const assert = require("node:assert/strict");
const cors = require("cors");
const corsOptions = require("../config/cors");

function allowed(env, origin) {
  const headers = new Map();
  const response = {
    getHeader: name => headers.get(name),
    setHeader: (name, value) => headers.set(name, value),
    end() {},
  };
  cors(corsOptions(env))({ method: "OPTIONS", headers: { origin } }, response, assert.ifError);
  return headers.get("Access-Control-Allow-Origin");
}

test("development accepts only the configured local frontend origins by default", () => {
  for (const host of ["localhost", "127.0.0.1"]) {
    const local = `http://${host}:5173`;
    assert.equal(allowed({}, local), local);
  }
  assert.equal(allowed({}, "http://localhost:5174"), undefined);
});

test("staging preflight requires exact HTTPS origins and fails closed without configuration", () => {
  const origin = "https://staging.example.invalid";
  const env = { NODE_ENV: "staging", CORS_ORIGINS: "https://second.example.invalid, " + origin };
  assert.equal(allowed(env, origin), origin);
  assert.equal(allowed(env, origin + ".other.invalid"), undefined);
  assert.equal(allowed(env, "http://localhost:5173"), undefined);
  assert.equal(allowed({ NODE_ENV: "production" }, origin), undefined);
  for (const value of ["*", "http://example.invalid", origin + "/path"]) {
    assert.throws(() => corsOptions({ ...env, CORS_ORIGINS: value }));
  }
});
