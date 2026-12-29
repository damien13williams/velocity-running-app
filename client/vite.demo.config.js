import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import base from "./vite.config.js";

// Separate entry and transport. The ordinary build never imports the fixture.
export default defineConfig({
  ...base,
  base: "/velocity-running-app/",
  build: { outDir: "dist-demo", modulePreload: false },
  resolve: {
    alias: { "./transport": fileURLToPath(new URL("./src/demo/transport.js", import.meta.url)) },
  },
  plugins: [...base.plugins, {
    name: "isolated-synthetic-demo",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        return html.replace("/src/main.jsx", "/src/demo/main.jsx")
          .replace("<head>", `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'">
    <meta name="robots" content="noindex,nofollow">`)
          .replace("<title>Velocity Training", "<title>Demo · Velocity Training");
      },
    },
    generateBundle(_, bundle) {
      const forbidden = /\/src\/(transport\.js|main\.jsx|pages\/(Login|Signup|AccountAction|UserManagement|Workspaces)\.jsx)$/;
      const modules = Object.values(bundle).flatMap(chunk => Object.keys(chunk.modules || {}));
      if (!modules.some(id => id.endsWith("/src/demo/adapter.js")) || modules.some(id => forbidden.test(id))) {
        this.error("The demo must use only the local adapter and synthetic entry point.");
      }
    },
  }],
});
