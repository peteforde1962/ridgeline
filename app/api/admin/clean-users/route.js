// /api/admin/clean-users
//   GET  → returns all users + waitlist entries scored as junk, with reasons
//   POST → deletes the specified users and/or waitlist rows
//
// Admin-only. Uses the service-role client for the deletes so auth.users is
// removed cleanly (which cascades to profiles via FK).

import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { scoreEmail } from "@/lib/email-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 };
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return { error: "Admin only", status: 403 };
  return { user };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  const admin = adminClient();

  // Score every profile email + every waitlist email. Return only flagged ones.
  const [{ data: profiles }, { data: waitlist }] = await Promise.all([
    admin.from("profiles").select("id, email, name, created_at").order("created_at", { ascending: false }),
    admin.from("waitlist").select("id, email, name, source, created_at").order("created_at", { ascending: false }),
  ]);

  const flaggedProfiles = (profiles || [])
    .map((p) => ({ ...p, reasons: scoreEmail(p.email) }))
    .filter((p) => p.reasons.length > 0);

  const flaggedWaitlist = (waitlist || [])
    .map((w) => ({ ...w, reasons: scoreEmail(w.email) }))
    .filter((w) => w.reasons.length > 0);

  return Response.json({
    ok: true,
    profiles: flaggedProfiles,
    waitlist: flaggedWaitlist,
    totalProfiles: profiles?.length || 0,
    totalWaitlist: waitlist?.length || 0,
  });
}

export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  const { profileIds = [], waitlistIds = [] } = await request.json();
  const admin = adminClient();

  let deletedUsers = 0, deletedWaitlist = 0;
  const errors = [];

  // Delete auth users (cascades to profiles via the profiles.id FK).
  for (const id of profileIds) {
    try {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) errors.push(`profile ${id}: ${error.message}`);
      else deletedUsers++;
    } catch (e) {
      errors.push(`profile ${id}: ${e.message}`);
    }
  }

  // Delete waitlist rows in a single call.
  if (waitlistIds.length > 0) {
    const { error, count } = await admin.from("waitlist").delete({ count: "exact" }).in("id", waitlistIds);
    if (error) errors.push(`waitlist batch: ${error.message}`);
    else deletedWaitlist = count || waitlistIds.length;
  }

  return Response.json({
    ok: errors.length === 0,
    deletedUsers,
    deletedWaitlist,
    errors: errors.slice(0, 10),
  });
}
