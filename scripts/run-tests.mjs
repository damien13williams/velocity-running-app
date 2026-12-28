import { relative, resolve } from "node:path";
import { run } from "node:test";
import { spec } from "node:test/reporters";

// Node exits successfully when discovery finds no tests. Require actual passes.
// Keep discovering new files, but never let unrelated tests mask a missing suite.
const required = new Set(process.argv.slice(2).map(file => resolve(file)));
const tests = run();
let passed = 0;
tests.on("test:pass", event => {
  // A file with no registered tests emits a synthetic pass named after the file.
  const fileOnly = event.file && event.name === relative(process.cwd(), event.file);
  if (fileOnly || event.skip || event.todo || event.details.type !== "test") return;
  passed++;
  if (event.file) required.delete(resolve(event.file));
});
tests.on("test:fail", () => { process.exitCode = 1; });
tests.compose(spec).pipe(process.stdout);
tests.once("end", () => {
  for (const file of required) {
    console.error("Required suite had no passing tests:", relative(process.cwd(), file));
    process.exitCode = 1;
  }
  if (!passed) {
    console.error("No passing tests discovered.");
    process.exitCode = 1;
  }
});
