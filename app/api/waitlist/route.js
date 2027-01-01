// POST /api/waitlist — public endpoint. Anyone can submit; RLS on the table
// allows anon inserts, so we use the regular Supabase client (not the admin one).
// Dedupe by lower(email) via the unique index — friendly error on duplicate.

import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { isJunk } from "@/lib/email-quality";

export async function POST(request) {
  try {
    // Rate limit: max 5 waitlist signups per IP per minute. More than enough
    // for a real person; a bot script trying to seed the table gets 429'd.
    const limited = checkRateLimit(request, { max: 5, windowMs: 60_000, key: "waitlist" });
    if (limited) return limited;

    const body = await request.json();

    // Honeypot — the "company" field is hidden with CSS in the form. Real
    // humans never see or fill it; bots that auto-fill every input do. If it
    // has any value, silently return success (so the bot thinks it worked
    // and moves on) but don't actually insert.
    if (body.company && String(body.company).trim().length > 0) {
      return Response.json({ ok: true, note: "accepted" });
    }

    const email = (body.email || "").trim().toLowerCase();

    // Basic validation. Deliberately loose — we're not the postmaster, but we
    // do want to catch obvious typos + empty submits.
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    // Drop obvious junk at the door — disposable providers, test@test.com,
    // single-char locals, etc. Silent success so bots don't retry with variants.
    if (isJunk(email)) {
      return Response.json({ ok: true, note: "accepted" });
    }

    const supabase = createClient();
    const { error } = await supabase.from("waitlist").insert({
      email,
      name:       (body.name || "").trim() || null,
      interests:  (body.interests || "").trim() || null,
      source:     (body.source || "").trim() || null,
      referrer:   (body.referrer || "").trim() || null,
      user_agent: request.headers.get("user-agent")?.slice(0, 250) || null,
    });

    if (error) {
      // Duplicate email — reassure rather than reject.
      if (error.code === "23505" || /duplicate/i.test(error.message)) {
        return Response.json({ ok: true, note: "already on the list" });
      }
      return Response.json({ error: error.message }, { status: 500 });
    }

    // Fire-and-forget notification to admins. Same endpoint used for signups
    // — differentiated via a `role` flag so you can tell waitlist vs signup.
    const origin = new URL(request.url).origin;
    fetch(`${origin}/api/signups/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        name: body.name || null,
        role: "waitlist",
        source: body.source || null,
      }),
    }).catch(() => {});

    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: err.message || "Server error" }, { status: 500 });
  }
}
