// POST /api/admin/announce — send an email blast to users.
// Admin-only. Supports:
//   - audience: "all" (every profile with an email), "admins" (dry-run style)
//   - dryRun: if true, only sends to admins so you can preview without blasting
//
// Uses Resend's batch endpoint (up to 100 emails per request) so even
// blasting 500 users is just 5 requests under the hood.

import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request) {
  // Verify the caller is an admin.
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("is_admin, email").eq("id", user.id).single();
  if (!me?.is_admin) return Response.json({ error: "Admin only" }, { status: 403 });

  const { subject, html, audience = "all", dryRun = false } = await request.json();
  if (!subject || !html) {
    return Response.json({ error: "subject and html required" }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "RidgeLine <briefing@ridgeline-mtb.ca>";
  // Who replies should go to — typically your real personal inbox. If not set,
  // falls back to the admin's own email so reply-to is still something useful.
  const replyTo = process.env.ADMIN_REPLY_TO || me.email;
  if (!apiKey) return Response.json({ error: "RESEND_API_KEY not set" }, { status: 500 });

  const admin = adminClient();

  // Figure out who gets the email. Dry run and audience="admins" both just
  // email the admin list so you can verify the template renders correctly.
  let recipients = [];
  if (dryRun || audience === "admins") {
    const { data } = await admin.from("profiles")
      .select("email").eq("is_admin", true).not("email", "is", null);
    recipients = (data || []).map((r) => r.email).filter(Boolean);
  } else {
    const { data } = await admin.from("profiles")
      .select("email").not("email", "is", null);
    recipients = (data || []).map((r) => r.email).filter(Boolean);
  }

  // Dedupe + remove obviously invalid addresses.
  recipients = [...new Set(recipients)].filter(
    (e) => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
  );

  if (recipients.length === 0) {
    return Response.json({ ok: true, sent: 0, note: "no recipients" });
  }

  // Resend's batch endpoint takes up to 100 at a time. Chunk accordingly.
  const BATCH = 100;
  let sent = 0, failed = 0;
  const errors = [];

  for (let i = 0; i < recipients.length; i += BATCH) {
    const chunk = recipients.slice(i, i + BATCH);
    // reply_to routes responses to your personal inbox, not the noreply sender.
    const payload = chunk.map((to) => ({
      from, to, subject, html,
      reply_to: replyTo,
    }));
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const t = await res.text();
        failed += chunk.length;
        errors.push(`Batch ${i / BATCH + 1}: ${t.slice(0, 160)}`);
      } else {
        sent += chunk.length;
      }
    } catch (e) {
      failed += chunk.length;
      errors.push(`Batch ${i / BATCH + 1}: ${e.message}`);
    }
  }

  return Response.json({
    ok: failed === 0,
    recipients: recipients.length,
    sent,
    failed,
    dryRun,
    errors: errors.slice(0, 5),
  });
}
