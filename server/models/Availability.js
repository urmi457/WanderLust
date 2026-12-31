import mongoose from "mongoose";

// One document per (package, day) holding how many seats are already taken.
// Seats are claimed with a single atomic conditional update (see
// utils/availability.js), so two simultaneous bookings can never both take
// the last seats. The unique index guarantees one counter per package/day.
const availabilitySchema = new mongoose.Schema({
  package: { type: mongoose.Schema.Types.ObjectId, ref: "Package", required: true },
  date: { type: Date, required: true }, // normalised to 00:00 UTC
  booked: { type: Number, default: 0, min: 0 },
});

availabilitySchema.index({ package: 1, date: 1 }, { unique: true });

export default mongoose.model("Availability", availabilitySchema);
