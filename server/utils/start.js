// Used by the root `npm start`. With a real MONGO_URI it starts the server
// normally; otherwise it starts a temporary in-memory MongoDB, fills it with
// the sample data and points the server at it. Your Atlas data is never touched.
import "dotenv/config";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isUnset } from "../config.js";

const FIREBASE_PROJECT = "anderlust-37f1b"; // public id, same as client/src/firebase.js

if (isUnset(process.env.MONGO_URI)) {
  if (process.env.NODE_ENV === "production") {
    console.error("❌ MONGO_URI is not set. Demo mode is not available in production.");
    process.exit(1);
  }
  console.log("🧪 DEMO MODE: no real MONGO_URI in server/.env, using a temporary database.");
  console.log("   Data is lost when you stop the server. The first run downloads MongoDB, please wait...");

  const { MongoMemoryServer } = await import("mongodb-memory-server");
  let mongod;
  try {
    mongod = await MongoMemoryServer.create();
  } catch (err) {
    console.error(`❌ Could not start the temporary database: ${err.message}`);
    console.error("   Check your internet connection and retry, or set MONGO_URI in server/.env.");
    process.exit(1);
  }
  process.env.MONGO_URI = mongod.getUri();
  process.env.MONGO_DB_NAME = "wanderlust-demo";
  if (isUnset(process.env.FIREBASE_PROJECT_ID)) process.env.FIREBASE_PROJECT_ID = FIREBASE_PROJECT;

  const seedFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "seed.js");
  const seeded = spawnSync(process.execPath, [seedFile], { env: process.env, encoding: "utf8" });
  if (seeded.status !== 0) {
    console.error("❌ Could not load the sample data:\n" + (seeded.stderr || seeded.error));
    await mongod.stop();
    process.exit(1);
  }
}

await import("../index.js");
