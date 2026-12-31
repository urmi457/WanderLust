import request from "supertest";
import { jest } from "@jest/globals";
import { createApp } from "../app.js";
import Availability from "../models/Availability.js";
import Booking from "../models/Booking.js";
import {
  startDb, stopDb, clearDb, installFetchStub, makePackage,
  userToken, adminToken, bearer,
} from "./helpers/testkit.js";
import { _resetCertCacheForTests } from "../middleware/firebaseAuth.js";

const app = createApp();
const DAY = "2030-06-15";
let fetchStub;

beforeAll(async () => {
  await startDb();
  fetchStub = installFetchStub();
});
afterAll(async () => {
  fetchStub.restore();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  _resetCertCacheForTests();
});

const book = (pkg, { guests = 1, date = DAY, token = userToken() } = {}) =>
  request(app).post("/api/bookings").set(bearer(token)).send({ packageId: String(pkg._id), date, guests });

const booked = async (pkg, date = DAY) =>
  (await Availability.findOne({ package: pkg._id, date: new Date(date) }))?.booked ?? 0;

describe("booking capacity", () => {
  test("requires login", async () => {
    const pkg = await makePackage();
    const res = await request(app).post("/api/bookings").send({ packageId: String(pkg._id), date: DAY });
    expect(res.status).toBe(401);
  });

  test("accepts bookings while seats remain and counts them", async () => {
    const pkg = await makePackage({ capacity: 5 });
    expect((await book(pkg, { guests: 2 })).status).toBe(201);
    expect((await book(pkg, { guests: 3 })).status).toBe(201);
    expect(await booked(pkg)).toBe(5);
  });

  test("rejects a booking that would exceed capacity, with seats left in the message", async () => {
    const pkg = await makePackage({ capacity: 5 });
    await book(pkg, { guests: 4 });
    const res = await book(pkg, { guests: 2 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("FULLY_BOOKED");
    expect(res.body.remaining).toBe(1);
    expect(await Booking.countDocuments()).toBe(1);
    expect(await booked(pkg)).toBe(4);
  });

  test("rejects a party bigger than the whole package capacity", async () => {
    const pkg = await makePackage({ capacity: 5 });
    expect((await book(pkg, { guests: 6 })).status).toBe(409);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test("capacity is per date: another date is unaffected", async () => {
    const pkg = await makePackage({ capacity: 2 });
    await book(pkg, { guests: 2 });
    expect((await book(pkg, { guests: 1 })).status).toBe(409);
    expect((await book(pkg, { guests: 1, date: "2030-06-16" })).status).toBe(201);
  });

  test("validates packageId, guests and date", async () => {
    const pkg = await makePackage();
    const t = bearer(userToken());
    const send = (body) => request(app).post("/api/bookings").set(t).send(body);
    expect((await send({ packageId: "nope", date: DAY })).status).toBe(400);
    expect((await send({ packageId: String(pkg._id), date: DAY, guests: 0 })).status).toBe(400);
    expect((await send({ packageId: String(pkg._id), date: DAY, guests: 1.5 })).status).toBe(400);
    expect((await send({ packageId: String(pkg._id), date: "not-a-date" })).status).toBe(400);
    expect((await send({ packageId: String(pkg._id) })).status).toBe(400);
    expect((await send({ packageId: "64b7f0f0f0f0f0f0f0f0f0f0", date: DAY })).status).toBe(404);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test("a failed booking insert gives its seats back", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const spy = jest.spyOn(Booking, "create").mockRejectedValueOnce(new Error("db down"));
    const res = await book(pkg, { guests: 2 });
    spy.mockRestore();
    expect(res.status).toBe(400);
    expect(await booked(pkg)).toBe(0);
  });
});

describe("cancelling and restoring seats", () => {
  test("user cancel frees seats and the date can be rebooked", async () => {
    const pkg = await makePackage({ capacity: 2 });
    const first = await book(pkg, { guests: 2 });
    expect((await book(pkg, { guests: 1 })).status).toBe(409);

    const del = await request(app).delete(`/api/bookings/mine/${first.body._id}`).set(bearer(userToken()));
    expect(del.status).toBe(200);
    expect(del.body.status).toBe("cancelled");
    expect(await booked(pkg)).toBe(0);
    expect((await book(pkg, { guests: 2 })).status).toBe(201);
  });

  test("cancelling twice only frees the seats once", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const a = await book(pkg, { guests: 2 });
    await book(pkg, { guests: 1 });
    const url = `/api/bookings/mine/${a.body._id}`;
    await Promise.all([
      request(app).delete(url).set(bearer(userToken())),
      request(app).delete(url).set(bearer(userToken())),
    ]);
    await request(app).delete(url).set(bearer(userToken()));
    expect(await booked(pkg)).toBe(1);
  });

  test("a user cannot cancel someone else's booking", async () => {
    const pkg = await makePackage();
    const a = await book(pkg, { token: userToken("owner", "owner@test.com") });
    const res = await request(app)
      .delete(`/api/bookings/mine/${a.body._id}`)
      .set(bearer(userToken("other", "other@test.com")));
    expect(res.status).toBe(404);
    expect(await booked(pkg)).toBe(1);
  });

  test("admin cannot restore a cancelled booking if the date filled up meanwhile", async () => {
    const pkg = await makePackage({ capacity: 2 });
    const a = await book(pkg, { guests: 2 });
    await request(app).delete(`/api/bookings/mine/${a.body._id}`).set(bearer(userToken()));
    await book(pkg, { guests: 2 }); // someone else takes the seats

    const res = await request(app)
      .put(`/api/bookings/${a.body._id}`)
      .set(bearer(adminToken()))
      .send({ status: "confirmed" });
    expect(res.status).toBe(409);
    expect((await Booking.findById(a.body._id)).status).toBe("cancelled");
    expect(await booked(pkg)).toBe(2);
  });

  test("admin can confirm a pending booking and restore one when seats are free", async () => {
    const pkg = await makePackage({ capacity: 3 });
    const a = await book(pkg, { guests: 2 });
    const put = (status) =>
      request(app).put(`/api/bookings/${a.body._id}`).set(bearer(adminToken())).send({ status });
    expect((await put("confirmed")).body.status).toBe("confirmed");
    expect(await booked(pkg)).toBe(2);
    await put("cancelled");
    expect(await booked(pkg)).toBe(0);
    expect((await put("pending")).status).toBe(200);
    expect(await booked(pkg)).toBe(2);
  });

  test("admin delete frees seats of an active booking only", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const a = await book(pkg, { guests: 2 });
    const b = await book(pkg, { guests: 1 });
    await request(app).delete(`/api/bookings/mine/${b.body._id}`).set(bearer(userToken())); // 2 left booked
    await request(app).delete(`/api/bookings/${b.body._id}`).set(bearer(adminToken())); // already cancelled
    expect(await booked(pkg)).toBe(2);
    await request(app).delete(`/api/bookings/${a.body._id}`).set(bearer(adminToken()));
    expect(await booked(pkg)).toBe(0);
  });

  test("rejects an invalid status", async () => {
    const pkg = await makePackage();
    const a = await book(pkg);
    const res = await request(app)
      .put(`/api/bookings/${a.body._id}`)
      .set(bearer(adminToken()))
      .send({ status: "banana" });
    expect(res.status).toBe(400);
  });
});

describe("concurrent bookings (race condition)", () => {
  test("20 simultaneous 1-guest requests for 5 seats: exactly 5 succeed", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const results = await Promise.all(Array.from({ length: 20 }, () => book(pkg)));
    const ok = results.filter((r) => r.status === 201).length;
    const full = results.filter((r) => r.status === 409).length;
    expect(ok).toBe(5);
    expect(full).toBe(15);
    expect(await Booking.countDocuments()).toBe(5);
    expect(await booked(pkg)).toBe(5);
  });

  test("simultaneous multi-guest requests never oversell", async () => {
    const pkg = await makePackage({ capacity: 5 });
    const results = await Promise.all(Array.from({ length: 10 }, () => book(pkg, { guests: 2 })));
    expect(results.filter((r) => r.status === 201).length).toBe(2); // 2 x 2 = 4 of 5 seats
    expect(await booked(pkg)).toBe(4);
    const total = (await Booking.find()).reduce((s, b) => s + b.guests, 0);
    expect(total).toBeLessThanOrEqual(5);
  });

  test("first-ever simultaneous requests on a fresh date don't wrongly reject each other", async () => {
    const pkg = await makePackage({ capacity: 50 });
    const results = await Promise.all(Array.from({ length: 15 }, () => book(pkg, { date: "2031-01-01" })));
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(await booked(pkg, "2031-01-01")).toBe(15);
  });
});
