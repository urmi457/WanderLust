import request from "supertest";
import { createApp } from "../app.js";
import Package from "../models/Package.js";
import Blog from "../models/Blog.js";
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

async function seedPackages() {
  const base = {
    image: "https://example.test/i.jpg", short: "short", description: "desc", days: 3, capacity: 5, location: "Somewhere",
  };
  // timestamps:false keeps the createdAt we pass, so date-range filters are testable
  const mk = (o) => new Package({ ...base, ...o }).save({ timestamps: false });
  await mk({ title: "Sylhet Tea Garden", location: "Sylhet", price: 120, tags: ["Nature"], createdAt: new Date("2026-01-10") });
  await mk({ title: "Sajek Valley Trek", location: "Rangamati", price: 150, tags: ["Hill"], createdAt: new Date("2026-02-10") });
  await mk({ title: "Coxs Bazar Beach", location: "Cox's Bazar", price: 200, tags: ["Beach"], createdAt: new Date("2026-03-10") });
  await mk({ title: "Sundarbans Safari", location: "Khulna", price: 300, tags: ["Wildlife"], createdAt: new Date("2026-04-10") });
  await mk({ title: "Saint Martin Island", location: "Teknaf", price: 250, tags: ["Beach", "Island"], createdAt: new Date("2026-05-10") });
}

describe("GET /api/packages", () => {
  beforeEach(seedPackages);

  test("without paging params it still returns a plain array (old clients keep working)", async () => {
    const res = await request(app).get("/api/packages");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(5);
  });

  test("skip/limit paginates and reports totals", async () => {
    const p1 = await request(app).get("/api/packages?skip=0&limit=2");
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body).toMatchObject({ total: 5, page: 1, pages: 3, limit: 2, skip: 0 });

    const p3 = await request(app).get("/api/packages?skip=4&limit=2");
    expect(p3.body.items).toHaveLength(1);
    expect(p3.body.page).toBe(3);

    const beyond = await request(app).get("/api/packages?skip=100&limit=2");
    expect(beyond.body.items).toHaveLength(0);
    expect(beyond.body.total).toBe(5);
  });

  test("pages do not overlap and cover everything", async () => {
    const ids = [];
    for (const skip of [0, 2, 4]) {
      const r = await request(app).get(`/api/packages?skip=${skip}&limit=2`);
      ids.push(...r.body.items.map((p) => p._id));
    }
    expect(new Set(ids).size).toBe(5);
  });

  test("page param works, junk values fall back to sane defaults, limit is capped", async () => {
    const r = await request(app).get("/api/packages?page=2&limit=2");
    expect(r.body.skip).toBe(2);
    const junk = await request(app).get("/api/packages?skip=-5&limit=abc");
    expect(junk.status).toBe(200);
    expect(junk.body.skip).toBe(0);
    const big = await request(app).get("/api/packages?limit=100000");
    expect(big.body.limit).toBe(100);
  });

  test("text search over title/location/tags", async () => {
    const r = await request(app).get("/api/packages?limit=10&q=beach");
    expect(r.body.items.map((p) => p.title).sort()).toEqual(["Coxs Bazar Beach", "Saint Martin Island"]);
    const none = await request(app).get("/api/packages?limit=10&q=antarctica");
    expect(none.body.total).toBe(0);
  });

  test("search ignores non-string q (no operator injection)", async () => {
    const r = await request(app).get("/api/packages?limit=10&q[$ne]=x");
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(5);
  });

  test("price range filter (min, max, both)", async () => {
    const titles = async (qs) => (await request(app).get(`/api/packages?limit=10&${qs}`)).body.items.map((p) => p.price).sort((a, b) => a - b);
    expect(await titles("minPrice=200")).toEqual([200, 250, 300]);
    expect(await titles("maxPrice=150")).toEqual([120, 150]);
    expect(await titles("minPrice=150&maxPrice=250")).toEqual([150, 200, 250]);
    expect(await titles("minPrice=abc")).toHaveLength(5); // ignored
  });

  test("date range filter on created date; a date-only `to` includes that whole day", async () => {
    const count = async (qs) => (await request(app).get(`/api/packages?limit=10&${qs}`)).body.total;
    expect(await count("from=2026-02-01&to=2026-03-31")).toBe(2);
    expect(await count("from=2026-03-10&to=2026-03-10")).toBe(1);
    expect(await count("from=2027-01-01")).toBe(0);
  });

  test("filters combine, and total reflects the filtered set", async () => {
    const r = await request(app).get("/api/packages?limit=1&q=beach&minPrice=220");
    expect(r.body.total).toBe(1);
    expect(r.body.items[0].title).toBe("Saint Martin Island");
  });

  test("sorting by price", async () => {
    const asc = await request(app).get("/api/packages?limit=10&sort=price_asc");
    expect(asc.body.items.map((p) => p.price)).toEqual([120, 150, 200, 250, 300]);
    const desc = await request(app).get("/api/packages?limit=10&sort=price_desc");
    expect(desc.body.items[0].price).toBe(300);
  });
});

describe("other list endpoints", () => {
  test("generic CRUD lists (blogs) paginate and search too", async () => {
    await Blog.create([
      { title: "Tea trails", image: "i", excerpt: "about tea" },
      { title: "Beach days", image: "i", excerpt: "sand and sea" },
      { title: "Hill hikes", image: "i", excerpt: "up we go" },
    ]);
    const page = await request(app).get("/api/blogs?limit=2");
    expect(page.body.items).toHaveLength(2);
    expect(page.body.total).toBe(3);
    const found = await request(app).get("/api/blogs?limit=10&q=beach");
    expect(found.body.items.map((b) => b.title)).toEqual(["Beach days"]);
    expect(Array.isArray((await request(app).get("/api/blogs")).body)).toBe(true);
  });

  test("admin bookings: paging, status filter, travel-date range, search", async () => {
    const pkg = await makePackage({ capacity: 100 });
    const mk = (name, date, status = "pending") =>
      Booking.create({ package: pkg._id, packageTitle: pkg.title, userUid: "u", name, email: `${name}@t.test`, date: new Date(date), guests: 1, status });
    await mk("alice", "2030-01-05");
    await mk("bob", "2030-02-05", "confirmed");
    await mk("carol", "2030-03-05", "cancelled");
    const get = (qs, token = adminToken()) => request(app).get(`/api/bookings?${qs}`).set(bearer(token));

    expect((await get("limit=2")).body.items).toHaveLength(2);
    expect((await get("limit=10&status=confirmed")).body.items.map((b) => b.name)).toEqual(["bob"]);
    expect((await get("limit=10&from=2030-02-01&to=2030-03-31")).body.total).toBe(2);
    expect((await get("limit=10&q=alice")).body.items.map((b) => b.name)).toEqual(["alice"]);
    expect((await get("limit=10", userToken())).status).toBe(403);
  });
});
