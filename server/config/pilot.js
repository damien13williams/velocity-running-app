const { isIP } = require("node:net");
const corsOptions = require("./cors");

function isHosted(env = process.env) {
  return !!env.NODE_ENV && !["development", "test"].includes(env.NODE_ENV);
}
// Hosted deployments are always invite-gated. A local synthetic run may opt in.
function pilotEnabled(env = process.env) {
  return isHosted(env) || env.VELOCITY_PILOT === "true";
}
function trustedProxies(env = process.env) {
  const raw = env.TRUSTED_PROXY_IPS || "";
  const ips = [...new Set(raw.split(",").map(value => value.trim()).filter(Boolean))];
  // Explicit IP addresses only, never trust every proxy or an arbitrary hop count.
  if (ips.some(ip => !isIP(ip))) throw new Error("TRUSTED_PROXY_IPS must contain exact IP addresses");
  return ips.length ? ips : false;
}
function validateHosted(env = process.env) {
  if (!["development", "test", "staging", "production"].includes(env.NODE_ENV)) {
    throw new Error("Velocity requires an explicit supported NODE_ENV");
  }
  const proxies = trustedProxies(env);
  if (!isHosted(env)) return proxies;
  if (env.VELOCITY_PILOT !== "true") throw new Error("Hosted Velocity requires explicit invite-only pilot mode");
  if (!proxies) throw new Error("Hosted Velocity requires an exact authorized HTTPS reverse proxy IP");
  if (!env.CORS_ORIGINS?.trim() || !corsOptions(env).origin.length) throw new Error("Hosted Velocity requires exact HTTPS frontend origins");
  if (!env.JWT_SECRET || Buffer.byteLength(env.JWT_SECRET) < 32 || /[<>]/.test(env.JWT_SECRET)) throw new Error("Hosted Velocity requires an environment-specific signing key of at least 32 bytes");
  if (env.VELOCITY_TEST_MAIL) throw new Error("Synthetic mailbox is not allowed in hosted deployments");
  if (env.VELOCITY_LEGACY_CUTOVER !== "verified") throw new Error("Hosted Velocity requires verified legacy migration cutover");
  return proxies;
}
const listenHost = (env = process.env) => isHosted(env) ? "0.0.0.0" : "127.0.0.1";
module.exports = { isHosted, pilotEnabled, trustedProxies, validateHosted, listenHost };
