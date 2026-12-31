import Availability from "../models/Availability.js";
import Booking from "../models/Booking.js";
import Package from "../models/Package.js";

// Bookings are per calendar day, so dates are normalised to 00:00 UTC.
export function normalizeDay(value) {
  if (value === undefined || value === null || value === "") return null;
  const d = new Date(value);
  if (isNaN(d)) return null;
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export const isActive = (status) => status !== "cancelled";

// Atomically claims `guests` seats for a package/day. Returns true on
// success, false when there aren't enough seats left.
//
// The filter only matches while booked + guests <= capacity, and $inc runs in
// the same operation, so concurrent requests cannot oversell. If the counter
// doesn't exist yet the upsert creates it. When it exists but is too full the
// upsert tries to insert a duplicate (unique index) and fails with E11000;
// that also covers two first-ever requests racing to create the counter, so
// we retry once without upsert to decide fairly.
export async function reserveSeats(packageId, day, guests, capacity) {
  if (!Number.isInteger(guests) || guests < 1 || guests > capacity) return false;
  const filter = { package: packageId, date: day, booked: { $lte: capacity - guests } };
  const update = { $inc: { booked: guests } };
  try {
    const doc = await Availability.findOneAndUpdate(filter, update, {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: false, // a default `booked` would conflict with $inc
    });
    return !!doc;
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const doc = await Availability.findOneAndUpdate(filter, update, { returnDocument: "after" });
    return !!doc;
  }
}

export async function releaseSeats(packageId, day, guests) {
  await Availability.updateOne(
    { package: packageId, date: day, booked: { $gte: guests } },
    { $inc: { booked: -guests } }
  );
}

export async function remainingSeats(packageId, day, capacity) {
  const doc = await Availability.findOne({ package: packageId, date: day }).lean();
  return Math.max(0, capacity - (doc?.booked || 0));
}

// Changes a booking's status and keeps the seat counter in step:
//   active -> cancelled   releases seats
//   cancelled -> active   re-claims seats (fails if the day filled up since)
// Each transition is a conditional update, so concurrent requests can't
// release (or claim) the same seats twice.
export async function setBookingStatus(id, next) {
  const booking = await Booking.findById(id);
  if (!booking) return { notFound: true };

  const wasActive = isActive(booking.status);
  const willBeActive = isActive(next);
  if (booking.status === next) return { booking };

  if (!wasActive && willBeActive) {
    const pkg = await Package.findById(booking.package);
    if (!pkg) return { conflict: "The package for this booking no longer exists" };
    const ok = await reserveSeats(pkg._id, booking.date, booking.guests, pkg.capacity);
    if (!ok) return { conflict: "Not enough seats left on that date to restore this booking" };
    const updated = await Booking.findOneAndUpdate(
      { _id: id, status: "cancelled" },
      { status: next },
      { returnDocument: "after", runValidators: true }
    );
    if (!updated) {
      await releaseSeats(booking.package, booking.date, booking.guests);
      return { conflict: "Booking was changed by someone else, please retry" };
    }
    return { booking: updated };
  }

  const updated = await Booking.findOneAndUpdate(
    { _id: id, status: { $ne: "cancelled" } },
    { status: next },
    { returnDocument: "after", runValidators: true }
  );
  if (!updated) return { conflict: "Booking was changed by someone else, please retry" };
  if (!willBeActive) await releaseSeats(booking.package, booking.date, booking.guests);
  return { booking: updated };
}

export async function deleteBooking(id) {
  const booking = await Booking.findByIdAndDelete(id);
  if (!booking) return null;
  if (isActive(booking.status)) await releaseSeats(booking.package, booking.date, booking.guests);
  return booking;
}
