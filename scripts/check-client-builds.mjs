import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

function bundle(dir) {
  const assets = readdirSync(dir + "/assets").filter(name => name.endsWith(".js"));
  assert(assets.length, "Missing built application");
  return assets.map(name => readFileSync(dir + "/assets/" + name, "utf8")).join("\n");
}

const production = bundle("client/dist");
const demo = bundle("client/dist-demo");
const html = readFileSync("client/dist-demo/index.html", "utf8");
assert(production.includes("/users/login"), "Missing production sign-in");
assert(!/vt-demo-|Cedar Ridge Track Club|Reset demo/.test(production), "Demo leaked into regular build");
assert(demo.includes("vt-demo-") && demo.includes("Cedar Ridge Track Club"), "Missing synthetic fixture");
assert(!/fetch\(|XMLHttpRequest|localhost:5009|Bearer |\/users\/(login|register|reset-password)/.test(demo),
  "Network client or identity endpoint in synthetic build");
assert(!production.includes("Central Park progression") && !production.includes("Preview fictional mapped GPX run"), "Map demo leaked into production");
assert(demo.includes("Central Park progression") && demo.includes("OpenStreetMap contributors"), "Missing offline map fixture/attribution");
assert(html.includes("connect-src 'none'") && html.includes("form-action 'none'"), "Missing network policy");
assert(html.includes('/velocity-running-app/assets/'), "Incorrect Pages base");
console.log("Verified separate production and synthetic bundles.");
