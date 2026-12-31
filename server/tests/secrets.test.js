import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateEnv } from "../config.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// Regression guard: committed files must only ever hold placeholders.
describe("no secrets in committed files", () => {
  const files = ["README.md", "server/.env.example", "client/.env.example"];

  test.each(files)("%s has no real-looking credentials", (file) => {
    const text = read(file);
    // user:password@host in a connection string (placeholders are <angle-bracketed>)
    for (const m of text.matchAll(/mongodb(?:\+srv)?:\/\/([^\s@]+)@/g)) {
      expect(m[1]).toMatch(/<[^>]+>/);
    }
    // 32-char hex strings look like imgbb keys
    expect(text).not.toMatch(/\b[a-f0-9]{32}\b/i);
  });

  test("server/.env.example still lists every variable the server needs", () => {
    const text = read("server/.env.example");
    for (const key of ["MONGO_URI", "FIREBASE_PROJECT_ID", "IMGBB_API_KEY", "CLIENT_URLS", "ADMIN_EMAILS"]) {
      expect(text).toMatch(new RegExp(`^${key}=`, "m"));
    }
  });

  test(".env files are git-ignored but .env.example is not", () => {
    const ignore = read("server/.gitignore");
    expect(ignore).toMatch(/^\.env$/m);
    expect(ignore).toMatch(/^!\.env\.example$/m);
  });
});

describe("validateEnv", () => {
  test("flags missing and placeholder values", () => {
    expect(validateEnv({}).problems).toHaveLength(2);
    const ph = validateEnv({ MONGO_URI: "mongodb+srv://<db_user>:<db_password>@<cluster-host>/x", FIREBASE_PROJECT_ID: "your-firebase-project-id" });
    expect(ph.problems).toHaveLength(2);
  });

  test("accepts real-looking values and warns when imgbb is missing", () => {
    const ok = validateEnv({ MONGO_URI: "mongodb+srv://svc:s3cret@cluster0.abc.mongodb.net/db", FIREBASE_PROJECT_ID: "wl-12345" });
    expect(ok.problems).toEqual([]);
    expect(ok.warnings.join(" ")).toMatch(/IMGBB_API_KEY/);
  });
});
