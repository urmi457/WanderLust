// Rebuilds the per-day seat counters from the bookings collection.
// Run once after upgrading (existing bookings predate the counters), and any
// time you suspect drift:   npm run reconcile-availability
import "dotenv/config";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Availability from "../models/Availability.js";

async function run() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || undefined });
  await Availability.init();

  const totals = await Booking.aggregate([
    { $match: { status: { $ne: "cancelled" } } },
    {
      $group: {
        _id: {
          package: "$package",
          date: { $dateTrunc: { date: "$date", unit: "day", timezone: "UTC" } },
        },
        booked: { $sum: "$guests" },
      },
    },
  ]);

  const ops = totals.map((t) => ({
    updateOne: {
      filter: { package: t._id.package, date: t._id.date },
      update: { $set: { booked: t.booked } },
      upsert: true,
    },
  }));
  if (ops.length) await Availability.bulkWrite(ops);

  // Counters with no active bookings behind them go back to zero.
  const keep = totals.map((t) => ({ package: t._id.package, date: t._id.date }));
  const zeroed = await Availability.updateMany(keep.length ? { $nor: keep } : {}, { $set: { booked: 0 } });

  console.log(`✅ ${totals.length} package/day counters rebuilt, ${zeroed.modifiedCount} reset to 0`);
}

run()
  .catch((err) => {
    console.error("❌ Reconcile failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
