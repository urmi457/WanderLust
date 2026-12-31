import express from "express";
import multer from "multer";
import { requireAuth, requireAdmin } from "../middleware/firebaseAuth.js";

const router = express.Router();

const MAX_MB = Number(process.env.MAX_UPLOAD_MB) > 0 ? Number(process.env.MAX_UPLOAD_MB) : 10;
// SVG is deliberately not allowed (it can carry scripts).
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

class UploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// The declared mimetype comes from the client and can be faked, so the
// route also checks the file's real "magic bytes".
export function sniffImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  const head6 = buf.subarray(0, 6).toString("latin1");
  if (head6 === "GIF87a" || head6 === "GIF89a") return "image/gif";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") {
    return "image/webp";
  }
  return null;
}

// Files are held in memory only long enough to forward them to imgbb;
// nothing is written to disk, and only the resulting URL is stored in MongoDB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_TYPES.includes(file.mimetype)) {
      return cb(new UploadError("Only JPEG, PNG, GIF or WebP images are allowed", 415));
    }
    cb(null, true);
  },
});

// Admin: upload an image. Field name must be "image".
// Forwards the file to imgbb (https://api.imgbb.com/) and returns the hosted
// URL, which the client then saves as a normal string field.
router.post("/", requireAuth, requireAdmin, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No image file provided (field name must be 'image')" });
    }
    if (req.file.size === 0) return res.status(400).json({ message: "The uploaded file is empty" });

    const realType = sniffImageType(req.file.buffer);
    if (!realType) {
      return res.status(415).json({ message: "File content is not a valid JPEG, PNG, GIF or WebP image" });
    }

    const apiKey = process.env.IMGBB_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ message: "IMGBB_API_KEY is not set on the server" });
    }

    const form = new FormData();
    form.append("image", new Blob([req.file.buffer], { type: realType }), req.file.originalname);

    let imgbbRes;
    let data;
    try {
      imgbbRes = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20_000),
      });
      data = await imgbbRes.json();
    } catch (err) {
      const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
      return res
        .status(timedOut ? 504 : 502)
        .json({ message: timedOut ? "Image host timed out, please retry" : "Image host is unavailable" });
    }

    if (!imgbbRes.ok || !data?.success) {
      return res.status(502).json({ message: data?.error?.message || "Image upload to imgbb failed" });
    }

    res.status(201).json({
      url: data.data.url,
      displayUrl: data.data.display_url,
      thumbUrl: data.data.thumb?.url || data.data.url,
      deleteUrl: data.data.delete_url,
    });
  } catch (err) {
    console.error("Image upload error:", err.message);
    res.status(500).json({ message: "Image upload failed" });
  }
});

// Upload errors (too large, wrong type, malformed body) land here for a
// clear status + message; anything unexpected goes to the global handler.
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: `Image is too large (max ${MAX_MB}MB)` });
    }
    if (err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ message: "Unexpected file field. Use the field name 'image' with one file" });
    }
    return res.status(400).json({ message: err.message });
  }
  if (err instanceof UploadError) return res.status(err.status).json({ message: err.message });
  if (/malformed|unexpected end of form|boundary not found|multipart/i.test(err?.message || "")) {
    return res.status(400).json({ message: "Malformed upload request" });
  }
  next(err);
});

export default router;
