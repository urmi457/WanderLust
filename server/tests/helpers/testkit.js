import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { jest } from "@jest/globals";
import Package from "../../models/Package.js";

export const PROJECT = "test-project";
export const KID = "test-kid";

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

// ---- database (in-memory MongoDB, so tests never touch your Atlas data) ----
let mongod;

export async function startDb() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: "wanderlust-test" });
  // Make sure unique + text indexes exist before tests rely on them.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function stopDb() {
  await mongoose.disconnect();
  await mongod?.stop();
}

export async function clearDb() {
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
}

// ---- Firebase: sign real RS256 tokens and serve our public key as "Google's" cert ----
export function signToken({
  uid = "user-1",
  email = "user@test.com",
  name = "Test User",
  expOffset = 3600, // seconds from now; negative = already expired
  aud = PROJECT,
  iss = `https://securetoken.google.com/${PROJECT}`,
  kid = KID,
  key = privateKey,
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({ email, name, iat: now, exp: now + expOffset, auth_time: now }, key, {
    algorithm: "RS256",
    keyid: kid,
    subject: uid,
    audience: aud,
    issuer: iss,
  });
}

export const userToken = (uid = "user-1", email = "user@test.com") => signToken({ uid, email });
export const adminToken = () => signToken({ uid: "admin-1", email: "admin@test.com", name: "Admin" });
export const bearer = (t) => ({ Authorization: `Bearer ${t}` });
export { privateKey };

const imgbbOk = () => ({
  ok: true,
  status: 200,
  json: async () => ({
    success: true,
    data: { url: "https://i.ibb.co/x/pic.png", display_url: "https://i.ibb.co/x/pic.png", delete_url: "https://ibb.co/del" },
  }),
});

// Replaces global fetch: Google's cert endpoint -> our public key; imgbb -> `imgbb` handler.
export function installFetchStub({ imgbb = imgbbOk, certs = { [KID]: publicKey } } = {}) {
  const original = globalThis.fetch;
  const stub = jest.fn(async (url, init) => {
    const u = String(url);
    if (u.includes("securetoken@system.gserviceaccount.com")) {
      return { ok: true, status: 200, json: async () => certs, headers: { get: () => "max-age=3600" } };
    }
    if (u.includes("api.imgbb.com")) return imgbb(u, init);
    throw new Error(`Unexpected fetch in test: ${u}`);
  });
  globalThis.fetch = stub;
  return { stub, restore: () => (globalThis.fetch = original) };
}

// ---- fixtures ----
let n = 0;
export async function makePackage(overrides = {}) {
  n += 1;
  return Package.create({
    title: `Package ${n}`,
    location: "Sylhet, Bangladesh",
    price: 100,
    days: 3,
    image: "https://example.test/img.jpg",
    short: "Short text",
    description: "Long description",
    capacity: 5,
    ...overrides,
  });
}
