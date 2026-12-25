// The daily bot. GitHub runs this every morning at 8:00 AM IST (.github/workflows/profile.yml).
// It redraws the profile pictures with the latest contributions, then writes today's line in log.md.
// The workflow commits the result, so there is a new commit every day.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const summary = execFileSync("node", [here("../scripts/build.mjs"), ...process.argv.slice(2)], { encoding: "utf8" }).trim();
console.log(summary);

const zone = { timeZone: "Asia/Kolkata" };
const now = new Date();
const day = now.toLocaleDateString("en-CA", zone);
const time = now.toLocaleTimeString("en-GB", { ...zone, hour: "2-digit", minute: "2-digit" });
const stats = summary.split("; ").at(-1);

const log = here("log.md");
const old = existsSync(log) ? readFileSync(log, "utf8").split("\n") : [];
const days = old.filter((line) => line.startsWith("- ") && !line.startsWith(`- **${day}**`));
writeFileSync(log, ["# Daily bot log", "", `- **${day}** at ${time} IST: ${stats}`, ...days, ""].join("\n"));
