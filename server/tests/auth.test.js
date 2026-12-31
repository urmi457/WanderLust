import request from "supertest";
import { createApp } from "../app.js";
import {
  startDb, stopDb, clearDb, installFetchStub, signToken, bearer, userToken, adminToken, KID, PROJECT,
} from "./helpers/testkit.js";
import { _resetCertCacheForTests } from "../middleware/firebaseAuth.js";
import crypto from "node:crypto";
import User from "../models/User.js";

const app = createApp();
let fetchHandle;

beforeAll(async () => {
  await startDb();
});
afterAll(async () => {
  fetchHandle?.restore();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  _resetCertCacheForTests();
  fetchHandle?.restore();
  fetchHandle = installFetchStub();
});

const me = (headers) => request(app).get("/api/auth/me").set(headers);

describe("Firebase ID token handling", () => {
  test("no token -> 401", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("auth/no-token");
  });

  test("valid token -> user created on first sight", async () => {
    const res = await me(bearer(userToken("u1", "u1@test.com")));
    expect(res.status).toBe(200);
    expect(res.body.user.uid).toBe("u1");
    expect(res.body.user.role).toBe("user");
  });

  test("admin email becomes admin", async () => {
    const res = await me(bearer(adminToken()));
    expect(res.body.user.role).toBe("admin");
  });

  test("expired token -> 401 with auth/token-expired so the client can refresh", async () => {
    const res = await me(bearer(signToken({ expOffset: -120 })));
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("auth/token-expired");
  });

  test("token a couple of seconds past expiry is tolerated (clock skew)", async () => {
    const res = await me(bearer(signToken({ expOffset: -2 })));
    expect(res.status).toBe(200);
  });

  test("wrong audience / issuer -> 401 invalid", async () => {
    const a = await me(bearer(signToken({ aud: "other-project" })));
    const i = await me(bearer(signToken({ iss: "https://evil.example/" + PROJECT })));
    expect(a.status).toBe(401);
    expect(a.body.code).toBe("auth/invalid-token");
    expect(i.status).toBe(401);
  });

  test("token signed with a different key -> 401", async () => {
    const other = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const res = await me(bearer(signToken({ key: other.privateKey })));
    expect(res.status).toBe(401);
  });

  test("garbage and unknown key id -> 401", async () => {
    expect((await me(bearer("not.a.jwt"))).status).toBe(401);
    expect((await me(bearer(signToken({ kid: "unknown-kid" })))).status).toBe(401);
  });

  test("an unsigned (alg none) token is rejected", async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const forged = `${b64({ alg: "none", typ: "JWT", kid: KID })}.${b64({ sub: "x", aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, exp: now + 3600 })}.`;
    expect((await me(bearer(forged))).status).toBe(401);
  });

  test("Google certs unreachable -> 503 (not a misleading 401)", async () => {
    fetchHandle.restore();
    fetchHandle = installFetchStub();
    globalThis.fetch.mockImplementation(async () => {
      throw new Error("network down");
    });
    const res = await me(bearer(userToken()));
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("auth/cert-unavailable");
  });

  test("stale cached certs are used if a refresh fails", async () => {
    expect((await me(bearer(userToken()))).status).toBe(200); // fills the cache
    globalThis.fetch.mockImplementation(async () => {
      throw new Error("network down");
    });
    // a known kid keeps working from cache; an unknown kid forces a refresh that fails,
    // and with certs cached that is a plain 401 rather than a 503
    expect((await me(bearer(userToken()))).status).toBe(200);
    expect((await me(bearer(signToken({ kid: "rotated" })))).status).toBe(401);
  });

  test("two simultaneous first requests from a new user don't error", async () => {
    const t = userToken("racer", "racer@test.com");
    const results = await Promise.all(Array.from({ length: 6 }, () => me(bearer(t))));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await User.countDocuments({ uid: "racer" })).toBe(1);
  });

  test("non-admin gets 403 on admin routes", async () => {
    const res = await request(app).get("/api/bookings").set(bearer(userToken()));
    expect(res.status).toBe(403);
  });
});
