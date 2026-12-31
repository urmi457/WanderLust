const DEFAULT_DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

export function normalizeOrigin(origin) {
  return String(origin || "").trim().replace(/\/+$/, "").toLowerCase();
}

// CLIENT_URLS (comma separated) and the legacy single CLIENT_URL are merged.
export function getAllowedOrigins(env = process.env) {
  const raw = [env.CLIENT_URLS, env.CLIENT_URL].filter(Boolean).join(",");
  const list = raw.split(",").map(normalizeOrigin).filter(Boolean);
  return list.length ? list : DEFAULT_DEV_ORIGINS;
}

// Reads the env on every request so changes (and tests) take effect without
// rebuilding the app. Requests with no Origin header (curl, server-to-server,
// same-origin) are allowed through. "*" must be listed explicitly to allow all.
export function corsOptions(env = process.env) {
  return {
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      const allowed = getAllowedOrigins(env);
      cb(null, allowed.includes("*") || allowed.includes(normalizeOrigin(origin)));
    },
  };
}
