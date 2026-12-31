import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    package: { type: mongoose.Schema.Types.ObjectId, ref: "Package", required: true },
    packageTitle: { type: String, required: true },
    userUid: { type: String, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String },
    date: { type: Date, required: true },
    guests: { type: Number, required: true, default: 1 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled"],
      default: "pending",
    },
    notes: { type: String },
  },
  { timestamps: true }
);

bookingSchema.index({ name: "text", email: "text", packageTitle: "text" }, { name: "booking_text" });
bookingSchema.index({ package: 1, date: 1, status: 1 });
bookingSchema.index({ userUid: 1, createdAt: -1 });
bookingSchema.index({ date: 1 });

export default mongoose.model("Booking", bookingSchema);
