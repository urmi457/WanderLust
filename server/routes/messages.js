import express from "express";
import Message from "../models/Message.js";
import { requireAuth, requireAdmin } from "../middleware/firebaseAuth.js";
import { isPaged, paginatedFind, textSearch, dateRange } from "../utils/listQuery.js";

const router = express.Router();

// Public: send a contact message
router.post("/", async (req, res) => {
  try {
    const { name, email, phone, message } = req.body;
    if (!name || !email || !message) {
      return res.status(400).json({ message: "Name, email and message are required" });
    }
    const doc = await Message.create({ name, email, phone, message });
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: list messages. Plain array by default; with skip/limit (or page)
// returns a paged envelope. Filters: q, read (true|false), from, to.
router.get("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    const filter = {};
    const search = textSearch(req.query, Message);
    if (search) Object.assign(filter, search);
    if (req.query.read === "true" || req.query.read === "false") filter.read = req.query.read === "true";
    const created = dateRange(req.query.from, req.query.to);
    if (created) filter.createdAt = created;

    if (isPaged(req.query)) return res.json(await paginatedFind(Message, filter, req.query));
    const items = await Message.find(filter).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin: mark as read / unread
router.put("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const item = await Message.findByIdAndUpdate(
      req.params.id,
      { read: req.body.read },
      { returnDocument: "after" }
    );
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: delete a message
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const item = await Message.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json({ message: "Deleted", id: req.params.id });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
