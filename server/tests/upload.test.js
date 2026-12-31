import request from "supertest";
import { createApp } from "../app.js";
import { startDb, stopDb, clearDb, installFetchStub, bearer, adminToken, userToken } from "./helpers/testkit.js";
import { _resetCertCacheForTests } from "../middleware/firebaseAuth.js";

const app = createApp();
let handle;

// Smallest bytes that carry each format's real signature.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);

beforeAll(async () => {
  await startDb();
});
afterAll(async () => {
  handle?.restore();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  _resetCertCacheForTests();
  handle?.restore();
  handle = installFetchStub();
});

const upload = (token = adminToken()) => request(app).post("/api/upload").set(bearer(token));

describe("image upload validation", () => {
  test("requires admin", async () => {
    const anon = await request(app).post("/api/upload").attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(anon.status).toBe(401);
    const user = await upload(userToken()).attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(user.status).toBe(403);
  });

  test("accepts a real PNG and JPEG and returns the hosted URL", async () => {
    const png = await upload().attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(png.status).toBe(201);
    expect(png.body.url).toMatch(/^https:\/\/i\.ibb\.co\//);
    const jpg = await upload().attach("image", JPEG, { filename: "a.jpg", contentType: "image/jpeg" });
    expect(jpg.status).toBe(201);
  });

  test("no file -> 400", async () => {
    const res = await upload().field("note", "hi");
    expect(res.status).toBe(400);
  });

  test("non-image mimetype -> 415", async () => {
    const res = await upload().attach("image", Buffer.from("hello"), { filename: "a.txt", contentType: "text/plain" });
    expect(res.status).toBe(415);
  });

  test("SVG is rejected (can carry scripts)", async () => {
    const res = await upload().attach("image", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), {
      filename: "a.svg",
      contentType: "image/svg+xml",
    });
    expect(res.status).toBe(415);
  });

  test("a file that lies about being an image (bad magic bytes) -> 415", async () => {
    const res = await upload().attach("image", Buffer.from("<?php echo 1; ?> not really an image at all"), {
      filename: "evil.png",
      contentType: "image/png",
    });
    expect(res.status).toBe(415);
  });

  test("empty file -> 400", async () => {
    const res = await upload().attach("image", Buffer.alloc(0), { filename: "a.png", contentType: "image/png" });
    expect(res.status).toBe(400);
  });

  test("file over the size limit -> 413", async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(11 * 1024 * 1024)]);
    const res = await upload().attach("image", big, { filename: "big.jpg", contentType: "image/jpeg" });
    expect(res.status).toBe(413);
  });

  test("wrong field name -> 400", async () => {
    const res = await upload().attach("photo", PNG, { filename: "a.png", contentType: "image/png" });
    expect(res.status).toBe(400);
  });

  test("imgbb failure -> 502, imgbb down -> 502, timeout -> 504", async () => {
    handle.restore();
    handle = installFetchStub({
      imgbb: async () => ({ ok: false, status: 400, json: async () => ({ success: false, error: { message: "bad key" } }) }),
    });
    const bad = await upload().attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(bad.status).toBe(502);
    expect(bad.body.message).toBe("bad key");

    handle.restore();
    handle = installFetchStub({ imgbb: async () => { throw new Error("ECONNRESET"); } });
    const down = await upload().attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(down.status).toBe(502);

    handle.restore();
    handle = installFetchStub({
      imgbb: async () => { const e = new Error("t"); e.name = "TimeoutError"; throw e; },
    });
    const slow = await upload().attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(slow.status).toBe(504);
  });
});
