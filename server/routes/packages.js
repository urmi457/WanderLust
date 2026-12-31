import express from "express";
import Package from "../models/Package.js";
import { requireAuth, requireAdmin } from "../middleware/firebaseAuth.js";
import { isPaged, paginatedFind, textSearch, numberRange, dateRange } from "../utils/listQuery.js";

const router = express.Router();

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
};

// Public: list packages. Plain array by default (backwards compatible); with
// skip/limit (or page) returns { items, total, page, pages, skip, limit }.
// Filters: q (text search), minPrice, maxPrice, from, to (created date),
// sort = newest | price_asc | price_desc.
router.get("/", async (req, res) => {
  try {
    const filter = {};
    const search = textSearch(req.query, Package);
    if (search) Object.assign(filter, search);
    const price = numberRange(req.query.minPrice, req.query.maxPrice);
    if (price) filter.price = price;
    const created = dateRange(req.query.from, req.query.to);
    if (created) filter.createdAt = created;
    const sort = SORTS[req.query.sort] || SORTS.newest;

    if (isPaged(req.query)) {
      return res.json(await paginatedFind(Package, filter, req.query, { sort }));
    }
    res.json(await Package.find(filter).sort(sort));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Public: get one package by its Mongo id OR its slug (e.g. "sajek-valley")
router.get("/:idOrSlug", async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    let item = null;
    if (idOrSlug.match(/^[0-9a-fA-F]{24}$/)) {
      item = await Package.findById(idOrSlug);
    }
    if (!item) {
      item = await Package.findOne({ slug: idOrSlug });
    }
    if (!item) return res.status(404).json({ message: "Package not found" });
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: create
router.post("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    const item = await Package.create(req.body);
    res.status(201).json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: update
router.put("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const item = await Package.findByIdAndUpdate(req.params.id, req.body, {
      returnDocument: "after",
      runValidators: true,
    });
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: delete
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    const item = await Package.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: "Not found" });
    res.json({ message: "Deleted", id: req.params.id });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
