import jwt from "jsonwebtoken";
import User from "../models/User.js";

const CERT_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export class AuthError extends Error {
  constructor(message, status = 401, code = "auth/invalid-token") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let certCache = { certs: null, expiresAt: 0, lastForcedRefresh: 0 };

export function _resetCertCacheForTests() {
  certCache = { certs: null, expiresAt: 0, lastForcedRefresh: 0 };
}

// Fetches (and caches) Google's public certs used to sign Firebase ID tokens.
// `force` re-fetches when a token names a key we don't have (Google rotates
// keys), at most once a minute so random key ids can't make us hammer Google.
// If Google is unreachable we keep using the stale cache rather than failing.
async function getCerts(force = false) {
  const now = Date.now();
  if (certCache.certs && now < certCache.expiresAt && !force) return certCache.certs;
  if (force && now - certCache.lastForcedRefresh < 60_000 && certCache.certs) return certCache.certs;

  try {
    const res = await fetch(CERT_URL);
    if (!res.ok) throw new Error(`cert endpoint returned ${res.status}`);
    const certs = await res.json();
    const match = (res.headers.get("cache-control") || "").match(/max-age=(\d+)/);
    const maxAge = match ? parseInt(match[1], 10) : 3600;
    certCache = {
      certs,
      expiresAt: now + maxAge * 1000,
      lastForcedRefresh: force ? now : certCache.lastForcedRefresh,
    };
    return certs;
  } catch (err) {
    if (certCache.certs) return certCache.certs;
    throw new AuthError("Could not verify the token right now, please retry", 503, "auth/cert-unavailable");
  }
}

// Verifies a Firebase Auth ID token without needing a service-account key.
// Throws AuthError: 401 auth/token-expired (client should refresh its token),
// 401 auth/invalid-token, or 503 if Google's certs can't be fetched.
// See: https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
export async function verifyFirebaseToken(idToken) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new AuthError("Server auth is not configured", 500, "auth/misconfigured");

  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded?.header?.kid;
  if (!decoded || decoded.header.alg !== "RS256" || !kid) {
    throw new AuthError("Invalid token", 401, "auth/invalid-token");
  }

  let cert = (await getCerts())[kid];
  if (!cert) cert = (await getCerts(true))[kid];
  if (!cert) throw new AuthError("Invalid token", 401, "auth/invalid-token");

  let payload;
  try {
    payload = jwt.verify(idToken, cert, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      clockTolerance: 5, // seconds of clock skew
    });
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      throw new AuthError("Token expired, please sign in again", 401, "auth/token-expired");
    }
    throw new AuthError("Invalid token", 401, "auth/invalid-token");
  }

  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new AuthError("Invalid token", 401, "auth/invalid-token");
  }
  if (payload.auth_time && payload.auth_time > Math.floor(Date.now() / 1000) + 5) {
    throw new AuthError("Invalid token", 401, "auth/invalid-token");
  }
  return payload; // contains uid (sub), email, name, picture, etc.
}

// Requires a valid Firebase ID token. Attaches req.user = { uid, email, ... }
// and req.dbUser = the matching Mongo user document (created on first sight).
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return res.status(401).json({ message: "No token provided", code: "auth/no-token" });

  let payload;
  try {
    payload = await verifyFirebaseToken(token);
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ message: err.message, code: err.code });
    }
    console.error("Auth error:", err.message);
    return res.status(500).json({ message: "Authentication failed" });
  }

  try {
    req.user = {
      uid: payload.sub,
      email: payload.email,
      name: payload.name || payload.email,
      picture: payload.picture,
    };

    const adminEmails = (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isAdminEmail = adminEmails.includes((payload.email || "").toLowerCase());

    let dbUser = await User.findOne({ uid: payload.sub });
    if (!dbUser) {
      try {
        dbUser = await User.create({
          uid: payload.sub,
          email: payload.email,
          name: payload.name || payload.email,
          picture: payload.picture,
          role: isAdminEmail ? "admin" : "user",
        });
      } catch (err) {
        // Two first requests from a new user can race; the loser re-reads.
        if (err?.code !== 11000) throw err;
        dbUser = await User.findOne({ uid: payload.sub });
      }
    } else if (isAdminEmail && dbUser.role !== "admin") {
      dbUser.role = "admin";
      await dbUser.save();
    }

    req.dbUser = dbUser;
    next();
  } catch (err) {
    console.error("Auth error:", err.message);
    return res.status(500).json({ message: "Authentication failed" });
  }
}

// Like requireAuth, but never rejects the request; just leaves req.user unset.
export async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return next();
  return requireAuth(req, res, next);
}

export function requireAdmin(req, res, next) {
  if (!req.dbUser || req.dbUser.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}
