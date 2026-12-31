// Startup check for required environment variables. Secrets are never
// hard-coded: they come from process.env, which is filled from a local
// .env file in development and from the host's secret store in production.
const PLACEHOLDER = /<[^>]+>|your[-_ ]|changeme|example\.com/i;

export const isUnset = (value) => !value || PLACEHOLDER.test(value);

export function validateEnv(env = process.env) {
  const problems = [];
  const warnings = [];

  for (const key of ["MONGO_URI", "FIREBASE_PROJECT_ID"]) {
    if (!env[key]) problems.push(`${key} is not set`);
    else if (PLACEHOLDER.test(env[key])) problems.push(`${key} still has the placeholder value from .env.example`);
  }

  if (!env.IMGBB_API_KEY || PLACEHOLDER.test(env.IMGBB_API_KEY)) {
    warnings.push("IMGBB_API_KEY is not set: image uploads will fail");
  }
  if (env.NODE_ENV === "production" && !env.CLIENT_URLS && !env.CLIENT_URL) {
    warnings.push("CLIENT_URLS is not set: only http://localhost:5173 is allowed by CORS");
  }
  return { problems, warnings };
}
