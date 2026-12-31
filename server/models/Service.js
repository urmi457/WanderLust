import mongoose from "mongoose";

const serviceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    icon: { type: String, default: "FiCompass" },
    description: { type: String, required: true },
  },
  { timestamps: true }
);

serviceSchema.index({ title: "text", description: "text" });

export default mongoose.model("Service", serviceSchema);
