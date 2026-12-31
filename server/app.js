import express from "express";
import cors from "cors";

import packageRoutes from "./routes/packages.js";
import bookingRoutes from "./routes/bookings.js";
import blogRoutes from "./routes/blogs.js";
import guideRoutes from "./routes/guides.js";
import serviceRoutes from "./routes/services.js";
import testimonialRoutes from "./routes/testimonials.js";
import messageRoutes from "./routes/messages.js";
import authRoutes from "./routes/auth.js";
import teamRoutes from "./routes/team.js";
import settingsRoutes from "./routes/settings.js";
import uploadRoutes from "./routes/upload.js";
import { corsOptions } from "./utils/cors.js";

// Builds the Express app without connecting to the DB or listening, so the
// test suite can mount it with Supertest.
export function createApp() {
  const app = express();

  app.use(cors(corsOptions()));
  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", time: new Date().toISOString() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/packages", packageRoutes);
  app.use("/api/bookings", bookingRoutes);
  app.use("/api/blogs", blogRoutes);
  app.use("/api/guides", guideRoutes);
  app.use("/api/services", serviceRoutes);
  app.use("/api/testimonials", testimonialRoutes);
  app.use("/api/messages", messageRoutes);
  app.use("/api/team", teamRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/upload", uploadRoutes);

  // Fallback 404 for unknown API routes
  app.use("/api", (req, res) => {
    res.status(404).json({ message: "Not found" });
  });

  app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON body" });
    if (err?.type === "entity.too.large") return res.status(413).json({ message: "Request body too large" });
    console.error(err);
    res.status(500).json({ message: "Server error" });
  });

  return app;
}
