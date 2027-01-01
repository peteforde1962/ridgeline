// POST /api/signups/notify — fires when a new user signs up on /signup.
// Sends a short email to every admin (profiles.is_admin = true) so you're
// notified in real time instead of only finding out via /admin.
//
// This endpoint is intentionally unauthenticated: the client calls it right
// after signUp(), at which point the user may not yet have a session (if
// email confirmation is required). It's safe to be open because it only
// accepts an email string + optional name and sends internally — no PII
// leak and no auth-bypassing action.

import { adminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    // Prevent abuse — a bot can't spam the admin inbox by hammering this.
    const limited = checkRateLimit(request, { max: 10, windowMs: 60_000, key: "signup-notify" });
    if (limited) return limited;

    const { email, name, role, source } = await request.json();
    if (!email) return Response.json({ error: "email required" }, { status: 400 });

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM || "RidgeLine <briefing@ridgeline-mtb.ca>";
    if (!apiKey) {
      // Silent no-op if email isn't configured — don't break signup for this.
      return Response.json({ ok: true, skipped: "no RESEND_API_KEY" });
    }

    // Fetch every admin's email via service role.
    const admin = adminClient();
    const { data: admins, error: adminErr } = await admin
      .from("profiles")
      .select("email")
      .eq("is_admin", true);
    if (adminErr || !admins || admins.length === 0) {
      return Response.json({ ok: true, skipped: "no admins configured" });
    }

    // Total user count for context in the notification.
    const { count: totalUsers } = await admin
      .from("profiles").select("*", { count: "exact", head: true });

    const safeEmail  = String(email).slice(0, 120);
    const safeName   = name ? String(name).slice(0, 80) : null;
    const safeRole   = role ? String(role).slice(0, 20) : "student";
    const safeSource = source ? String(source).slice(0, 60) : null;

    const subject = `🏔️ New RidgeLine signup — ${safeEmail}`.slice(0, 100);
    const html = `
      <div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1d2a30;">
        <div style="display:inline-block;width:34px;height:34px;background:linear-gradient(135deg,#f8b6a6,#d68070);border-radius:8px;line-height:34px;color:white;font-weight:bold;text-align:center;margin-bottom:12px;">▲</div>
        <h1 style="font-size:20px;margin:0 0 4px;">New RidgeLine signup</h1>
        <p style="color:#6c7a82;margin:0 0 16px;font-size:13px;">${new Date().toLocaleString()}</p>
        <div style="background:#f8f7f2;border:1px solid #e2dcc4;border-radius:8px;padding:14px;margin-bottom:16px;">
          <div style="font-weight:700;font-size:15px;">${safeName ? `${esc(safeName)} · ` : ""}${esc(safeEmail)}</div>
          <div style="color:#6c7a82;font-size:13px;margin-top:4px;">
            Role: <strong>${esc(safeRole)}</strong>
            ${safeSource ? ` · Source: <strong>${esc(safeSource)}</strong>` : ""}
          </div>
        </div>
        <p style="color:#6c7a82;font-size:13px;margin:0;">
          Total users: <strong>${totalUsers || "?"}</strong>.
          <a href="https://ridgeline-mtb.ca/admin" style="color:#f26838;">Open admin →</a>
        </p>
      </div>
    `;

    const to = admins.map((a) => a.email).filter(Boolean);
    if (to.length === 0) return Response.json({ ok: true, skipped: "no admin emails" });

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!res.ok) {
      const t = await res.text();
      return Response.json({ ok: false, error: "Resend: " + t.slice(0, 200) }, { status: 500 });
    }
    return Response.json({ ok: true, notified: to.length });
  } catch (e) {
    return Response.json({ ok: false, error: e.message }, { status: 500 });
  }
}

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
