import "dotenv/config"; // must stay first: loads .env before other modules read process.env
import mongoose from "mongoose";

import { createApp } from "./app.js";
import { validateEnv } from "./config.js";

// Models are imported here purely so we can list their collection
// (table) names on startup — see logCollections() below.
import User from "./models/User.js";
import Package from "./models/Package.js";
import Booking from "./models/Booking.js";
import Blog from "./models/Blog.js";
import Guide from "./models/Guide.js";
import Service from "./models/Service.js";
import Testimonial from "./models/Testimonial.js";
import Message from "./models/Message.js";
import Team from "./models/Team.js";
import SiteSettings from "./models/SiteSettings.js";

const { problems, warnings } = validateEnv();
warnings.forEach((w) => console.warn(`⚠️  ${w}`));
if (problems.length) {
  console.error("❌ Invalid environment configuration:");
  problems.forEach((p) => console.error(`   - ${p}`));
  console.error("   See server/.env.example (and the README 'Secrets' section).");
  process.exit(1);
}

const app = createApp();

const PORT = process.env.PORT || 5000;

// The database name comes from the path segment in MONGO_URI
// (".../wanderlust?...") — falls back to
// MONGO_DB_NAME from .env, then "wanderlust" if neither is set.
const models = {
  User,
  Package,
  Booking,
  Blog,
  Guide,
  Service,
  Testimonial,
  Message,
  Team,
  SiteSettings,
};

function logCollections() {
  const dbName = mongoose.connection.name;
  console.log(`\n📂 Database: "${dbName}"`);
  console.log("📋 Collections (tables):");
  Object.entries(models).forEach(([modelName, Model]) => {
    console.log(`   • ${Model.collection.collectionName}  (Mongoose model: ${modelName})`);
  });
  console.log("");
}

mongoose
  .connect(process.env.MONGO_URI, {
    dbName: process.env.MONGO_DB_NAME || undefined, // only used if MONGO_URI has no /dbname path
  })
  .then(() => {
    console.log("✅ MongoDB connected");
    logCollections();
    app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
    if (
      err.message.includes("whitelist") ||
      err.message.includes("Could not connect to any servers")
    ) {
      console.error(
        "\n👉 This almost always means your current IP address isn't allowed to reach the Atlas cluster.\n" +
          "   Fix: Atlas dashboard → Network Access → Add IP Address → 'Add Current IP Address'\n" +
          "   (or 'Allow Access From Anywhere' while developing locally), wait until it shows Active, then restart.\n" +
          "   Docs: https://www.mongodb.com/docs/atlas/security-whitelist/\n"
      );
    }
    process.exit(1);
  });
