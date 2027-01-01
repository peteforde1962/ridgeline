// Simple in-memory per-IP rate limiter for public API routes.
// Serverless note: Vercel spins up multiple function instances under load, so
// this limit is per-instance, not global. It still blocks most abuse (bots
// hammering from one IP hit one instance's counter) and costs nothing. If you
// ever need true global rate limiting, swap the Map for Upstash Redis.
//
// Usage inside a route handler:
//
//   import { checkRateLimit } from "@/lib/rate-limit";
//
//   const limited = checkRateLimit(request, { max: 10, windowMs: 60_000, key: "waitlist" });
//   if (limited) return limited;  // 429 response, ready to return

const buckets = new Map();   // Map<key, { count, resetAt }>
const CLEANUP_INTERVAL = 5 * 60_000;
let lastCleanup = Date.now();

// Best-effort IP extraction — Vercel sets x-forwarded-for; fall back to a
// synthetic key if nothing's available (still limits aggregate traffic).
function ipOf(request) {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  return "unknown";
}

function sweep(now) {
  if (now - lastCleanup < CLEANUP_INTERVAL) return;
  lastCleanup = now;
  for (const [k, v] of buckets) {
    if (v.resetAt < now) buckets.delete(k);
  }
}

// Returns a Response (429) if the caller exceeded the limit, else null.
// Opts: { max = 10, windowMs = 60_000, key = "default" }
export function checkRateLimit(request, { max = 10, windowMs = 60_000, key = "default" } = {}) {
  const now = Date.now();
  sweep(now);
  const ip = ipOf(request);
  const bucketKey = `${key}:${ip}`;
  const current = buckets.get(bucketKey);

  if (!current || current.resetAt < now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return null;
  }

  if (current.count >= max) {
    const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return Response.json(
      { error: `Too many requests. Try again in ${retryAfter}s.` },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  current.count += 1;
  return null;
}
