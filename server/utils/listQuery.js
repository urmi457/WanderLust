// Shared helpers for paginated / searchable / filterable list endpoints.
// Query params: skip, limit (or page), q (text search), from, to (date range).
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

// A request is "paged" when it sends any paging param. Without one, list
// endpoints keep returning a plain array so existing callers don't break.
export function isPaged(query) {
  return ["skip", "limit", "page"].some((k) => query[k] !== undefined);
}

function toInt(v) {
  if (typeof v !== "string" && typeof v !== "number") return NaN;
  return parseInt(v, 10);
}

export function parsePaging(query) {
  let limit = toInt(query.limit);
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_LIMIT;
  limit = Math.min(limit, MAX_LIMIT);

  let skip = toInt(query.skip);
  if (!Number.isFinite(skip) || skip < 0) {
    const page = toInt(query.page);
    skip = Number.isFinite(page) && page > 1 ? (page - 1) * limit : 0;
  }
  return { skip, limit };
}

export function hasTextIndex(Model) {
  return Model.schema.indexes().some(([fields]) => Object.values(fields).includes("text"));
}

// Plain strings only, so ?q[$ne]=x style objects are ignored.
export function textSearch(query, Model) {
  if (typeof query.q !== "string") return null;
  const q = query.q.trim().slice(0, 100);
  if (!q || !hasTextIndex(Model)) return null;
  return { $text: { $search: q } };
}

export function numberRange(minRaw, maxRaw) {
  const range = {};
  if (minRaw !== undefined && minRaw !== "" && Number.isFinite(Number(minRaw))) range.$gte = Number(minRaw);
  if (maxRaw !== undefined && maxRaw !== "" && Number.isFinite(Number(maxRaw))) range.$lte = Number(maxRaw);
  return Object.keys(range).length ? range : null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// `to` given as YYYY-MM-DD is inclusive of that whole day.
export function dateRange(fromRaw, toRaw) {
  const range = {};
  if (typeof fromRaw === "string" && fromRaw) {
    const d = new Date(fromRaw);
    if (!isNaN(d)) range.$gte = d;
  }
  if (typeof toRaw === "string" && toRaw) {
    const d = new Date(toRaw);
    if (!isNaN(d)) {
      if (DATE_ONLY.test(toRaw)) {
        d.setUTCDate(d.getUTCDate() + 1);
        range.$lt = d;
      } else {
        range.$lte = d;
      }
    }
  }
  return Object.keys(range).length ? range : null;
}

export async function paginatedFind(Model, filter, query, { sort = { createdAt: -1 }, populate } = {}) {
  const { skip, limit } = parsePaging(query);
  let q = Model.find(filter).sort(sort).skip(skip).limit(limit);
  if (populate) q = q.populate(...populate);
  const [items, total] = await Promise.all([q, Model.countDocuments(filter)]);
  return {
    items,
    total,
    skip,
    limit,
    page: Math.floor(skip / limit) + 1,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}
