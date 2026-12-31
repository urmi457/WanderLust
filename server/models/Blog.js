import mongoose from "mongoose";

const blogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    image: { type: String, required: true },
    excerpt: { type: String, required: true },
    content: { type: String, default: "" },
    author: { type: String, default: "WanderLust Team" },
    date: { type: String },
  },
  { timestamps: true }
);

blogSchema.index({ title: "text", excerpt: "text", content: "text", author: "text" });

export default mongoose.model("Blog", blogSchema);
