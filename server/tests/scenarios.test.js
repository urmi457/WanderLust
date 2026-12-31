// API side of the eight manual scenarios in the project report (section 6.1,
// Table 3). The browser side is in client/src/test/scenarios.test.jsx.
import request from "supertest";
import { createApp } from "../app.js";
import User from "../models/User.js";
import Package from "../models/Package.js";
import Booking from "../models/Booking.js";
import {
  startDb, stopDb, clearDb, installFetchStub, makePackage, adminToken, userToken, bearer,
} from "./helpers/testkit.js";
import { _resetCertCacheForTests } from "../middleware/firebaseAuth.js";

const app = createApp();
let handle;

beforeAll(async () => {
  await startDb();
  handle = installFetchStub();
});
afterAll(async () => {
  handle.restore();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  _resetCertCacheForTests();
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const newPackage = (extra = {}) => ({
  title: "Ratargul Swamp Forest", location: "Sylhet", price: 90, days: 2,
  image: "https://example.test/i.jpg", short: "Boat ride", description: "A freshwater swamp forest", ...extra,
});

describe("report scenarios (API)", () => {
  test("Scenario 1: after sign-up a User document with role 'user' is created", async () => {
    const res = await request(app).post("/api/auth/sync").set(bearer(userToken("new-1", "new@test.com")));
    expect(res.status).toBe(200);
    expect(await User.findOne({ uid: "new-1" }).lean()).toMatchObject({ email: "new@test.com", role: "user" });
  });

  test("Scenario 2: an existing user listed in ADMIN_EMAILS is promoted to admin at sign-in", async () => {
    await User.create({ uid: "admin-1", email: "admin@test.com", name: "Admin", role: "user" });
    const res = await request(app).post("/api/auth/sync").set(bearer(adminToken()));
    expect(res.body.user.role).toBe("admin");
    expect((await User.findOne({ uid: "admin-1" })).role).toBe("admin");
  });

  test("Scenario 3: a non-admin's writes are rejected with 403 and change nothing", async () => {
    const pkg = await makePackage({ title: "Original" });
    const user = bearer(userToken());
    expect((await request(app).post("/api/packages").set(user).send(newPackage())).status).toBe(403);
    expect((await request(app).put(`/api/packages/${pkg._id}`).set(user).send({ title: "Hacked" })).status).toBe(403);
    expect((await request(app).delete(`/api/packages/${pkg._id}`).set(user)).status).toBe(403);
    expect(await Package.countDocuments()).toBe(1);
    expect((await Package.findById(pkg._id)).title).toBe("Original");
  });

  test("Scenario 4: a package created by an admin is stored and appears in the public list", async () => {
    const created = await request(app).post("/api/packages").set(bearer(adminToken())).send(newPackage());
    expect(created.status).toBe(201);
    expect(created.body.slug).toMatch(/^ratargul-swamp-forest-/);
    expect(await Package.countDocuments({ title: "Ratargul Swamp Forest" })).toBe(1);
    const list = await request(app).get("/api/packages?skip=0&limit=9"); // no login
    expect(list.body.items.map((p) => p.title)).toContain("Ratargul Swamp Forest");
  });

  test("Scenario 5: a booking without login is rejected and not stored", async () => {
    const pkg = await makePackage();
    const res = await request(app).post("/api/bookings").send({ packageId: String(pkg._id), date: "2030-06-15", guests: 1 });
    expect(res.status).toBe(401);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test("Scenario 6: cancelling your own booking leaves other users' bookings alone", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const book = (uid) =>
      request(app).post("/api/bookings").set(bearer(userToken(uid, `${uid}@test.com`)))
        .send({ packageId: String(pkg._id), date: "2030-06-15", guests: 1 });
    const mine = await book("u1");
    const other = await book("u2");
    const res = await request(app).delete(`/api/bookings/mine/${mine.body._id}`).set(bearer(userToken("u1", "u1@test.com")));
    expect(res.status).toBe(200);
    expect((await Booking.findById(mine.body._id)).status).toBe("cancelled");
    expect((await Booking.findById(other.body._id)).status).toBe("pending");
  });

  test("Scenario 8: the uploaded image's imgbb URL is saved on the document", async () => {
    const admin = bearer(adminToken());
    const up = await request(app).post("/api/upload").set(admin).attach("image", PNG, { filename: "a.png", contentType: "image/png" });
    expect(up.status).toBe(201);
    const created = await request(app).post("/api/packages").set(admin).send(newPackage({ image: up.body.url }));
    expect((await Package.findById(created.body._id)).image).toBe(up.body.url);
  });
});
