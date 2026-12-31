import express from "express";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Package from "../models/Package.js";
import { requireAuth, requireAdmin } from "../middleware/firebaseAuth.js";
import {
  normalizeDay,
  reserveSeats,
  releaseSeats,
  remainingSeats,
  setBookingStatus,
  deleteBooking,
} from "../utils/availability.js";
import { isPaged, paginatedFind, textSearch, dateRange } from "../utils/listQuery.js";

const router = express.Router();
const STATUSES = ["pending", "confirmed", "cancelled"];

function sendStatusResult(res, result) {
  if (result.notFound) return res.status(404).json({ message: "Booking not found" });
  if (result.conflict) return res.status(409).json({ message: result.conflict });
  return res.json(result.booking);
}

// Logged-in user: create a booking (capacity-checked)
router.post("/", requireAuth, async (req, res) => {
  try {
    const { packageId, name, email, phone, date, guests, notes } = req.body;

    if (typeof packageId !== "string" || !mongoose.isValidObjectId(packageId)) {
      return res.status(400).json({ message: "A valid packageId is required" });
    }
    const seats = guests === undefined || guests === "" ? 1 : Number(guests);
    if (!Number.isInteger(seats) || seats < 1) {
      return res.status(400).json({ message: "Guests must be a whole number of at least 1" });
    }
    const day = normalizeDay(date);
    if (!day) return res.status(400).json({ message: "A valid date is required" });

    const pkg = await Package.findById(packageId);
    if (!pkg) return res.status(404).json({ message: "Package not found" });

    const reserved = await reserveSeats(pkg._id, day, seats, pkg.capacity);
    if (!reserved) {
      const remaining = await remainingSeats(pkg._id, day, pkg.capacity);
      return res.status(409).json({
        code: "FULLY_BOOKED",
        remaining,
        message:
          remaining === 0
            ? "Sorry, this package is fully booked on that date. Please pick another date."
            : `Only ${remaining} seat${remaining === 1 ? "" : "s"} left on that date.`,
      });
    }

    try {
      const booking = await Booking.create({
        package: pkg._id,
        packageTitle: pkg.title,
        userUid: req.user.uid,
        name: name || req.dbUser.name,
        email: email || req.dbUser.email,
        phone,
        date: day,
        guests: seats,
        notes,
      });
      res.status(201).json(booking);
    } catch (err) {
      await releaseSeats(pkg._id, day, seats); // don't leak seats on failure
      res.status(400).json({ message: err.message });
    }
  } catch (err) {
    console.error("Booking error:", err);
    res.status(500).json({ message: "Could not create booking" });
  }
});

// Logged-in user: view their own bookings
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const bookings = await Booking.find({ userUid: req.user.uid })
      .populate("package", "title image location price")
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Logged-in user: cancel their own booking (frees the seats)
router.delete("/mine/:id", requireAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Booking not found" });
    const own = await Booking.findOne({ _id: req.params.id, userUid: req.user.uid }).select("_id");
    if (!own) return res.status(404).json({ message: "Booking not found" });
    sendStatusResult(res, await setBookingStatus(own._id, "cancelled"));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: view bookings. Plain array by default; with skip/limit (or page)
// returns { items, total, page, pages, ... }. Filters: q, status, from, to
// (travel date range), packageId.
router.get("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    const filter = {};
    const search = textSearch(req.query, Booking);
    if (search) Object.assign(filter, search);
    if (typeof req.query.status === "string" && STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (typeof req.query.packageId === "string" && mongoose.isValidObjectId(req.query.packageId)) {
      filter.package = req.query.packageId;
    }
    const range = dateRange(req.query.from, req.query.to);
    if (range) filter.date = range;

    const populate = ["package", "title image location price"];
    if (isPaged(req.query)) {
      return res.json(await paginatedFind(Booking, filter, req.query, { populate }));
    }
    res.json(await Booking.find(filter).populate(...populate).sort({ createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin: update a booking's status
router.put("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Booking not found" });
    if (!STATUSES.includes(req.body.status)) {
      return res.status(400).json({ message: `Status must be one of: ${STATUSES.join(", ")}` });
    }
    sendStatusResult(res, await setBookingStatus(req.params.id, req.body.status));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: delete a booking (frees the seats if it was still active)
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Booking not found" });
    const booking = await deleteBooking(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });
    res.json({ message: "Deleted", id: req.params.id });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
