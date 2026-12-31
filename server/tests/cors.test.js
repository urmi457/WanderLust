import request from "supertest";
import { createApp } from "../app.js";
import { getAllowedOrigins, normalizeOrigin } from "../utils/cors.js";

const app = createApp();
const preflight = (origin) =>
  request(app).options("/api/health").set("Origin", origin).set("Access-Control-Request-Method", "GET");

describe("CORS allowlist", () => {
  test("allows every configured origin (CLIENT_URLS, trailing slash tolerated)", async () => {
    for (const origin of ["http://localhost:5173", "https://app.wanderlust.test"]) {
      const res = await request(app).get("/api/health").set("Origin", origin);
      expect(res.headers["access-control-allow-origin"]).toBe(origin);
    }
  });

  test("does not send CORS headers to other origins", async () => {
    const res = await request(app).get("/api/health").set("Origin", "https://evil.example");
    expect(res.status).toBe(200); // not a server-side block; the browser enforces it
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect((await preflight("https://evil.example")).headers["access-control-allow-origin"]).toBeUndefined();
  });

  test("requests without an Origin header (curl, server-to-server) still work", async () => {
    expect((await request(app).get("/api/health")).status).toBe(200);
  });

  test("helpers: merges CLIENT_URLS and legacy CLIENT_URL, defaults to local dev", () => {
    expect(normalizeOrigin(" HTTPS://A.test/ ")).toBe("https://a.test");
    expect(getAllowedOrigins({ CLIENT_URLS: "https://a.test, https://b.test/", CLIENT_URL: "https://c.test" })).toEqual([
      "https://a.test", "https://b.test", "https://c.test",
    ]);
    expect(getAllowedOrigins({})).toContain("http://localhost:5173");
  });
});
