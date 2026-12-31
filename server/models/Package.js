import mongoose from "mongoose";

const packageSchema = new mongoose.Schema(
  {
    slug: { type: String, unique: true },
    title: { type: String, required: true },
    location: { type: String, required: true },
    price: { type: Number, required: true },
    days: { type: Number, required: true },
    image: { type: String, required: true },
    short: { type: String, required: true },
    description: { type: String, required: true },
    tags: { type: [String], default: [] },
    // Max guests (seats) that can be booked per date for this package.
    capacity: { type: Number, default: 20, min: 1, validate: Number.isInteger },
  },
  { timestamps: true }
);

// Indexes for the public Packages page: full-text search + price/date filters.
packageSchema.index(
  { title: "text", location: "text", short: "text", tags: "text" },
  { name: "package_text", weights: { title: 10, location: 5, tags: 3, short: 1 } }
);
packageSchema.index({ price: 1 });
packageSchema.index({ createdAt: -1 });

// Auto-generate a URL-friendly slug from the title when one isn't provided.
packageSchema.pre("validate", function () {
  if (!this.slug && this.title) {
    this.slug =
      this.title
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") +
      "-" +
      Math.random().toString(36).slice(2, 7);
  }
});

export default mongoose.model("Package", packageSchema);
