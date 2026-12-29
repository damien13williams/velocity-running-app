// Check the publication candidate including new files. Never echo matched data.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { encoding: "utf8" }).split("\0").filter(file => file && existsSync(file));
const privatePath = /(^|\/)(docs|evidence|AGENTS\.md|\.env(?!\.example$)[^/]*)(\/|$)|\.(pem|p12|key|bson|csv|zip|har|log)$/i;
const sensitive = [
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /mongodb(?:\+srv)?:\/\/[^\s/]*:[^\s/]+@/,
  /(?:gh[pousr]_|github_pat_|sk_live_|AKIA)[A-Za-z0-9_]{16,}/,
  /(?:JWT_SECRET|MONGO_URI)\s*=\s*["']?[\w+/.-]{16,}/,
  /\beyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{20,}/,
];
for (const file of files) {
  const content = readFileSync(file);
  if (privatePath.test(file) || (!content.includes(0) && sensitive.some(pattern => pattern.test(content.toString())))) {
    console.error("Review private path or possible credential in", file);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log("Public file checks passed:", files.length);
