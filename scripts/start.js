// Starts the API server and the website together: npm start
// Without a real MONGO_URI in server/.env the server runs in demo mode
// (temporary in-memory database with sample data).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = (name) => path.join(root, name);

for (const name of ["server", "client"]) {
  if (!fs.existsSync(path.join(dir(name), "node_modules"))) {
    console.error(`❌ Packages are not installed in ${name}/. Run this first:  npm run setup`);
    process.exit(1);
  }
}

const children = [
  spawn(process.execPath, ["utils/start.js"], { cwd: dir("server"), stdio: "inherit" }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js"], { cwd: dir("client"), stdio: "inherit" }),
];

// If either one stops, stop the other too.
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.exitCode === null && c.kill());
  process.exitCode = code;
}
children.forEach((c) => c.on("exit", (code) => stop(code ?? 0)));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
